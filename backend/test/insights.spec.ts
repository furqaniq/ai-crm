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
}

interface Pipeline {
  id: string;
  is_default: boolean;
  stages: Stage[];
}

interface Insight {
  id: string;
  type: string;
  message: string;
  severity: string;
  related_type: string;
  related_id: string;
  related_at: string;
  generated_at: string;
}

describe('AI insights', () => {
  let app: INestApplication;
  let pool: Pool;
  let adminToken: string;
  let repToken: string;
  let repId: string;
  let pipeline: Pipeline;
  let staleId: string;
  let highValueId: string;
  let stuckId: string;
  const opportunityIds: string[] = [];

  const token = `i${Date.now()}`;

  beforeAll(async () => {
    pool = new Pool({ connectionString: process.env.DATABASE_URL });
    await runMigrations(pool);
    await runSeed(pool);

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.init();

    const admin = await login('admin@demo.com');
    adminToken = admin.accessToken;

    const repEmail = `insights-rep-${token}@example.com`;
    const repUser = await request(app.getHttpServer())
      .post('/users')
      .set(as(adminToken))
      .send({
        email: repEmail,
        name: `Insights Rep ${token}`,
        role: 'rep',
        password: 'Secret@123',
      });

    expect(repUser.status).toBe(201);
    repId = repUser.body.user.id;

    const rep = await login(repEmail, 'Secret@123');
    repToken = rep.accessToken;

    const pipelines = await request(app.getHttpServer())
      .get('/pipelines?limit=100')
      .set(as(repToken));

    pipeline = (pipelines.body.items as Pipeline[]).find(
      (item) => item.is_default,
    )!;

    const stale = await createOpportunity(
      `Stale ${token}`,
      1000,
      pipeline.stages[0].id,
    );
    const highValue = await createOpportunity(
      `High value ${token}`,
      10000,
      pipeline.stages[1].id,
    );
    const stuck = await createOpportunity(
      `Stuck ${token}`,
      3000,
      pipeline.stages[3].id,
    );
    const fresh = await createOpportunity(
      `Fresh ${token}`,
      3000,
      pipeline.stages[3].id,
    );

    staleId = stale;
    highValueId = highValue;
    stuckId = stuck;

    await setTimes(stale, 30, 30);
    await addActivity(stale, 20);

    await setTimes(highValue, 20, 20);
    await addActivity(highValue, 10);

    await setTimes(stuck, 20, 20);
    await addActivity(stuck, 1);

    await setTimes(fresh, 20, 2);
    await addActivity(fresh, 1);
  });

  afterAll(async () => {
    await pool.end();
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

  async function createOpportunity(
    title: string,
    value: number,
    stageId: string,
  ): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/opportunities')
      .set(as(repToken))
      .send({ title, value, stage_id: stageId });

    expect(response.status).toBe(201);
    const id = response.body.opportunity.id as string;
    opportunityIds.push(id);
    return id;
  }

  async function setTimes(
    id: string,
    createdDaysAgo: number,
    updatedDaysAgo: number,
  ): Promise<void> {
    await pool.query(
      `UPDATE opportunities
       SET created_at = now() - ($2 || ' days')::interval,
           updated_at = now() - ($3 || ' days')::interval
       WHERE id = $1`,
      [id, createdDaysAgo, updatedDaysAgo],
    );
  }

  async function addActivity(id: string, daysAgo: number): Promise<void> {
    await pool.query(
      `INSERT INTO activities (
         type, subject, owner_id, related_type, related_id, created_at, updated_at
       )
       VALUES ('task', $2, $3, 'opportunity', $1,
               now() - ($4 || ' days')::interval,
               now() - ($4 || ' days')::interval)`,
      [id, `Touch ${id}`, repId, daysAgo],
    );
  }

  it('returns the cached, severity-ordered panel for the actor scope', async () => {
    const response = await request(app.getHttpServer())
      .get('/insights')
      .set(as(repToken));

    expect(response.status).toBe(200);
    const items = response.body.items as Insight[];

    expect(items).toHaveLength(3);
    expect(items[0].severity).toBe('critical');
    expect(items[0]).toMatchObject({
      type: 'high_value_no_touch',
      related_type: 'opportunity',
      related_id: highValueId,
    });
    expect(items.slice(1).every((item) => item.severity === 'warning')).toBe(
      true,
    );
    expect(items.map((item) => item.related_id)).toEqual(
      expect.arrayContaining([staleId, stuckId]),
    );
    expect(items.map((item) => item.related_id)).not.toContain(
      opportunityIds[3],
    );

    for (const item of items) {
      expect(item.message.length).toBeGreaterThan(0);
      expect(item.generated_at).toBe(response.body.generated_at);
    }

    const cached = await pool.query<{ count: number }>(
      'SELECT count(*)::int AS count FROM ai_insights WHERE related_id = ANY($1::uuid[])',
      [[staleId, highValueId, stuckId]],
    );
    expect(cached.rows[0].count).toBe(3);
  });

  it('refreshes after source changes and drops resolved insights', async () => {
    await addActivity(staleId, 0);

    const refreshed = await request(app.getHttpServer())
      .post('/insights/refresh')
      .set(as(repToken));

    expect(refreshed.status).toBe(200);
    const items = refreshed.body.items as Insight[];
    expect(items).toHaveLength(2);
    expect(items.map((item) => item.related_id)).not.toContain(staleId);

    const dashboard = await request(app.getHttpServer())
      .get('/dashboard?range=30d')
      .set(as(repToken));

    expect(dashboard.status).toBe(200);
    expect(dashboard.body.insights).toHaveLength(2);
    expect(
      (dashboard.body.insights as Insight[]).map((item) => item.related_id),
    ).toEqual(expect.arrayContaining([highValueId, stuckId]));
  });

  it('surfaces unassigned leads to managers and admins, not reps', async () => {
    const lead = await pool.query<{ id: string }>(
      `INSERT INTO leads (first_name, last_name, company, status, created_at, updated_at)
       VALUES ('Loose', $1, 'Loose Co', 'new', now(), now())
       RETURNING id`,
      [`Insight${token}`],
    );
    const leadId = lead.rows[0].id;

    const admin = await request(app.getHttpServer())
      .get('/insights')
      .set(as(adminToken));

    expect(admin.status).toBe(200);
    const adminItem = (admin.body.items as Insight[]).find(
      (item) => item.related_id === leadId,
    );
    expect(adminItem).toMatchObject({
      type: 'unassigned_lead',
      severity: 'info',
      related_type: 'lead',
    });

    const rep = await request(app.getHttpServer())
      .get('/insights')
      .set(as(repToken));

    expect(rep.status).toBe(200);
    expect(
      (rep.body.items as Insight[]).some((item) => item.related_id === leadId),
    ).toBe(false);
  });
});
