import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Pool } from 'pg';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { runMigrations } from '../src/db/migrate';
import { runSeed } from '../src/db/seed';

describe('lead scoring endpoint', () => {
  let app: INestApplication;
  let adminToken: string;
  let managerToken: string;
  let repToken: string;
  let repLeadId: string;
  let adminLeadId: string;
  const createdIds: string[] = [];
  const token = `s${Date.now()}`;
  const suffix = String(Date.now()).slice(-4);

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

    adminToken = (await login('admin@demo.com')).accessToken;
    managerToken = (await login('manager@demo.com')).accessToken;
    repToken = (await login('rep@demo.com')).accessToken;
  });

  afterAll(async () => {
    for (const id of createdIds) {
      await request(app.getHttpServer())
        .post(`/leads/${id}/archive`)
        .set(as(adminToken))
        .catch(() => undefined);
    }
    await app.close();
  });

  function login(email: string) {
    return request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password: 'Demo@1234' })
      .then((response) => response.body);
  }

  function as(value: string) {
    return { Authorization: `Bearer ${value}` };
  }

  it('scores a lead on create and returns the explanation on demand', async () => {
    const created = await request(app.getHttpServer())
      .post('/leads')
      .set(as(repToken))
      .send({
        first_name: 'Score',
        last_name: `Rep${token}`,
        company: 'Scoring Co',
        email: `score.${token}@example.com`,
        phone: `+1 555 07${suffix}`,
        source: 'referral',
        status: 'qualified',
        tags: ['enterprise', 'priority'],
        notes: 'Budget confirmed.',
      });

    expect(created.status).toBe(201);
    expect(created.body.lead.score).toBe(66);
    repLeadId = created.body.lead.id;
    createdIds.push(repLeadId);

    const scored = await request(app.getHttpServer())
      .post(`/leads/${repLeadId}/score`)
      .set(as(repToken));

    expect(scored.status).toBe(200);
    expect(scored.body.score).toMatchObject({
      value: 66,
      band: 'warm',
    });
    expect(scored.body.score.reasons).toHaveLength(4);
    expect(scored.body.score.reasons[0]).toMatch(/^Firmographic fit/);
    expect(scored.body.lead.score).toBe(66);

    const detail = await request(app.getHttpServer())
      .get(`/leads/${repLeadId}`)
      .set(as(repToken));

    expect(detail.body.lead.score).toBe(66);
  });

  it('rescores after a lead update', async () => {
    const updated = await request(app.getHttpServer())
      .patch(`/leads/${repLeadId}`)
      .set(as(repToken))
      .send({ status: 'unqualified', tags: [] });

    expect(updated.status).toBe(200);
    expect(updated.body.lead.score).toBe(47);

    const scored = await request(app.getHttpServer())
      .post(`/leads/${repLeadId}/score`)
      .set(as(managerToken));

    expect(scored.status).toBe(200);
    expect(scored.body.score).toMatchObject({ value: 47, band: 'cold' });
  });

  it('hides other owners from reps and allows admins to score unassigned leads', async () => {
    const unassigned = await request(app.getHttpServer())
      .post('/leads')
      .set(as(adminToken))
      .send({
        first_name: 'Unassigned',
        last_name: `Score${token}`,
        company: 'Orphan Co',
        email: `unassigned.${token}@example.com`,
        source: 'web',
        owner_id: null,
      });

    expect(unassigned.status).toBe(201);
    adminLeadId = unassigned.body.lead.id;
    createdIds.push(adminLeadId);

    const repAttempt = await request(app.getHttpServer())
      .post(`/leads/${adminLeadId}/score`)
      .set(as(repToken));

    expect(repAttempt.status).toBe(404);

    const adminScore = await request(app.getHttpServer())
      .post(`/leads/${adminLeadId}/score`)
      .set(as(adminToken));

    expect(adminScore.status).toBe(200);
    expect(adminScore.body.score.value).toBe(
      unassigned.body.lead.score,
    );
  });

  it('requires authentication', async () => {
    const response = await request(app.getHttpServer()).post(
      `/leads/${repLeadId}/score`,
    );

    expect(response.status).toBe(401);
  });
});
