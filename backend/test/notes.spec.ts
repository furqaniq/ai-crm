import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Pool } from 'pg';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { runMigrations } from '../src/db/migrate';
import { runSeed } from '../src/db/seed';

describe('notes', () => {
  let app: INestApplication;
  let pool: Pool;
  let repToken: string;
  let managerToken: string;
  let repId: string;
  let leadId: string;
  let managerLeadId: string;

  const token = `n${Date.now()}`;

  beforeAll(async () => {
    pool = new Pool({ connectionString: process.env.DATABASE_URL });
    await runMigrations(pool);
    await runSeed(pool);

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.init();

    const rep = await login('rep@demo.com');
    repToken = rep.accessToken;
    repId = rep.user.id;
    const manager = await login('manager@demo.com');
    managerToken = manager.accessToken;

    const lead = await request(app.getHttpServer())
      .post('/leads')
      .set(as(repToken))
      .send({
        first_name: 'Note',
        last_name: `Owner${token}`,
        company: `Note Co ${token}`,
      });
    expect(lead.status).toBe(201);
    leadId = lead.body.lead.id;

    const managerLead = await request(app.getHttpServer())
      .post('/leads')
      .set(as(managerToken))
      .send({
        first_name: 'Note',
        last_name: `Manager${token}`,
        company: `Manager Note Co ${token}`,
      });
    expect(managerLead.status).toBe(201);
    managerLeadId = managerLead.body.lead.id;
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

  it('attaches a note to a visible record and lists it newest first', async () => {
    const created = await request(app.getHttpServer())
      .post('/notes')
      .set(as(repToken))
      .send({
        body: `Draft saved ${token}\nThanks for the call.`,
        related_type: 'lead',
        related_id: leadId,
      });

    expect(created.status).toBe(201);
    expect(created.body.note).toMatchObject({
      body: `Draft saved ${token}\nThanks for the call.`,
      related_type: 'lead',
      related_id: leadId,
      author_id: repId,
      author: { id: repId, name: 'Demo Sales Rep' },
    });
    expect(typeof created.body.note.id).toBe('string');

    const second = await request(app.getHttpServer())
      .post('/notes')
      .set(as(repToken))
      .send({
        body: `Second note ${token}`,
        related_type: 'lead',
        related_id: leadId,
      });
    expect(second.status).toBe(201);

    const listed = await request(app.getHttpServer())
      .get('/notes')
      .query({ related_type: 'lead', related_id: leadId })
      .set(as(repToken));

    expect(listed.status).toBe(200);
    expect(listed.body.total).toBe(2);
    expect(listed.body.limit).toBe(25);
    expect(listed.body.items.map((note: { body: string }) => note.body)).toEqual([
      `Second note ${token}`,
      `Draft saved ${token}\nThanks for the call.`,
    ]);
  });

  it('validates note content and hides records a rep cannot view', async () => {
    const blank = await request(app.getHttpServer())
      .post('/notes')
      .set(as(repToken))
      .send({ body: '   ', related_type: 'lead', related_id: leadId });

    expect(blank.status).toBe(400);
    expect(blank.body.error.code).toBe('validation_error');
    expect(blank.body.error.fields.body).toBeDefined();

    const invalidType = await request(app.getHttpServer())
      .post('/notes')
      .set(as(repToken))
      .send({ body: 'Hello', related_type: 'user', related_id: leadId });

    expect(invalidType.status).toBe(400);
    expect(invalidType.body.error.fields.related_type).toBeDefined();

    const hidden = await request(app.getHttpServer())
      .post('/notes')
      .set(as(repToken))
      .send({
        body: 'Trying another rep record',
        related_type: 'lead',
        related_id: managerLeadId,
      });

    expect(hidden.status).toBe(404);

    const rows = await pool.query<{ count: number }>(
      'SELECT count(*)::int AS count FROM notes WHERE related_id = $1',
      [managerLeadId],
    );
    expect(rows.rows[0].count).toBe(0);
  });
});
