import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Pool } from 'pg';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { runMigrations } from '../src/db/migrate';
import { runSeed } from '../src/db/seed';

interface Stage {
  id: string;
  pipeline_id: string;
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

describe('pipelines', () => {
  let app: INestApplication;
  let adminToken: string;
  let managerToken: string;
  let repToken: string;
  let tempId: string;
  let tempStages: Stage[];
  let defaultPipeline: Pipeline;

  const token = `p${Date.now()}`;
  const tempName = `Config ${token}`;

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

  it('lists the seeded default pipeline with ordered stages for every role', async () => {
    const response = await request(app.getHttpServer())
      .get('/pipelines?limit=100')
      .set(as(repToken));

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      total: expect.any(Number),
      limit: 100,
      offset: 0,
    });
    expect(Array.isArray(response.body.items)).toBe(true);

    const defaults = (response.body.items as Pipeline[]).filter(
      (pipeline) => pipeline.is_default,
    );
    expect(defaults).toHaveLength(1);

    defaultPipeline = defaults[0];
    expect(defaultPipeline.stages.length).toBeGreaterThan(0);
    expect(defaultPipeline.stages.map((stage) => stage.position)).toEqual(
      defaultPipeline.stages.map((_, index) => index + 1),
    );
    expect(defaultPipeline.stages[0].name).toBeTruthy();
  });

  it('lets only admins create pipelines and validates the payload', async () => {
    const asManager = await request(app.getHttpServer())
      .post('/pipelines')
      .set(as(managerToken))
      .send({ name: `${tempName} manager`, stages: [{ name: 'Discovery' }] });

    expect(asManager.status).toBe(403);

    const asRep = await request(app.getHttpServer())
      .post('/pipelines')
      .set(as(repToken))
      .send({ name: `${tempName} rep`, stages: [{ name: 'Discovery' }] });

    expect(asRep.status).toBe(403);

    const missing = await request(app.getHttpServer())
      .post('/pipelines')
      .set(as(adminToken))
      .send({});

    expect(missing.status).toBe(400);
    expect(missing.body.error.fields.name).toBeDefined();
    expect(missing.body.error.fields.stages).toBeDefined();

    const noStages = await request(app.getHttpServer())
      .post('/pipelines')
      .set(as(adminToken))
      .send({ name: tempName, stages: [] });

    expect(noStages.status).toBe(400);
    expect(noStages.body.error.fields.stages).toBeDefined();

    const duplicateStages = await request(app.getHttpServer())
      .post('/pipelines')
      .set(as(adminToken))
      .send({
        name: tempName,
        stages: [{ name: 'Discovery' }, { name: ' discovery ' }],
      });

    expect(duplicateStages.status).toBe(400);
    expect(duplicateStages.body.error.fields.stages).toBeDefined();

    const badProbability = await request(app.getHttpServer())
      .post('/pipelines')
      .set(as(adminToken))
      .send({
        name: tempName,
        stages: [{ name: 'Discovery', probability: 101 }],
      });

    expect(badProbability.status).toBe(400);
    expect(badProbability.body.error.fields.stages).toBeDefined();

    const created = await request(app.getHttpServer())
      .post('/pipelines')
      .set(as(adminToken))
      .send({
        name: tempName,
        stages: [
          { name: 'Discovery', probability: 20 },
          { name: 'Close', probability: 80 },
        ],
      });

    expect(created.status).toBe(201);
    expect(created.body.pipeline).toMatchObject({
      name: tempName,
      is_default: false,
    });
    expect(created.body.pipeline.stages).toHaveLength(2);
    expect(
      created.body.pipeline.stages.map((stage: Stage) => ({
        name: stage.name,
        position: stage.position,
        probability: stage.probability,
      })),
    ).toEqual([
      { name: 'Discovery', position: 1, probability: 20 },
      { name: 'Close', position: 2, probability: 80 },
    ]);

    tempId = created.body.pipeline.id;
    tempStages = created.body.pipeline.stages;
  });

  it('updates pipeline names and rejects duplicate names', async () => {
    const asRep = await request(app.getHttpServer())
      .patch(`/pipelines/${tempId}`)
      .set(as(repToken))
      .send({ name: `${tempName} rep` });

    expect(asRep.status).toBe(403);

    const duplicate = await request(app.getHttpServer())
      .patch(`/pipelines/${tempId}`)
      .set(as(managerToken))
      .send({ name: defaultPipeline.name });

    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('pipeline_name_taken');

    const renamed = await request(app.getHttpServer())
      .patch(`/pipelines/${tempId}`)
      .set(as(managerToken))
      .send({ name: `${tempName} renamed` });

    expect(renamed.status).toBe(200);
    expect(renamed.body.pipeline.name).toBe(`${tempName} renamed`);
  });

