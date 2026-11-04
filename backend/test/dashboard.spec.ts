import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Pool } from 'pg';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { runMigrations } from '../src/db/migrate';
import { runSeed } from '../src/db/seed';

interface Stage {
  id: string;
  name: string;
  position: number;
}

interface Pipeline {
  id: string;
  name: string;
  is_default: boolean;
  stages: Stage[];
}

interface DashboardStage {
  stage_id: string;
  name: string;
  position: number;
  count: number;
  value: number;
}

interface DashboardSummary {
  range: { key: string; label: string; from: string; to: string };
  currency: string;
  timezone: string;
  kpis: {
    total_leads: number;
    new_leads: number;
    conversion_rate: number;
    pipeline_value: number;
    bookings: number;
  };
  funnel: {
    pipeline: { id: string; name: string } | null;
    stages: DashboardStage[];
  };
  recent_activity: {
    id: string;
    type: string;
    action: string;
    title: string;
    detail: string | null;
    at: string;
    related_id: string;
  }[];
}

describe('dashboard', () => {
  let app: INestApplication;
  let pool: Pool;
  let adminToken: string;
  let repToken: string;
  let repId: string;
  let pipeline: Pipeline;
  let activeLeadId: string;
  let archivedLeadId: string;
  let wonOpportunityId: string;
  let bookingId: string;

  const token = `d${Date.now()}`;

  beforeAll(async () => {
    pool = new Pool({ connectionString: process.env.DATABASE_URL });
    await runMigrations(pool);
    await runSeed(pool);

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.init();

    const admin = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'admin@demo.com', password: 'Demo@1234' });
    adminToken = admin.body.accessToken;

    const repEmail = `dashboard-rep-${token}@example.com`;
    const repUser = await request(app.getHttpServer())
      .post('/users')
      .set(as(adminToken))
      .send({
        email: repEmail,
        name: `Dashboard Rep ${token}`,
        role: 'rep',
        password: 'Secret@123',
      });

    expect(repUser.status).toBe(201);
    repId = repUser.body.user.id;

    const rep = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: repEmail, password: 'Secret@123' });
    repToken = rep.body.accessToken;

    const pipelines = await request(app.getHttpServer())
      .get('/pipelines?limit=100')
      .set(as(repToken));

    pipeline = (pipelines.body.items as Pipeline[]).find(
      (item) => item.is_default,
    )!;

    const activeLead = await request(app.getHttpServer())
      .post('/leads')
      .set(as(repToken))
      .send({
        first_name: 'Active',
        last_name: `Dashboard${token}`,
        company: `Active Co ${token}`,
        email: `active.${token}@example.com`,
      });

    expect(activeLead.status).toBe(201);
    activeLeadId = activeLead.body.lead.id;

    const archivedLead = await request(app.getHttpServer())
      .post('/leads')
      .set(as(repToken))
      .send({
        first_name: 'Archived',
        last_name: `Dashboard${token}`,
        company: `Archived Co ${token}`,
        email: `archived.${token}@example.com`,
      });

    expect(archivedLead.status).toBe(201);
    archivedLeadId = archivedLead.body.lead.id;

    const archived = await request(app.getHttpServer())
      .post(`/leads/${archivedLeadId}/archive`)
      .set(as(adminToken));
    expect(archived.status).toBe(200);

    await pool.query(
      `INSERT INTO leads (
         first_name, last_name, company, email, source, status, owner_id,
         created_at, updated_at
       )
       VALUES ($1, $2, $3, $4, 'manual', 'new', $5,
               now() - interval '10 days', now() - interval '10 days')`,
      [
        'Older',
        `Dashboard${token}`,
        `Older Co ${token}`,
        `older.${token}@example.com`,
        repId,
      ],
    );

    const qualified = await request(app.getHttpServer())
      .post('/opportunities')
      .set(as(repToken))
      .send({
        title: `Qualified deal ${token}`,
        value: 12000,
        stage_id: pipeline.stages[1].id,
      });

    expect(qualified.status).toBe(201);

    const won = await request(app.getHttpServer())
      .post('/opportunities')
      .set(as(repToken))
      .send({
        title: `Won deal ${token}`,
        value: 8000,
        stage_id: pipeline.stages[2].id,
      });

    expect(won.status).toBe(201);
    wonOpportunityId = won.body.opportunity.id;

    const wonResult = await request(app.getHttpServer())
      .post(`/opportunities/${wonOpportunityId}/win`)
      .set(as(repToken));
    expect(wonResult.status).toBe(200);

    const proposal = await request(app.getHttpServer())
      .post('/opportunities')
      .set(as(repToken))
      .send({
        title: `Proposal deal ${token}`,
        value: 5000,
        stage_id: pipeline.stages[2].id,
      });

    expect(proposal.status).toBe(201);

    const booking = await request(app.getHttpServer())
      .post('/bookings')
      .set(as(repToken))
      .send({
        meeting_type: 'discovery',
        start_at: daysFromNow(7, 10),
        lead_id: activeLeadId,
      });

    expect(booking.status).toBe(201);
    bookingId = booking.body.booking.id;

    const cancelled = await request(app.getHttpServer())
      .post('/bookings')
      .set(as(repToken))
      .send({
        meeting_type: 'demo',
        start_at: daysFromNow(8, 14),
        lead_id: activeLeadId,
      });

    expect(cancelled.status).toBe(201);
    const cancelResult = await request(app.getHttpServer())
      .post(`/bookings/${cancelled.body.booking.id}/cancel`)
      .set(as(repToken));
    expect(cancelResult.status).toBe(200);

    const activity = await request(app.getHttpServer())
      .post('/activities')
      .set(as(repToken))
      .send({
        type: 'task',
        subject: `Dashboard follow-up ${token}`,
        due_at: new Date(Date.now() + 24 * 3_600_000).toISOString(),
        related_type: 'lead',
        related_id: activeLeadId,
      });

    expect(activity.status).toBe(201);
  });

  afterAll(async () => {
    await pool.end();
    await app.close();
  });

  function as(accessToken: string) {
    return { Authorization: `Bearer ${accessToken}` };
  }

  function daysFromNow(days: number, hour: number): string {
    const date = new Date();
    date.setUTCDate(date.getUTCDate() + days);
    date.setUTCHours(hour, 0, 0, 0);
    return date.toISOString();
  }

  it('composes KPIs, the default-pipeline funnel, and recent changes', async () => {
    const response = await request(app.getHttpServer())
      .get('/dashboard?range=30d')
      .set(as(repToken));

    expect(response.status).toBe(200);
    const summary = response.body as DashboardSummary;

    expect(summary.range).toMatchObject({ key: '30d', label: 'Last 30 days' });
    expect(new Date(summary.range.to).getTime()).toBeGreaterThan(
      new Date(summary.range.from).getTime(),
    );
    expect(summary.currency).toBe('USD');
    expect(summary.timezone).toBe('UTC');

    expect(summary.kpis).toEqual({
      total_leads: 2,
      new_leads: 2,
      conversion_rate: 33.3,
      pipeline_value: 17000,
      bookings: 1,
    });

    expect(summary.funnel.pipeline).toMatchObject({
      id: pipeline.id,
      name: pipeline.name,
    });
    expect(summary.funnel.stages.map((stage) => stage.name)).toEqual(
      pipeline.stages.map((stage) => stage.name),
    );

    const qualified = summary.funnel.stages.find(
      (stage) => stage.name === 'Qualified',
    );
    const proposal = summary.funnel.stages.find(
      (stage) => stage.name === 'Proposal',
    );
    const other = summary.funnel.stages.find(
      (stage) => stage.name === 'New',
    );

    expect(qualified).toMatchObject({ count: 1, value: 12000 });
    expect(proposal).toMatchObject({ count: 1, value: 5000 });
    expect(other).toMatchObject({ count: 0, value: 0 });

    expect(summary.recent_activity).toHaveLength(8);
    expect(new Set(summary.recent_activity.map((item) => item.type))).toEqual(
      new Set(['lead', 'opportunity', 'booking', 'activity']),
    );
    expect(
      summary.recent_activity.some(
        (item) =>
          item.related_id === activeLeadId && item.action === 'created',
      ),
    ).toBe(true);
    expect(
      summary.recent_activity.some(
        (item) => item.related_id === archivedLeadId && item.action === 'archived',
      ),
    ).toBe(true);
    expect(
      summary.recent_activity.some(
        (item) => item.related_id === wonOpportunityId && item.action === 'won',
      ),
    ).toBe(true);
    expect(
      summary.recent_activity.some(
        (item) => item.related_id === bookingId && item.action === 'created',
      ),
    ).toBe(true);
    expect(
      summary.recent_activity.some(
        (item) => item.title === `Dashboard follow-up ${token}`,
      ),
    ).toBe(true);
    expect(
      summary.recent_activity.some((item) =>
        item.title.includes(`Older Dashboard${token}`),
      ),
    ).toBe(false);
  });

  it('refetches by date range and rejects unknown ranges', async () => {
    const week = await request(app.getHttpServer())
      .get('/dashboard?range=7d')
      .set(as(repToken));
    const month = await request(app.getHttpServer())
      .get('/dashboard?range=30d')
      .set(as(repToken));

    expect(week.status).toBe(200);
    expect(month.status).toBe(200);
    expect(week.body.range).toMatchObject({ key: '7d', label: 'Last 7 days' });
    expect(week.body.kpis.total_leads).toBe(2);
    expect(week.body.kpis.new_leads).toBe(1);
    expect(month.body.kpis.new_leads).toBe(2);
    expect(new Date(week.body.range.from).getTime()).toBeGreaterThan(
      new Date(month.body.range.from).getTime(),
    );

    const invalid = await request(app.getHttpServer())
      .get('/dashboard?range=forever')
      .set(as(repToken));

    expect(invalid.status).toBe(400);
    expect(invalid.body.error).toMatchObject({
      code: 'validation_error',
      message: 'Validation failed',
    });
    expect(invalid.body.error.fields.range).toBeDefined();
  });

  it('does not leak another rep’s records', async () => {
    const otherEmail = `dashboard-other-${token}@example.com`;
    const otherUser = await request(app.getHttpServer())
      .post('/users')
      .set(as(adminToken))
      .send({
        email: otherEmail,
        name: `Other Rep ${token}`,
        role: 'rep',
        password: 'Secret@123',
      });

    expect(otherUser.status).toBe(201);

    const otherLogin = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: otherEmail, password: 'Secret@123' });

    const otherLead = await request(app.getHttpServer())
      .post('/leads')
      .set(as(otherLogin.body.accessToken))
      .send({
        first_name: 'Private',
        last_name: `Other${token}`,
        company: `Private Co ${token}`,
        email: `private.${token}@example.com`,
      });

    expect(otherLead.status).toBe(201);

    const response = await request(app.getHttpServer())
      .get('/dashboard?range=30d')
      .set(as(repToken));

    expect(response.status).toBe(200);
    expect(response.body.kpis.total_leads).toBe(2);
    expect(
      response.body.recent_activity.some((item: { title: string }) =>
        item.title.includes(`Private Other${token}`),
      ),
    ).toBe(false);
  });
});
