import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Pool } from 'pg';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { runMigrations } from '../src/db/migrate';
import { runSeed } from '../src/db/seed';

interface Booking {
  id: string;
  owner_id: string;
  meeting_type: string;
  duration: number;
  start_at: string;
  end_at: string;
  status: string;
  source: string;
  lead_id: string | null;
  opportunity_id: string | null;
  owner: { id: string; name: string } | null;
  lead: { id: string; first_name: string } | null;
  opportunity: { id: string; title: string } | null;
}

describe('bookings', () => {
  let app: INestApplication;
  let adminToken: string;
  let managerToken: string;
  let repToken: string;
  let managerId: string;
  let repId: string;
  let leadId: string;
  let managerLeadId: string;
  let opportunityId: string;
  let discovery: Booking;
  let demo: Booking;
  let managerBooking: Booking;

  const token = `b${Date.now()}`;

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
    adminToken = admin.accessToken;

    const repEmail = `booking-rep-${token}@example.com`;
    const repUser = await request(app.getHttpServer())
      .post('/users')
      .set(as(adminToken))
      .send({
        email: repEmail,
        name: `Booking Rep ${token}`,
        role: 'rep',
        password: 'Secret@123',
      });

    expect(repUser.status).toBe(201);
    repId = repUser.body.user.id;
    const rep = await login(repEmail, 'Secret@123');
    repToken = rep.accessToken;

    const managerEmail = `booking-manager-${token}@example.com`;
    const managerUser = await request(app.getHttpServer())
      .post('/users')
      .set(as(adminToken))
      .send({
        email: managerEmail,
        name: `Booking Manager ${token}`,
        role: 'manager',
        password: 'Secret@123',
      });

    expect(managerUser.status).toBe(201);
    managerId = managerUser.body.user.id;
    const manager = await login(managerEmail, 'Secret@123');
    managerToken = manager.accessToken;

    const lead = await request(app.getHttpServer())
      .post('/leads')
      .set(as(repToken))
      .send({
        first_name: 'Maya',
        last_name: `Booking${token}`,
        company: `Northwind ${token}`,
        email: `booking.${token}@example.com`,
      });

    expect(lead.status).toBe(201);
    leadId = lead.body.lead.id;

    const managerLead = await request(app.getHttpServer())
      .post('/leads')
      .set(as(managerToken))
      .send({
        first_name: 'Jonas',
        last_name: `Booking${token}`,
        company: `Kestrel ${token}`,
        email: `manager.booking.${token}@example.com`,
      });

    expect(managerLead.status).toBe(201);
    managerLeadId = managerLead.body.lead.id;

    const opportunity = await request(app.getHttpServer())
      .post('/opportunities')
      .set(as(repToken))
      .send({ title: `Booking deal ${token}` });

    expect(opportunity.status).toBe(201);
    opportunityId = opportunity.body.opportunity.id;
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

  function daysFromNow(days: number, hour = 10): Date {
    const date = new Date();
    date.setUTCDate(date.getUTCDate() + days);
    date.setUTCHours(hour, 0, 0, 0);
    return date;
  }

  function range(from: Date, to: Date): string {
    return `from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`;
  }

  it('creates bookings with meeting durations and linked records', async () => {
    const types = await request(app.getHttpServer())
      .get('/bookings/types')
      .set(as(repToken));

    expect(types.status).toBe(200);
    expect(types.body.items).toEqual([
      { type: 'discovery', label: 'Discovery call', duration: 30 },
      { type: 'demo', label: 'Demo', duration: 45 },
      { type: 'follow_up', label: 'Follow-up', duration: 15 },
    ]);

    const start = daysFromNow(7, 10);
    const created = await request(app.getHttpServer())
      .post('/bookings')
      .set(as(repToken))
      .send({
        meeting_type: 'discovery',
        start_at: start.toISOString(),
        lead_id: leadId,
      });

    expect(created.status).toBe(201);
    expect(created.body.booking).toMatchObject({
      owner_id: repId,
      meeting_type: 'discovery',
      duration: 30,
      start_at: start.toISOString(),
      end_at: new Date(start.getTime() + 30 * 60_000).toISOString(),
      status: 'scheduled',
      source: 'internal',
      lead_id: leadId,
      opportunity_id: null,
    });
    expect(created.body.booking.owner).toMatchObject({ id: repId });
    expect(created.body.booking.lead).toMatchObject({ id: leadId });
    discovery = created.body.booking;

    const opportunityStart = daysFromNow(8, 14);
    const opportunityBooking = await request(app.getHttpServer())
      .post('/bookings')
      .set(as(repToken))
      .send({
        meeting_type: 'demo',
        start_at: opportunityStart.toISOString(),
        opportunity_id: opportunityId,
      });

    expect(opportunityBooking.status).toBe(201);
    expect(opportunityBooking.body.booking).toMatchObject({
      meeting_type: 'demo',
      duration: 45,
      end_at: new Date(
        opportunityStart.getTime() + 45 * 60_000,
      ).toISOString(),
      opportunity_id: opportunityId,
      lead_id: null,
    });
    expect(opportunityBooking.body.booking.opportunity).toMatchObject({
      id: opportunityId,
      title: `Booking deal ${token}`,
    });
    demo = opportunityBooking.body.booking;

    const list = await request(app.getHttpServer())
      .get(
        `/bookings?${range(daysFromNow(7, 0), daysFromNow(9, 0))}&limit=100`,
      )
      .set(as(repToken));

    expect(list.status).toBe(200);
    expect(list.body.total).toBe(2);
    expect(list.body.items.map((item: Booking) => item.id)).toEqual([
      discovery.id,
      demo.id,
    ]);

    const badType = await request(app.getHttpServer())
      .post('/bookings')
      .set(as(repToken))
      .send({
        meeting_type: 'workshop',
        start_at: start.toISOString(),
      });

    expect(badType.status).toBe(400);
    expect(badType.body.error.fields.meeting_type).toBeDefined();

    const missingStart = await request(app.getHttpServer())
      .post('/bookings')
      .set(as(repToken))
      .send({ meeting_type: 'discovery' });

    expect(missingStart.status).toBe(400);
    expect(missingStart.body.error.fields.start_at).toBeDefined();

    const foreignLead = await request(app.getHttpServer())
      .post('/bookings')
      .set(as(repToken))
      .send({
        meeting_type: 'discovery',
        start_at: daysFromNow(9, 10).toISOString(),
        lead_id: managerLeadId,
      });

    expect(foreignLead.status).toBe(400);
    expect(foreignLead.body.error.fields.lead_id).toBeDefined();

    const suppliedEnd = await request(app.getHttpServer())
      .post('/bookings')
      .set(as(repToken))
      .send({
        meeting_type: 'discovery',
        start_at: daysFromNow(9, 11).toISOString(),
        end_at: daysFromNow(9, 12).toISOString(),
      });

    expect(suppliedEnd.status).toBe(400);
    expect(suppliedEnd.body.error.fields.end_at).toBeDefined();

    const earlyStatus = await request(app.getHttpServer())
      .post('/bookings')
      .set(as(repToken))
      .send({
        meeting_type: 'discovery',
        start_at: daysFromNow(9, 12).toISOString(),
        status: 'completed',
      });

    expect(earlyStatus.status).toBe(400);
    expect(earlyStatus.body.error.fields.status).toBeDefined();
  });

  it('edits, reschedules, and applies only valid status transitions', async () => {
    const rescheduled = await request(app.getHttpServer())
      .patch(`/bookings/${discovery.id}`)
      .set(as(repToken))
      .send({ start_at: daysFromNow(9, 11).toISOString() });

    expect(rescheduled.status).toBe(200);
    expect(rescheduled.body.booking).toMatchObject({
      meeting_type: 'discovery',
      duration: 30,
      end_at: new Date(
        daysFromNow(9, 11).getTime() + 30 * 60_000,
      ).toISOString(),
      status: 'scheduled',
    });

    const changedType = await request(app.getHttpServer())
      .patch(`/bookings/${discovery.id}`)
      .set(as(repToken))
      .send({ meeting_type: 'demo' });

    expect(changedType.status).toBe(200);
    expect(changedType.body.booking).toMatchObject({
      meeting_type: 'demo',
      duration: 45,
      end_at: new Date(
        daysFromNow(9, 11).getTime() + 45 * 60_000,
      ).toISOString(),
    });

    const suppliedEnd = await request(app.getHttpServer())
      .patch(`/bookings/${discovery.id}`)
      .set(as(repToken))
      .send({ end_at: daysFromNow(9, 13).toISOString() });

    expect(suppliedEnd.status).toBe(400);
    expect(suppliedEnd.body.error.fields.end_at).toBeDefined();

    const completed = await request(app.getHttpServer())
      .post(`/bookings/${discovery.id}/complete`)
      .set(as(repToken));

    expect(completed.status).toBe(200);
    expect(completed.body.booking.status).toBe('completed');

    const editCompleted = await request(app.getHttpServer())
      .patch(`/bookings/${discovery.id}`)
      .set(as(repToken))
      .send({ start_at: daysFromNow(10, 11).toISOString() });

    expect(editCompleted.status).toBe(409);
    expect(editCompleted.body.error.code).toBe('invalid_status');

    const cancelCompleted = await request(app.getHttpServer())
      .post(`/bookings/${discovery.id}/cancel`)
      .set(as(repToken));

    expect(cancelCompleted.status).toBe(409);
    expect(cancelCompleted.body.error.code).toBe('invalid_status');

    const cancelled = await request(app.getHttpServer())
      .post(`/bookings/${demo.id}/cancel`)
      .set(as(repToken));

    expect(cancelled.status).toBe(200);
    expect(cancelled.body.booking.status).toBe('cancelled');

    const completeCancelled = await request(app.getHttpServer())
      .post(`/bookings/${demo.id}/complete`)
      .set(as(repToken));

    expect(completeCancelled.status).toBe(409);
    expect(completeCancelled.body.error.code).toBe('invalid_status');

    const noShowSource = await request(app.getHttpServer())
      .post('/bookings')
      .set(as(repToken))
      .send({
        meeting_type: 'follow_up',
        start_at: daysFromNow(9, 15).toISOString(),
      });

    expect(noShowSource.status).toBe(201);

    const noShow = await request(app.getHttpServer())
      .post(`/bookings/${noShowSource.body.booking.id}/no-show`)
      .set(as(repToken));

    expect(noShow.status).toBe(200);
    expect(noShow.body.booking.status).toBe('no_show');

    const filtered = await request(app.getHttpServer())
      .get(
        `/bookings?${range(daysFromNow(7, 0), daysFromNow(10, 0))}&status=cancelled&limit=100`,
      )
      .set(as(repToken));

    expect(filtered.status).toBe(200);
    expect(filtered.body.total).toBe(1);
    expect(filtered.body.items[0].id).toBe(demo.id);

    const missing = await request(app.getHttpServer())
      .post('/bookings/00000000-0000-4000-8000-000000000000/cancel')
      .set(as(repToken));

    expect(missing.status).toBe(404);
  });

  it('scopes lists by owner and date range for each role', async () => {
    const start = daysFromNow(10, 10);
    const created = await request(app.getHttpServer())
      .post('/bookings')
      .set(as(managerToken))
      .send({
        meeting_type: 'discovery',
        start_at: start.toISOString(),
        lead_id: managerLeadId,
      });

    expect(created.status).toBe(201);
    expect(created.body.booking.owner_id).toBe(managerId);
    managerBooking = created.body.booking;

    const repList = await request(app.getHttpServer())
      .get(
        `/bookings?${range(daysFromNow(7, 0), daysFromNow(12, 0))}&limit=100`,
      )
      .set(as(repToken));

    expect(repList.status).toBe(200);
    expect(
      repList.body.items.some(
        (item: Booking) => item.id === managerBooking.id,
      ),
    ).toBe(false);

    const repForcedScope = await request(app.getHttpServer())
      .get(
        `/bookings?${range(daysFromNow(7, 0), daysFromNow(12, 0))}&owner=${managerId}&limit=100`,
      )
      .set(as(repToken));

    expect(repForcedScope.status).toBe(200);
    expect(
      repForcedScope.body.items.some(
        (item: Booking) => item.id === managerBooking.id,
      ),
    ).toBe(false);

    const managerForRep = await request(app.getHttpServer())
      .get(
        `/bookings?${range(daysFromNow(7, 0), daysFromNow(12, 0))}&owner=${repId}&limit=100`,
      )
      .set(as(managerToken));

    expect(managerForRep.status).toBe(200);
    expect(
      managerForRep.body.items.every(
        (item: Booking) => item.owner_id === repId,
      ),
    ).toBe(true);
    expect(managerForRep.body.total).toBeGreaterThan(0);

    const managerOwn = await request(app.getHttpServer())
      .get(
        `/bookings?${range(daysFromNow(7, 0), daysFromNow(12, 0))}&owner=me&limit=100`,
      )
      .set(as(managerToken));

    expect(managerOwn.status).toBe(200);
    expect(managerOwn.body.items.map((item: Booking) => item.id)).toEqual([
      managerBooking.id,
    ]);

    const overlapping = await request(app.getHttpServer())
      .get(
        `/bookings?${range(
          new Date(start.getTime() + 15 * 60_000),
          new Date(start.getTime() + 60 * 60_000),
        )}`,
      )
      .set(as(managerToken));

    expect(overlapping.status).toBe(200);
    expect(overlapping.body.total).toBe(1);
    expect(overlapping.body.items[0].id).toBe(managerBooking.id);

    const adjacent = await request(app.getHttpServer())
      .get(
        `/bookings?${range(
          new Date(start.getTime() - 30 * 60_000),
          start,
        )}`,
      )
      .set(as(managerToken));

    expect(adjacent.status).toBe(200);
    expect(adjacent.body.total).toBe(0);

    const badRange = await request(app.getHttpServer())
      .get(
        `/bookings?${range(daysFromNow(12, 0), daysFromNow(7, 0))}`,
      )
      .set(as(managerToken));

    expect(badRange.status).toBe(400);
    expect(badRange.body.error.fields.from).toBeDefined();

    const badOwner = await request(app.getHttpServer())
      .get('/bookings?owner=team')
      .set(as(managerToken));

    expect(badOwner.status).toBe(400);
    expect(badOwner.body.error.fields.owner).toBeDefined();

    const adminList = await request(app.getHttpServer())
      .get(
        `/bookings?${range(daysFromNow(7, 0), daysFromNow(12, 0))}&limit=100`,
      )
      .set(as(adminToken));

    expect(adminList.status).toBe(200);

    const unauthenticated = await request(app.getHttpServer()).get('/bookings');
    expect(unauthenticated.status).toBe(401);
  });

  it('lists upcoming reminders with the nearest lead time', async () => {
    const soon = new Date(Date.now() + 30 * 60_000);
    const later = new Date(Date.now() + 10 * 60 * 60_000);
    const tooFar = new Date(Date.now() + 30 * 60 * 60_000);
    const cancelled = new Date(Date.now() + 2 * 60 * 60_000);

    const soonBooking = await request(app.getHttpServer())
      .post('/bookings')
      .set(as(repToken))
      .send({ meeting_type: 'discovery', start_at: soon.toISOString() });

    const laterBooking = await request(app.getHttpServer())
      .post('/bookings')
      .set(as(repToken))
      .send({ meeting_type: 'demo', start_at: later.toISOString() });

    const farBooking = await request(app.getHttpServer())
      .post('/bookings')
      .set(as(repToken))
      .send({
        meeting_type: 'follow_up',
        start_at: tooFar.toISOString(),
      });

    const cancelledBooking = await request(app.getHttpServer())
      .post('/bookings')
      .set(as(repToken))
      .send({
        meeting_type: 'follow_up',
        start_at: cancelled.toISOString(),
      });

    expect(soonBooking.status).toBe(201);
    expect(laterBooking.status).toBe(201);
    expect(farBooking.status).toBe(201);
    expect(cancelledBooking.status).toBe(201);

    await request(app.getHttpServer())
      .post(`/bookings/${cancelledBooking.body.booking.id}/cancel`)
      .set(as(repToken));

    const reminders = await request(app.getHttpServer())
      .get('/bookings/reminders')
      .set(as(repToken));

    expect(reminders.status).toBe(200);
    const ids = reminders.body.items.map((item: Booking) => item.id);
    expect(ids).toContain(soonBooking.body.booking.id);
    expect(ids).toContain(laterBooking.body.booking.id);
    expect(ids).not.toContain(farBooking.body.booking.id);
    expect(ids).not.toContain(cancelledBooking.body.booking.id);
    expect(reminders.body.items[0]).toMatchObject({
      id: soonBooking.body.booking.id,
      reminder: '1h',
    });
    expect(reminders.body.items[1]).toMatchObject({
      id: laterBooking.body.booking.id,
      reminder: '24h',
    });
  });
});
