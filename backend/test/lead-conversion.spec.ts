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
  probability: number;
}

interface Pipeline {
  id: string;
  name: string;
  is_default: boolean;
  stages: Stage[];
}

describe('lead conversion', () => {
  let app: INestApplication;
  let pool: Pool;
  let adminToken: string;
  let managerToken: string;
  let repToken: string;
  let managerId: string;
  let repId: string;
  let pipeline: Pipeline;

  const token = `c${Date.now()}`;
  const search = `convert${token}`;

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
    const manager = await login('manager@demo.com');
    managerToken = manager.accessToken;
    managerId = manager.user.id;
    const rep = await login('rep@demo.com');
    repToken = rep.accessToken;
    repId = rep.user.id;

    const pipelines = await request(app.getHttpServer())
      .get('/pipelines?limit=100')
      .set(as(adminToken));

    pipeline = (pipelines.body.items as Pipeline[]).find(
      (item) => item.is_default,
    )!;
  });

  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  function login(email: string) {
    return request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password: 'Demo@1234' })
      .then((response) => response.body);
  }

  function as(accessToken: string) {
    return { Authorization: `Bearer ${accessToken}` };
  }

  async function createLead(
    accessToken: string,
    overrides: Record<string, unknown> = {},
  ) {
    const response = await request(app.getHttpServer())
      .post('/leads')
      .set(as(accessToken))
      .send({
        first_name: 'Mira',
        last_name: `${search}`,
        company: `Harborline ${token}`,
        email: `mira.${token}@example.com`,
        status: 'qualified',
        ...overrides,
      });

    expect(response.status).toBe(201);
    return response.body.lead as { id: string; status: string };
  }

  async function attachHistory(leadId: string) {
    const note = await pool.query<{ id: string }>(
      `INSERT INTO notes (body, related_type, related_id, author_id)
       VALUES ('Converted with history', 'lead', $1, $2)
       RETURNING id`,
      [leadId, repId],
    );
    const activity = await pool.query<{ id: string }>(
      `INSERT INTO activities
         (type, subject, notes, due_at, owner_id, related_type, related_id)
       VALUES ('task', 'Follow up after conversion', 'Keep the context',
               now() + interval '1 day', $1, 'lead', $2)
       RETURNING id`,
      [repId, leadId],
    );

    return {
      noteId: note.rows[0].id,
      activityId: activity.rows[0].id,
    };
  }

  it('converts a lead atomically and moves its notes and activities', async () => {
    const lead = await createLead(repToken);
    const history = await attachHistory(lead.id);

    const converted = await request(app.getHttpServer())
      .post(`/leads/${lead.id}/convert`)
      .set(as(repToken));

    expect(converted.status).toBe(201);
    expect(converted.body).toMatchObject({
      lead: { id: lead.id, status: 'converted' },
      opportunity: {
        lead_id: lead.id,
        pipeline_id: pipeline.id,
        stage_id: pipeline.stages[0].id,
        title: `Harborline ${token} — Mira ${search}`,
        value: 0,
        currency: 'USD',
        probability: pipeline.stages[0].probability,
        probability_overridden: false,
        status: 'open',
        owner_id: repId,
      },
    });

    const opportunityId = converted.body.opportunity.id as string;

    const movedNote = await pool.query<{
      related_type: string;
      related_id: string;
    }>('SELECT related_type, related_id FROM notes WHERE id = $1', [
      history.noteId,
    ]);
    const movedActivity = await pool.query<{
      related_type: string;
      related_id: string;
    }>('SELECT related_type, related_id FROM activities WHERE id = $1', [
      history.activityId,
    ]);

    expect(movedNote.rows[0]).toEqual({
      related_type: 'opportunity',
      related_id: opportunityId,
    });
    expect(movedActivity.rows[0]).toEqual({
      related_type: 'opportunity',
      related_id: opportunityId,
    });

    const activeList = await request(app.getHttpServer())
      .get(`/leads?search=${search}`)
      .set(as(repToken));

    expect(activeList.status).toBe(200);
    expect(activeList.body.total).toBe(0);

    const convertedList = await request(app.getHttpServer())
      .get(`/leads?search=${search}&status=converted`)
      .set(as(repToken));

    expect(convertedList.status).toBe(200);
    expect(convertedList.body.total).toBe(1);
    expect(convertedList.body.items[0].id).toBe(lead.id);

    const opportunityList = await request(app.getHttpServer())
      .get(`/opportunities?search=${encodeURIComponent(`${token} — Mira`)}`)
      .set(as(repToken));

    expect(opportunityList.status).toBe(200);
    expect(opportunityList.body.total).toBe(1);
    expect(opportunityList.body.items[0].id).toBe(opportunityId);

    const again = await request(app.getHttpServer())
      .post(`/leads/${lead.id}/convert`)
      .set(as(repToken));

    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('lead_converted');
  });

  it('rejects archived leads and leads owned by someone else', async () => {
    const archived = await createLead(repToken, {
      last_name: `Archived${token}`,
      email: `archived.${token}@example.com`,
    });

    const archive = await request(app.getHttpServer())
      .post(`/leads/${archived.id}/archive`)
      .set(as(repToken));

    expect(archive.status).toBe(200);

    const converted = await request(app.getHttpServer())
      .post(`/leads/${archived.id}/convert`)
      .set(as(repToken));

    expect(converted.status).toBe(409);
    expect(converted.body.error.code).toBe('lead_archived');

    const managerLead = await createLead(managerToken, {
      last_name: `Manager${token}`,
      email: `manager.${token}@example.com`,
    });

    expect(managerLead.id).toBeDefined();

    const foreign = await request(app.getHttpServer())
      .post(`/leads/${managerLead.id}/convert`)
      .set(as(repToken));

    expect(foreign.status).toBe(404);
    expect(foreign.body.error.code).toBe('not_found');
    expect(managerId).toBeDefined();
  });

  it('rolls back every write when the conversion fails midway', async () => {
    const lead = await createLead(repToken, {
      last_name: `Rollback${token}`,
      email: `rollback.${token}@example.com`,
    });
    const history = await attachHistory(lead.id);
    const trigger = `fail_conversion_${token}`;
    const fn = `fail_conversion_fn_${token}`;

    await pool.query(`
      CREATE FUNCTION ${fn}() RETURNS trigger AS $$
      BEGIN
        IF NEW.status = 'converted' THEN
          RAISE EXCEPTION 'forced conversion failure';
        END IF;
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;
    `);
    await pool.query(`
      CREATE TRIGGER ${trigger}
      BEFORE UPDATE OF status ON leads
      FOR EACH ROW
      WHEN (NEW.status = 'converted')
      EXECUTE FUNCTION ${fn}();
    `);

    const consoleError = jest
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);

    try {
      const failed = await request(app.getHttpServer())
        .post(`/leads/${lead.id}/convert`)
        .set(as(repToken));

      expect(failed.status).toBe(500);
    } finally {
      consoleError.mockRestore();
      await pool.query(`DROP TRIGGER IF EXISTS ${trigger} ON leads`);
      await pool.query(`DROP FUNCTION IF EXISTS ${fn}()`);
    }

    const opportunities = await pool.query<{ count: number }>(
      'SELECT count(*)::int AS count FROM opportunities WHERE lead_id = $1',
      [lead.id],
    );
    const row = await pool.query<{ status: string }>(
      'SELECT status FROM leads WHERE id = $1',
      [lead.id],
    );
    const note = await pool.query<{ related_type: string }>(
      'SELECT related_type FROM notes WHERE id = $1',
      [history.noteId],
    );
    const activity = await pool.query<{ related_type: string }>(
      'SELECT related_type FROM activities WHERE id = $1',
      [history.activityId],
    );

    expect(opportunities.rows[0].count).toBe(0);
    expect(row.rows[0].status).toBe('qualified');
    expect(note.rows[0].related_type).toBe('lead');
    expect(activity.rows[0].related_type).toBe('lead');
  });
});