  it('adds, renames, and reorders stages while rejecting invalid orderings', async () => {
    const badProbability = await request(app.getHttpServer())
      .patch(`/pipelines/${tempId}/stages/${tempStages[0].id}`)
      .set(as(managerToken))
      .send({ probability: 101 });

    expect(badProbability.status).toBe(400);
    expect(badProbability.body.error.fields.probability).toBeDefined();

    const added = await request(app.getHttpServer())
      .post(`/pipelines/${tempId}/stages`)
      .set(as(managerToken))
      .send({ name: 'Review', probability: 55 });

    expect(added.status).toBe(201);
    expect(added.body.stage).toMatchObject({
      name: 'Review',
      position: 3,
      probability: 55,
    });

    const duplicate = await request(app.getHttpServer())
      .post(`/pipelines/${tempId}/stages`)
      .set(as(managerToken))
      .send({ name: ' review ', probability: 60 });

    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('stage_name_taken');

    const renamed = await request(app.getHttpServer())
      .patch(`/pipelines/${tempId}/stages/${added.body.stage.id}`)
      .set(as(managerToken))
      .send({ name: 'Review round', probability: 65 });

    expect(renamed.status).toBe(200);
    expect(renamed.body.stage).toMatchObject({
      name: 'Review round',
      probability: 65,
    });

    const missingStage = await request(app.getHttpServer())
      .put(`/pipelines/${tempId}/stages/order`)
      .set(as(managerToken))
      .send({ stage_ids: [added.body.stage.id, tempStages[0].id] });

    expect(missingStage.status).toBe(400);
    expect(missingStage.body.error.fields.stage_ids).toBeDefined();

    const repeatedStage = await request(app.getHttpServer())
      .put(`/pipelines/${tempId}/stages/order`)
      .set(as(managerToken))
      .send({
        stage_ids: [
          added.body.stage.id,
          tempStages[0].id,
          tempStages[0].id,
          tempStages[1].id,
        ],
      });

    expect(repeatedStage.status).toBe(400);
    expect(repeatedStage.body.error.fields.stage_ids).toBeDefined();

    const foreignStage = await request(app.getHttpServer())
      .put(`/pipelines/${tempId}/stages/order`)
      .set(as(managerToken))
      .send({
        stage_ids: [
          added.body.stage.id,
          tempStages[0].id,
          tempStages[1].id,
          defaultPipeline.stages[0].id,
        ],
      });

    expect(foreignStage.status).toBe(400);
    expect(foreignStage.body.error.fields.stage_ids).toBeDefined();

    const reordered = await request(app.getHttpServer())
      .put(`/pipelines/${tempId}/stages/order`)
      .set(as(managerToken))
      .send({
        stage_ids: [
          added.body.stage.id,
          tempStages[0].id,
          tempStages[1].id,
        ],
      });

    expect(reordered.status).toBe(200);
    expect(
      reordered.body.pipeline.stages.map((stage: Stage) => ({
        id: stage.id,
        position: stage.position,
      })),
    ).toEqual([
      { id: added.body.stage.id, position: 1 },
      { id: tempStages[0].id, position: 2 },
      { id: tempStages[1].id, position: 3 },
    ]);
  });

  it('enforces exactly one default pipeline and blocks deleting defaults', async () => {
    const unsetDefault = await request(app.getHttpServer())
      .patch(`/pipelines/${defaultPipeline.id}`)
      .set(as(managerToken))
      .send({ is_default: false });

    expect(unsetDefault.status).toBe(409);
    expect(unsetDefault.body.error.code).toBe('default_required');

    const promote = await request(app.getHttpServer())
      .patch(`/pipelines/${tempId}`)
      .set(as(managerToken))
      .send({ is_default: true });

    expect(promote.status).toBe(200);
    expect(promote.body.pipeline.is_default).toBe(true);

    const listed = await request(app.getHttpServer())
      .get('/pipelines?limit=100')
      .set(as(repToken));

    expect(
      (listed.body.items as Pipeline[]).filter((pipeline) => pipeline.is_default),
    ).toHaveLength(1);
    expect(
      (listed.body.items as Pipeline[]).find((pipeline) => pipeline.is_default)
        ?.id,
    ).toBe(tempId);

    const unsetPromoted = await request(app.getHttpServer())
      .patch(`/pipelines/${tempId}`)
      .set(as(managerToken))
      .send({ is_default: false });

    expect(unsetPromoted.status).toBe(409);
    expect(unsetPromoted.body.error.code).toBe('default_required');

    const deleteAsManager = await request(app.getHttpServer())
      .delete(`/pipelines/${tempId}`)
      .set(as(managerToken));

    expect(deleteAsManager.status).toBe(403);

    const deleteDefault = await request(app.getHttpServer())
      .delete(`/pipelines/${tempId}`)
      .set(as(adminToken));

    expect(deleteDefault.status).toBe(409);
    expect(deleteDefault.body.error.code).toBe('default_pipeline');

    const restoreDefault = await request(app.getHttpServer())
      .patch(`/pipelines/${defaultPipeline.id}`)
      .set(as(managerToken))
      .send({ is_default: true });

    expect(restoreDefault.status).toBe(200);

    const deleted = await request(app.getHttpServer())
      .delete(`/pipelines/${tempId}`)
      .set(as(adminToken));

    expect(deleted.status).toBe(200);
    expect(deleted.body).toEqual({ ok: true });

    const missing = await request(app.getHttpServer())
      .get(`/pipelines/${tempId}`)
      .set(as(repToken));

    expect(missing.status).toBe(404);
  });
});
