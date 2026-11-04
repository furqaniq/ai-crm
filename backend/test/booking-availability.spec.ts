import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Pool } from 'pg';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import {
  addDaysToDateKey,
  wallTimeToUtc,
  zonedDateKey,
} from '../src/availability/availability';
import { runMigrations } from '../src/db/migrate';
import { runSeed } from '../src/db/seed';

interface Slot {
  start_at: string;
  end_at: string;
}

interface Settings {
  timezone: string;
  working_hours: { days: number[]; start: string; end: string };
}

describe('booking availability', () => {
  let app: INestApplication;
  let repToken: string;
  let repId: string;
  let timezone: string;
  let workingHours: Settings['working_hours'];
  let dateKey: string;
  let firstSlot: Slot;
  let settings: Settings;

  const token = `av${Date.now()}`;

  beforeAll(async () => {
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    await runMigrations(pool);
    await runSeed(pool);
    await pool.end();

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.init();

    const admin = await login('admin@demo.com');
    const email = `availability-rep-${token}@example.com`;
    const created = await request(app.getHttpServer())
      .post('/users')
      .set(as(admin.accessToken))
      .send({
        email,
        name: `Availability Rep ${token}`,
        role: 'rep',
        password: 'Secret@123',
      });

    expect(created.status).toBe(201);
    repId = created.body.user.id;
    const rep = await login(email, 'Secret@123');
    repToken = rep.accessToken;

    const settingsResponse = await request(app.getHttpServer())
      .get('/settings')
      .set(as(repToken));

    expect(settingsResponse.status).toBe(200);
    settings = settingsResponse.body.settings as Settings;
    timezone = settings.timezone;
    workingHours = settings.working_hours;
    dateKey = nextWorkingDateKey(timezone);
  });

  afterAll(async () => {
    await app.close();
  });

  function login(email: string, password = 'Demo@1234') {
    return request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password })
      .then((response) => response.body);
  }

  function as(accessToken: string) {
    return { Authorization: `Bearer ${accessToken}` };
  }

  function nextWorkingDateKey(zone: string): string {
    let key = zonedDateKey(new Date(), zone);
    for (let attempt = 0; attempt < 21; attempt += 1) {
      key = addDaysToDateKey(key, 1);
      const weekday = new Date(`${key}T12:00:00.000Z`).getUTCDay();
      if (weekday >= 1 && weekday <= 5) {
        return key;
      }
    }
    return key;
  }

  function availabilityUrl(
    meetingType = 'discovery',
    from = dateKey,
    to = dateKey,
  ): string {
    return `/bookings/availability?meeting_type=${meetingType}&from=${from}&to=${to}`;
  }

  async function slots(meetingType = 'discovery'): Promise<Slot[]> {
    const response = await request(app.getHttpServer())
      .get(availabilityUrl(meetingType))
      .set(as(repToken));

    expect(response.status).toBe(200);
    expect(response.body.timezone).toBe(timezone);
    expect(response.body.meeting_type).toBe(meetingType);
    return response.body.slots as Slot[];
  }

  function createBooking(tokenValue: string, startAt: string) {
    return request(app.getHttpServer())
      .post('/bookings')
      .set(as(tokenValue))
      .send({ meeting_type: 'discovery', start_at: startAt });
  }

  it('lists working-hour slots and removes booked ones', async () => {
    const initial = await slots();

    expect(initial.length).toBeGreaterThan(0);
    firstSlot = initial[0];
    expect(firstSlot.start_at).toBe(
      wallTimeToUtc(dateKey, workingHours.start, timezone).toISOString(),
    );
    expect(firstSlot.end_at).toBe(
      new Date(
        new Date(firstSlot.start_at).getTime() + 30 * 60_000,
      ).toISOString(),
    );

    const created = await createBooking(repToken, firstSlot.start_at);
    expect(created.status).toBe(201);

    const remaining = await slots();
    const afterFirst = new Date(
      new Date(firstSlot.start_at).getTime() + 15 * 60_000,
    ).toISOString();
    const afterSecond = new Date(
      new Date(firstSlot.start_at).getTime() + 30 * 60_000,
    ).toISOString();

    expect(remaining.map((slot) => slot.start_at)).not.toContain(
      firstSlot.start_at,
    );
    expect(remaining.map((slot) => slot.start_at)).not.toContain(afterFirst);
    expect(remaining.map((slot) => slot.start_at)).toContain(afterSecond);

    const adjacent = await createBooking(repToken, afterSecond);
    expect(adjacent.status).toBe(201);

    const duplicate = await createBooking(repToken, firstSlot.start_at);
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('booking_conflict');
  });

  it('frees cancelled slots and rejects conflicting reschedules', async () => {
    const ten = wallTimeToUtc(dateKey, '10:00', timezone).toISOString();
    const booking = await createBooking(repToken, ten);
    expect(booking.status).toBe(201);

    expect((await slots()).map((slot) => slot.start_at)).not.toContain(ten);

    const cancelled = await request(app.getHttpServer())
      .post(`/bookings/${booking.body.booking.id}/cancel`)
      .set(as(repToken));

    expect(cancelled.status).toBe(200);
    expect((await slots()).map((slot) => slot.start_at)).toContain(ten);

    const eleven = wallTimeToUtc(dateKey, '11:00', timezone).toISOString();
    const laterBooking = await createBooking(repToken, eleven);
    expect(laterBooking.status).toBe(201);

    const conflict = await request(app.getHttpServer())
      .patch(`/bookings/${laterBooking.body.booking.id}`)
      .set(as(repToken))
      .send({
        start_at: new Date(
          new Date(firstSlot.start_at).getTime() + 15 * 60_000,
        ).toISOString(),
      });

    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe('booking_conflict');
  });

  it('rejects a concurrent double booking for the same slot', async () => {
    const noon = wallTimeToUtc(dateKey, '12:00', timezone).toISOString();

    const [first, second] = await Promise.all([
      createBooking(repToken, noon),
      createBooking(repToken, noon),
    ]);
    const statuses = [first.status, second.status].sort();

    expect(statuses).toEqual([201, 409]);
    expect([first.body.error?.code, second.body.error?.code]).toContain(
      'booking_conflict',
    );
  });

  it('returns no slots on non-working days and validates the request', async () => {
    let saturday = zonedDateKey(new Date(), timezone);

    for (let attempt = 0; attempt < 14; attempt += 1) {
      saturday = addDaysToDateKey(saturday, 1);
      if (new Date(`${saturday}T12:00:00.000Z`).getUTCDay() === 6) {
        break;
      }
    }

    const weekend = await request(app.getHttpServer())
      .get(availabilityUrl('discovery', saturday, saturday))
      .set(as(repToken));

    expect(weekend.status).toBe(200);
    expect(weekend.body.slots).toEqual([]);

    const badType = await request(app.getHttpServer())
      .get(availabilityUrl('workshop'))
      .set(as(repToken));

    expect(badType.status).toBe(400);
    expect(badType.body.error.fields.meeting_type).toBeDefined();

    const badDate = await request(app.getHttpServer())
      .get('/bookings/availability?meeting_type=discovery&from=nope&to=nope')
      .set(as(repToken));

    expect(badDate.status).toBe(400);
    expect(badDate.body.error.fields.from).toBeDefined();

    const badRange = await request(app.getHttpServer())
      .get(
        `/bookings/availability?meeting_type=discovery&from=${addDaysToDateKey(
          dateKey,
          2,
        )}&to=${dateKey}`,
      )
      .set(as(repToken));

    expect(badRange.status).toBe(400);
    expect(badRange.body.error.fields.from).toBeDefined();

    const unauthenticated = await request(app.getHttpServer()).get(
      availabilityUrl(),
    );

    expect(unauthenticated.status).toBe(401);
    expect(repId).toBeDefined();
  });
});
