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

interface Opportunity {
  id: string;
  title: string;
  value: number;
  currency: string;
  probability: number;
  probability_overridden: boolean;
  expected_close_date: string | null;
  status: string;
  lost_reason: string | null;
  won_at: string | null;
  lost_at: string | null;
  owner_id: string | null;
  pipeline_id: string;
  stage_id: string;
  owner: { id: string; name: string } | null;
}

describe('opportunities', () => {
  let app: INestApplication;
  let adminToken: string;
  let managerToken: string;
  let repToken: string;
  let adminId: string;
  let managerId: string;
  let repId: string;
  let pipeline: Pipeline;
  let foreignPipelineId: string;
  let foreignStageId: string;
  let repOpportunity: Opportunity;
  let managerOpportunity: Opportunity;

  const token = `o${Date.now()}`;
  const search = `opp${token}`;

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
    adminId = admin.user.id;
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

    const foreign = await request(app.getHttpServer())
      .post('/pipelines')
      .set(as(adminToken))
      .send({
        name: `Foreign ${token}`,
        stages: [{ name: 'Foreign stage', probability: 45 }],
      });

    foreignPipelineId = foreign.body.pipeline.id;
    foreignStageId = foreign.body.pipeline.stages[0].id;
  });

  afterAll(async () => {
    await request(app.getHttpServer())
      .delete(`/pipelines/${foreignPipelineId}`)
      .set(as(adminToken));
    await app.close();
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

  function futureDate(days: number): string {
    const date = new Date();
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
  }

  it('lists active owners for assignment and scopes them for reps', async () => {
    const adminOwners = await request(app.getHttpServer())
      .get('/opportunities/owners')
      .set(as(adminToken));

    expect(adminOwners.status).toBe(200);
    expect(
      adminOwners.body.items.some(
        (owner: { id: string }) => owner.id === repId,
      ),
    ).toBe(true);

    const repOwners = await request(app.getHttpServer())
      .get('/opportunities/owners')
      .set(as(repToken));

    expect(repOwners.status).toBe(200);
    expect(repOwners.body.items).toHaveLength(1);
    expect(repOwners.body.items[0].id).toBe(repId);
  });

  it('creates opportunities with defaults and the stage probability', async () => {
    const created = await request(app.getHttpServer())
      .post('/opportunities')
      .set(as(repToken))
      .send({
        title: `${search} rep deal`,
        value: 12000,
        expected_close_date: futureDate(14),
        stage_id: pipeline.stages[0].id,
      });

    expect(created.status).toBe(201);
    expect(created.body.opportunity).toMatchObject({
      title: `${search} rep deal`,
      value: 12000,
      currency: 'USD',
      probability: pipeline.stages[0].probability,
      probability_overridden: false,
      expected_close_date: futureDate(14),
      status: 'open',
      lost_reason: null,
      won_at: null,
      lost_at: null,
      owner_id: repId,
      pipeline_id: pipeline.id,
      stage_id: pipeline.stages[0].id,
    });
    expect(created.body.opportunity.owner).toMatchObject({ id: repId });
    expect(created.body.opportunity.lead_score).toBeNull();

    repOpportunity = created.body.opportunity;

    const managerCreated = await request(app.getHttpServer())
      .post('/opportunities')
      .set(as(managerToken))
      .send({
        title: `${search} manager deal`,
        value: 45000,
        probability: 42,
        pipeline_id: pipeline.id,
        stage_id: pipeline.stages[0].id,
        owner_id: managerId,
      });

    expect(managerCreated.status).toBe(201);
    expect(managerCreated.body.opportunity).toMatchObject({
      value: 45000,
      probability: 42,
      probability_overridden: true,
      owner_id: managerId,
      stage_id: pipeline.stages[0].id,
    });
    managerOpportunity = managerCreated.body.opportunity;
  });

  it('rejects invalid fields, cross-pipeline stages, and rep reassignment', async () => {
    const base = {
      title: `${search} invalid`,
      value: 1000,
      pipeline_id: pipeline.id,
      stage_id: pipeline.stages[0].id,
    };

    const missingTitle = await request(app.getHttpServer())
      .post('/opportunities')
      .set(as(repToken))
      .send({ ...base, title: undefined });

    expect(missingTitle.status).toBe(400);
    expect(missingTitle.body.error.fields.title).toBeDefined();

    const negativeValue = await request(app.getHttpServer())
      .post('/opportunities')
      .set(as(repToken))
      .send({ ...base, value: -1 });

    expect(negativeValue.status).toBe(400);
    expect(negativeValue.body.error.fields.value).toBeDefined();

    const badProbability = await request(app.getHttpServer())
      .post('/opportunities')
      .set(as(repToken))
      .send({ ...base, probability: 101 });

    expect(badProbability.status).toBe(400);
    expect(badProbability.body.error.fields.probability).toBeDefined();

    const pastDate = await request(app.getHttpServer())
      .post('/opportunities')
      .set(as(repToken))
      .send({ ...base, expected_close_date: futureDate(-1) });

    expect(pastDate.status).toBe(400);
    expect(pastDate.body.error.fields.expected_close_date).toBeDefined();

    const crossPipeline = await request(app.getHttpServer())
      .post('/opportunities')
      .set(as(repToken))
      .send({ ...base, stage_id: foreignStageId });

    expect(crossPipeline.status).toBe(400);
    expect(crossPipeline.body.error.fields.stage_id).toBeDefined();

    const foreignOwner = await request(app.getHttpServer())
      .post('/opportunities')
      .set(as(repToken))
      .send({ ...base, owner_id: managerId });

    expect(foreignOwner.status).toBe(403);

    const wrongCurrency = await request(app.getHttpServer())
      .post('/opportunities')
      .set(as(repToken))
      .send({ ...base, currency: 'EUR' });

    expect(wrongCurrency.status).toBe(400);
    expect(wrongCurrency.body.error.fields.currency).toBeDefined();

    const closedAtCreate = await request(app.getHttpServer())
      .post('/opportunities')
      .set(as(repToken))
      .send({ ...base, status: 'won' });

    expect(closedAtCreate.status).toBe(400);
    expect(closedAtCreate.body.error.fields.status).toBeDefined();
  });

  it('lists with role scoping and board filters', async () => {
    const repList = await request(app.getHttpServer())
      .get(`/opportunities?search=${search}&limit=100`)
      .set(as(repToken));

    expect(repList.status).toBe(200);
    expect(repList.body.items).toHaveLength(1);
    expect(repList.body.items[0].id).toBe(repOpportunity.id);

    const ownDetail = await request(app.getHttpServer())
      .get(`/opportunities/${repOpportunity.id}`)
      .set(as(repToken));

    expect(ownDetail.status).toBe(200);
    expect(ownDetail.body.opportunity.id).toBe(repOpportunity.id);

    const foreignDetail = await request(app.getHttpServer())
      .get(`/opportunities/${managerOpportunity.id}`)
      .set(as(repToken));

    expect(foreignDetail.status).toBe(404);

    const managerList = await request(app.getHttpServer())
      .get(`/opportunities?search=${search}&limit=100`)
      .set(as(managerToken));

    expect(managerList.status).toBe(200);
    expect(managerList.body.total).toBe(2);

    const filtered = await request(app.getHttpServer())
      .get(
        `/opportunities?search=${search}&pipeline_id=${pipeline.id}&stage_id=${pipeline.stages[0].id}&status=open&owner=me&limit=1&offset=0`,
      )
      .set(as(managerToken));

    expect(filtered.status).toBe(200);
    expect(filtered.body).toMatchObject({ limit: 1, offset: 0, total: 1 });
    expect(filtered.body.items[0].id).toBe(managerOpportunity.id);

    const paged = await request(app.getHttpServer())
      .get(`/opportunities?search=${search}&limit=1&offset=1`)
      .set(as(adminToken));

    expect(paged.status).toBe(200);
    expect(paged.body.items).toHaveLength(1);
    expect(paged.body.total).toBe(2);

    const invalidStatus = await request(app.getHttpServer())
      .get('/opportunities?status=banana')
      .set(as(adminToken));

    expect(invalidStatus.status).toBe(400);
    expect(invalidStatus.body.error.fields.status).toBeDefined();
  });

  it('updates own opportunities and respects owner and role boundaries', async () => {
    const repUpdate = await request(app.getHttpServer())
      .patch(`/opportunities/${repOpportunity.id}`)
      .set(as(repToken))
      .send({
        title: `${search} rep deal renewed`,
        value: 13250.5,
        expected_close_date: futureDate(20),
      });

    expect(repUpdate.status).toBe(200);
    expect(repUpdate.body.opportunity).toMatchObject({
      title: `${search} rep deal renewed`,
      value: 13250.5,
      expected_close_date: futureDate(20),
    });

    const repForeign = await request(app.getHttpServer())
      .patch(`/opportunities/${managerOpportunity.id}`)
      .set(as(repToken))
      .send({ title: 'Not mine' });

    expect(repForeign.status).toBe(404);

    const managerUpdate = await request(app.getHttpServer())
      .patch(`/opportunities/${repOpportunity.id}`)
      .set(as(managerToken))
      .send({ value: 15000 });

    expect(managerUpdate.status).toBe(200);
    expect(managerUpdate.body.opportunity.value).toBe(15000);

    const pastDate = await request(app.getHttpServer())
      .patch(`/opportunities/${repOpportunity.id}`)
      .set(as(repToken))
      .send({ expected_close_date: futureDate(-1) });

    expect(pastDate.status).toBe(400);
    expect(pastDate.body.error.fields.expected_close_date).toBeDefined();

    const repOwners = await request(app.getHttpServer())
      .patch(`/opportunities/${repOpportunity.id}`)
      .set(as(repToken))
      .send({ owner_id: managerId });

    expect(repOwners.status).toBe(403);

    const adminAssign = await request(app.getHttpServer())
      .patch(`/opportunities/${repOpportunity.id}`)
      .set(as(adminToken))
      .send({ owner_id: adminId });

    expect(adminAssign.status).toBe(200);
    expect(adminAssign.body.opportunity.owner_id).toBe(adminId);

    const backToRep = await request(app.getHttpServer())
      .patch(`/opportunities/${repOpportunity.id}`)
      .set(as(adminToken))
      .send({ owner_id: repId });

    expect(backToRep.status).toBe(200);
  });

  it('moves stages and updates probability only when not overridden', async () => {
    const repMove = await request(app.getHttpServer())
      .patch(`/opportunities/${repOpportunity.id}/stage`)
      .set(as(repToken))
      .send({ stage_id: pipeline.stages[1].id });

    expect(repMove.status).toBe(200);
    expect(repMove.body.opportunity).toMatchObject({
      stage_id: pipeline.stages[1].id,
      probability: pipeline.stages[1].probability,
      probability_overridden: false,
    });

    const managerMove = await request(app.getHttpServer())
      .patch(`/opportunities/${managerOpportunity.id}/stage`)
      .set(as(managerToken))
      .send({ stage_id: pipeline.stages[2].id });

    expect(managerMove.status).toBe(200);
    expect(managerMove.body.opportunity).toMatchObject({
      stage_id: pipeline.stages[2].id,
      probability: 42,
      probability_overridden: true,
    });

    const override = await request(app.getHttpServer())
      .patch(`/opportunities/${repOpportunity.id}`)
      .set(as(repToken))
      .send({ probability: 77 });

    expect(override.status).toBe(200);
    expect(override.body.opportunity).toMatchObject({
      probability: 77,
      probability_overridden: true,
    });

    const moveBack = await request(app.getHttpServer())
      .patch(`/opportunities/${repOpportunity.id}/stage`)
      .set(as(repToken))
      .send({ stage_id: pipeline.stages[0].id });

    expect(moveBack.status).toBe(200);
    expect(moveBack.body.opportunity).toMatchObject({
      stage_id: pipeline.stages[0].id,
      probability: 77,
      probability_overridden: true,
    });

    const crossMove = await request(app.getHttpServer())
      .patch(`/opportunities/${repOpportunity.id}/stage`)
      .set(as(repToken))
      .send({ stage_id: foreignStageId });

    expect(crossMove.status).toBe(400);
    expect(crossMove.body.error.fields.stage_id).toBeDefined();

    const crossOwnerMove = await request(app.getHttpServer())
      .patch(`/opportunities/${managerOpportunity.id}/stage`)
      .set(as(repToken))
      .send({ stage_id: pipeline.stages[1].id });

    expect(crossOwnerMove.status).toBe(404);
  });

  it('marks opportunities lost with a reason and won without changing closed deals', async () => {
    const missingReason = await request(app.getHttpServer())
      .post(`/opportunities/${managerOpportunity.id}/lose`)
      .set(as(managerToken))
      .send({});

    expect(missingReason.status).toBe(400);
    expect(missingReason.body.error.fields.lost_reason).toBeDefined();

    const longReason = await request(app.getHttpServer())
      .post(`/opportunities/${managerOpportunity.id}/lose`)
      .set(as(managerToken))
      .send({ lost_reason: 'x'.repeat(501) });

    expect(longReason.status).toBe(400);
    expect(longReason.body.error.fields.lost_reason).toBeDefined();

    const lost = await request(app.getHttpServer())
      .post(`/opportunities/${managerOpportunity.id}/lose`)
      .set(as(managerToken))
      .send({ lost_reason: '  Budget moved to next quarter  ' });

    expect(lost.status).toBe(200);
    expect(lost.body.opportunity).toMatchObject({
      status: 'lost',
      lost_reason: 'Budget moved to next quarter',
      won_at: null,
    });
    expect(lost.body.opportunity.lost_at).toEqual(expect.any(String));

    const closedUpdate = await request(app.getHttpServer())
      .patch(`/opportunities/${managerOpportunity.id}`)
      .set(as(managerToken))
      .send({ value: 1 });

    expect(closedUpdate.status).toBe(409);
    expect(closedUpdate.body.error.code).toBe('closed_opportunity');

    const closedMove = await request(app.getHttpServer())
      .patch(`/opportunities/${managerOpportunity.id}/stage`)
      .set(as(managerToken))
      .send({ stage_id: pipeline.stages[3].id });

    expect(closedMove.status).toBe(409);

    const won = await request(app.getHttpServer())
      .post(`/opportunities/${repOpportunity.id}/win`)
      .set(as(repToken));

    expect(won.status).toBe(200);
    expect(won.body.opportunity).toMatchObject({
      status: 'won',
      lost_reason: null,
    });
    expect(won.body.opportunity.won_at).toEqual(expect.any(String));

    const wonAgain = await request(app.getHttpServer())
      .post(`/opportunities/${repOpportunity.id}/win`)
      .set(as(repToken));

    expect(wonAgain.status).toBe(409);
    expect(wonAgain.body.error.code).toBe('invalid_status');

    const openList = await request(app.getHttpServer())
      .get(`/opportunities?search=${search}&status=open&limit=100`)
      .set(as(adminToken));

    expect(openList.status).toBe(200);
    expect(openList.body.total).toBe(0);
  });
});
