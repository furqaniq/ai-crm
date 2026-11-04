import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Pool } from 'pg';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { runMigrations } from '../src/db/migrate';
import { runSeed } from '../src/db/seed';
import { LLM_CLIENT, LlmClient } from '../src/llm/llm';

describe('lead enrichment', () => {
  let app: INestApplication;
  let adminToken: string;
  let managerToken: string;
  let repToken: string;
  let leadId: string;
  let managerLeadId: string;
  const createdIds: string[] = [];
  const token = `e${Date.now()}`;
  const suffix = String(Date.now()).slice(-4);
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const llm: LlmClient & { complete: jest.Mock } = {
    complete: jest.fn(),
  };

  beforeAll(async () => {
    await runMigrations(pool);
    await runSeed(pool);

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(LLM_CLIENT)
      .useValue(llm)
      .compile();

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
    await pool.end();
  });

  beforeEach(() => {
    llm.complete.mockReset();
    llm.complete.mockResolvedValue(
      JSON.stringify({
        suggestions: [
          {
            field: 'company_domain',
            value: 'northwind.example',
            confidence: 'high',
            reason: 'Matches the email domain',
          },
          {
            field: 'phone',
            value: '+1 555 010 7788',
            confidence: 'medium',
            reason: 'Normalized to international format',
          },
          {
            field: 'industry',
            value: 'Logistics',
            confidence: 'medium',
            reason: 'Company name suggests freight',
          },
          {
            field: 'company_size',
            value: '51-200',
            confidence: 'high',
            reason: 'Known regional carrier',
          },
          { field: 'first_name', value: 'Nope', confidence: 'high' },
        ],
      }),
    );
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

  async function createLead(asToken: string, lastName: string) {
    const response = await request(app.getHttpServer())
      .post('/leads')
      .set(as(asToken))
      .send({
        first_name: 'Jane',
        last_name: `${lastName}${token}`,
        company: 'Northwind Traders',
        email: `enrich.${lastName}.${token}@northwind.example`,
        phone: `555.010.${lastName === 'Rep' ? '1' : '2'}${suffix}`,
        source: 'manual',
      });

    expect(response.status).toBe(201);
    createdIds.push(response.body.lead.id);
    return response.body.lead.id as string;
  }

  it('suggests changes, logs the request, and never mutates the lead', async () => {
    leadId = await createLead(repToken, 'Rep');

    const response = await request(app.getHttpServer())
      .post(`/leads/${leadId}/enrich`)
      .set(as(repToken));

    expect(response.status).toBe(200);
    expect(response.body.suggestions).toHaveLength(4);
    expect(response.body.suggestions).toEqual([
      expect.objectContaining({
        field: 'company_domain',
        label: 'Company domain',
        current: null,
        value: 'northwind.example',
        confidence: 'high',
      }),
      expect.objectContaining({
        field: 'phone',
        current: expect.stringContaining('555.010.'),
        value: '+1 555 010 7788',
      }),
      expect.objectContaining({ field: 'industry', current: null }),
      expect.objectContaining({ field: 'company_size', current: null }),
    ]);
    expect(response.body.interactionId).toEqual(expect.any(String));
    expect(llm.complete).toHaveBeenCalledTimes(1);

    const detail = await request(app.getHttpServer())
      .get(`/leads/${leadId}`)
      .set(as(repToken));

    expect(detail.body.lead).toMatchObject({
      company_domain: null,
      industry: null,
      company_size: null,
      phone: expect.stringContaining('555.010.'),
    });

    const interactions = await pool.query(
      `SELECT kind, action_taken, related_type, related_id, prompt
       FROM ai_interactions WHERE related_id = $1`,
      [leadId],
    );

    expect(interactions.rowCount).toBe(1);
    expect(interactions.rows[0]).toMatchObject({
      kind: 'enrichment_request',
      action_taken: 'suggested',
      related_type: 'lead',
    });
    expect(interactions.rows[0].prompt).toContain('Northwind Traders');
  });

  it('applies an accepted suggestion through the guarded update path', async () => {
    const accepted = await request(app.getHttpServer())
      .post(`/leads/${leadId}/enrich/accept`)
      .set(as(repToken))
      .send({ field: 'company_domain', value: 'northwind.example' });

    expect(accepted.status).toBe(200);
    expect(accepted.body.lead.company_domain).toBe('northwind.example');
    expect(accepted.body.timeline).toEqual(expect.any(Array));

    const detail = await request(app.getHttpServer())
      .get(`/leads/${leadId}`)
      .set(as(repToken));

    expect(detail.body.lead.company_domain).toBe('northwind.example');

    const interactions = await pool.query(
      `SELECT kind, action_taken, response
       FROM ai_interactions WHERE related_id = $1
       ORDER BY created_at ASC`,
      [leadId],
    );

    expect(interactions.rowCount).toBe(2);
    expect(interactions.rows[1]).toMatchObject({
      kind: 'enrichment_accept',
      action_taken: 'accepted',
    });
    expect(interactions.rows[1].response).toMatchObject({
      field: 'company_domain',
      value: 'northwind.example',
    });
  });

  it('rejects invalid fields and hides other owners leads from reps', async () => {
    managerLeadId = await createLead(managerToken, 'Manager');

    const forbidden = await request(app.getHttpServer())
      .post(`/leads/${managerLeadId}/enrich`)
      .set(as(repToken));

    expect(forbidden.status).toBe(404);
    expect(llm.complete).not.toHaveBeenCalled();

    const invalid = await request(app.getHttpServer())
      .post(`/leads/${leadId}/enrich/accept`)
      .set(as(repToken))
      .send({ field: 'email', value: 'evil@example.com' });

    expect(invalid.status).toBe(400);
    expect(invalid.body.error.fields.field).toBeDefined();

    const blank = await request(app.getHttpServer())
      .post(`/leads/${leadId}/enrich/accept`)
      .set(as(repToken))
      .send({ field: 'industry', value: '   ' });

    expect(blank.status).toBe(400);
  });

  it('reports model failures as unavailable and logs the failed request', async () => {
    llm.complete.mockRejectedValueOnce(new Error('connection refused'));

    const response = await request(app.getHttpServer())
      .post(`/leads/${leadId}/enrich`)
      .set(as(repToken));

    expect(response.status).toBe(502);
    expect(response.body.error.code).toBe('llm_unavailable');
    expect(response.body.error.message).not.toContain('connection refused');

    const failed = await pool.query(
      `SELECT action_taken FROM ai_interactions
       WHERE related_id = $1 AND action_taken = 'failed'`,
      [leadId],
    );

    expect(failed.rowCount).toBe(1);
  });
});
