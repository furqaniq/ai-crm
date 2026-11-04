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

interface Settings {
  timezone: string;
  working_hours: { days: number[]; start: string; end: string };
}

interface Slot {
  start_at: string;
  end_at: string;
}

describe('public bookings', () => {
  let app: INestApplication;
  let ownerToken: string;
  let publicToken: string;
  let settings: Settings;
  let dateKey: string;
  let firstSlot: Slot;

  const token = `pub${Date.now()}`;
  const prospectEmail = `prospect-${token}@example.com`;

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
    const email = `public-owner-${token}@example.com`;
    const created = await request(app.getHttpServer())
      .post('/users')
      .set(as(admin.accessToken))
      .send({
        email,
        name: `Public Owner ${token}`,
        role: 'rep',
        password: 'Secret@123',
      });

    expect(created.status).toBe(201);
    const owner = await login(email, 'Secret@123');
    ownerToken = owner.accessToken;

    const settingsResponse = await request(app.getHttpServer())
      .get('/settings')
      .set(as(ownerToken));

    expect(settingsResponse.status).toBe(200);
    settings = settingsResponse.body.settings as Settings;
    dateKey = nextWorkingDateKey(settings.timezone);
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

  function slotsUrl(): string {
    return `/public/bookings/${publicToken}/availability?meeting_type=discovery&from=${dateKey}&to=${dateKey}`;
  }

  it('publishes a stable per-owner link and public configuration', async () => {
    const link = await request(app.getHttpServer())
      .get('/bookings/public-link')
      .set(as(ownerToken));

    expect(link.status).toBe(200);
    expect(link.body.token).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    publicToken = link.body.token;

    const again = await request(app.getHttpServer())
      .get('/bookings/public-link')
      .set(as(ownerToken));

    expect(again.body.token).toBe(publicToken);

    const config = await request(app.getHttpServer()).get(
      `/public/bookings/${publicToken}`,
    );

    expect(config.status).toBe(200);
    expect(config.body).toMatchObject({
      org_name: 'Relay',
      timezone: settings.timezone,
      owner: { name: `Public Owner ${token}` },
    });
    expect(config.body.owner.email).toBeUndefined();
    expect(config.body.meeting_types).toEqual([
      { type: 'discovery', label: 'Discovery call', duration: 30 },
      { type: 'demo', label: 'Demo', duration: 45 },
      { type: 'follow_up', label: 'Follow-up', duration: 15 },
    ]);

    const missing = await request(app.getHttpServer()).get(
      '/public/bookings/00000000-0000-4000-8000-000000000000',
    );

    expect(missing.status).toBe(404);
  });

  it('lists public availability and creates a booking for the owner', async () => {
    const availability = await request(app.getHttpServer()).get(slotsUrl());

    expect(availability.status).toBe(200);
    expect(availability.body.timezone).toBe(settings.timezone);
    expect(availability.body.slots.length).toBeGreaterThan(0);
    firstSlot = availability.body.slots[0];
    expect(firstSlot.start_at).toBe(
      wallTimeToUtc(
        dateKey,
        settings.working_hours.start,
        settings.timezone,
      ).toISOString(),
    );

    const created = await request(app.getHttpServer())
      .post(`/public/bookings/${publicToken}`)
      .send({
        meeting_type: 'discovery',
        start_at: firstSlot.start_at,
        prospect_name: 'Prospect Person',
        prospect_email: prospectEmail,
      });

    expect(created.status).toBe(201);
    expect(created.body.booking).toMatchObject({
      meeting_type: 'discovery',
      duration: 30,
      start_at: firstSlot.start_at,
      end_at: new Date(
        new Date(firstSlot.start_at).getTime() + 30 * 60_000,
      ).toISOString(),
      status: 'scheduled',
      source: 'public',
      prospect_name: 'Prospect Person',
      prospect_email: prospectEmail,
      owner: { name: `Public Owner ${token}` },
    });

    const ownerList = await request(app.getHttpServer())
      .get(
        `/bookings?from=${encodeURIComponent(
          `${dateKey}T00:00:00.000Z`,
        )}&to=${encodeURIComponent(`${dateKey}T23:59:59.999Z`)}&limit=100`,
      )
      .set(as(ownerToken));

    expect(ownerList.status).toBe(200);
    expect(ownerList.body.total).toBe(1);
    expect(ownerList.body.items[0]).toMatchObject({
      id: created.body.booking.id,
      source: 'public',
      prospect_name: 'Prospect Person',
      prospect_email: prospectEmail,
      status: 'scheduled',
    });

    const duplicate = await request(app.getHttpServer())
      .post(`/public/bookings/${publicToken}`)
      .send({
        meeting_type: 'discovery',
        start_at: firstSlot.start_at,
        prospect_name: 'Another Person',
        prospect_email: `another-${token}@example.com`,
      });

    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('slot_unavailable');
  });

  it('validates prospect details and slot requests', async () => {
    const missingName = await request(app.getHttpServer())
      .post(`/public/bookings/${publicToken}`)
      .set('X-Forwarded-For', '203.0.113.10')
      .send({
        meeting_type: 'discovery',
        start_at: firstSlot.start_at,
        prospect_email: prospectEmail,
      });

    expect(missingName.status).toBe(400);
    expect(missingName.body.error.fields.prospect_name).toBeDefined();

    const badEmail = await request(app.getHttpServer())
      .post(`/public/bookings/${publicToken}`)
      .set('X-Forwarded-For', '203.0.113.11')
      .send({
        meeting_type: 'discovery',
        start_at: firstSlot.start_at,
        prospect_name: 'Prospect Person',
        prospect_email: 'nope',
      });

    expect(badEmail.status).toBe(400);
    expect(badEmail.body.error.fields.prospect_email).toBeDefined();

    const badType = await request(app.getHttpServer())
      .post(`/public/bookings/${publicToken}`)
      .set('X-Forwarded-For', '203.0.113.12')
      .send({
        meeting_type: 'workshop',
        start_at: firstSlot.start_at,
        prospect_name: 'Prospect Person',
        prospect_email: prospectEmail,
      });

    expect(badType.status).toBe(400);
    expect(badType.body.error.fields.meeting_type).toBeDefined();

    const outsideHours = await request(app.getHttpServer())
      .post(`/public/bookings/${publicToken}`)
      .set('X-Forwarded-For', '203.0.113.13')
      .send({
        meeting_type: 'discovery',
        start_at: wallTimeToUtc(
          dateKey,
          '07:00',
          settings.timezone,
        ).toISOString(),
        prospect_name: 'Prospect Person',
        prospect_email: prospectEmail,
      });

    expect(outsideHours.status).toBe(409);
    expect(outsideHours.body.error.code).toBe('slot_unavailable');

    const invalidToken = await request(app.getHttpServer())
      .post('/public/bookings/00000000-0000-4000-8000-000000000000')
      .set('X-Forwarded-For', '203.0.113.14')
      .send({
        meeting_type: 'discovery',
        start_at: firstSlot.start_at,
        prospect_name: 'Prospect Person',
        prospect_email: prospectEmail,
      });

    expect(invalidToken.status).toBe(404);
  });

  it('rate limits public booking attempts per IP', async () => {
    const ip = '203.0.113.99';
    let lastStatus = 0;
    let lastCode = '';

    for (let attempt = 0; attempt < 11; attempt += 1) {
      const response = await request(app.getHttpServer())
        .post(`/public/bookings/${publicToken}`)
        .set('X-Forwarded-For', ip)
        .send({
          meeting_type: 'discovery',
          start_at: firstSlot.start_at,
          prospect_name: 'Rate Limited',
          prospect_email: `rate-${token}@example.com`,
        });

      lastStatus = response.status;
      lastCode = response.body.error?.code;
    }

    expect(lastStatus).toBe(429);
    expect(lastCode).toBe('rate_limited');
  });
});
