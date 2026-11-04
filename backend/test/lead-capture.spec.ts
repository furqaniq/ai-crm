import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Pool } from 'pg';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { runMigrations } from '../src/db/migrate';
import { runSeed } from '../src/db/seed';

describe('lead capture and duplicates', () => {
  let app: INestApplication;
  let adminToken: string;
  let repToken: string;
  const createdIds: string[] = [];
  const token = `c${Date.now()}`;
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

  function as(tokenValue: string) {
    return { Authorization: `Bearer ${tokenValue}` };
  }

  async function searchLeads(term: string) {
    const response = await request(app.getHttpServer())
      .get(`/leads?search=${encodeURIComponent(term)}&limit=100`)
      .set(as(adminToken));

    expect(response.status).toBe(200);
    return response.body as { items: LeadItem[]; total: number };
  }

  interface LeadItem {
    id: string;
    source: string;
    status: string;
    owner_id: string | null;
    email: string | null;
    phone: string | null;
    notes: string | null;
    last_name: string;
  }

  it('accepts a public web lead with source web and no owner', async () => {
    const response = await request(app.getHttpServer())
      .post('/public/leads')
      .set('Origin', 'http://localhost:3002')
      .set('X-Forwarded-For', '203.0.113.10')
      .send({
        first_name: 'Web',
        last_name: `Capture${token}`,
        company: 'Inbound Co',
        email: `web.${token}@example.com`,
        phone: `+1 555 04${suffix}`,
        notes: 'From the website form.',
      });

    expect(response.status).toBe(201);
    expect(response.body).toEqual({ ok: true });

    const list = await searchLeads(`Capture${token}`);
    expect(list.total).toBe(1);
    expect(list.items[0]).toMatchObject({
      source: 'web',
      status: 'new',
      owner_id: null,
      email: `web.${token}@example.com`,
      notes: 'From the website form.',
    });
    createdIds.push(list.items[0].id);
  });

  it('rejects a public lead from an unapproved origin', async () => {
    const response = await request(app.getHttpServer())
      .post('/public/leads')
      .set('Origin', 'http://evil.example')
      .set('X-Forwarded-For', '203.0.113.11')
      .send({
        first_name: 'Bad',
        last_name: `Origin${token}`,
        email: `origin.${token}@example.com`,
      });

    expect(response.status).toBe(403);

    const list = await searchLeads(`Origin${token}`);
    expect(list.total).toBe(0);
  });

  it('silently drops honeypot submissions', async () => {
    const response = await request(app.getHttpServer())
      .post('/public/leads')
      .set('Origin', 'http://localhost:3002')
      .set('X-Forwarded-For', '203.0.113.12')
      .send({
        first_name: 'Spam',
        last_name: `Bot${token}`,
        email: `bot.${token}@example.com`,
        website: 'http://spam.example',
      });

    expect(response.status).toBe(201);
    expect(response.body).toEqual({ ok: true });

    const list = await searchLeads(`Bot${token}`);
    expect(list.total).toBe(0);
  });

  it('rate limits public submissions per IP', async () => {
    const attempt = (index: number) =>
      request(app.getHttpServer())
        .post('/public/leads')
        .set('Origin', 'http://localhost:3002')
        .set('X-Forwarded-For', '198.51.100.7')
        .send({
          first_name: 'Rate',
          last_name: `Limit${token}`,
          email: `rate-${index}.${token}@example.com`,
          website: 'http://spam.example',
        });

    for (let index = 0; index < 10; index += 1) {
      const response = await attempt(index);
      expect(response.status).toBe(201);
    }

    const blocked = await attempt(99);
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('rate_limited');
  });

  it('requires authentication for REST capture', async () => {
    const response = await request(app.getHttpServer())
      .post('/leads/capture')
      .send({
        first_name: 'No',
        last_name: `Token${token}`,
        email: `no-token.${token}@example.com`,
      });

    expect(response.status).toBe(401);
  });

  it('captures authenticated API leads as unassigned with source api', async () => {
    const response = await request(app.getHttpServer())
      .post('/leads/capture')
      .set(as(repToken))
      .send({
        first_name: 'Api',
        last_name: `Integration${token}`,
        company: 'Partner Tool',
        email: `api.${token}@example.com`,
        phone: `+1 555 03${suffix}`,
        tags: ['API'],
      });

    expect(response.status).toBe(201);
    expect(response.body.lead).toMatchObject({
      source: 'api',
      status: 'new',
      owner_id: null,
      tags: ['api'],
    });
    createdIds.push(response.body.lead.id);

    const list = await searchLeads(`Integration${token}`);
    expect(list.total).toBe(1);
    expect(list.items[0].source).toBe('api');
    expect(list.items[0].owner_id).toBeNull();
  });

  it('flags duplicate emails and allows an explicit override', async () => {
    const original = await request(app.getHttpServer())
      .post('/leads')
      .set(as(repToken))
      .send({
        first_name: 'Dup',
        last_name: `Original${token}`,
        email: `dup-email.${token}@example.com`,
      });

    expect(original.status).toBe(201);
    createdIds.push(original.body.lead.id);

    const warning = await request(app.getHttpServer())
      .post('/leads')
      .set(as(repToken))
      .send({
        first_name: 'Other',
        last_name: `Copy${token}`,
        email: `  DUP-EMAIL.${token}@EXAMPLE.COM `,
      });

    expect(warning.status).toBe(200);
    expect(warning.body.duplicate).toBe(true);
    expect(warning.body.candidates[0]).toMatchObject({
      id: original.body.lead.id,
      first_name: 'Dup',
      last_name: `Original${token}`,
    });
    expect(warning.body.candidates[0].email).toBeUndefined();

    const list = await searchLeads(`Copy${token}`);
    expect(list.total).toBe(0);

    const forced = await request(app.getHttpServer())
      .post('/leads')
      .set(as(repToken))
      .send({
        first_name: 'Other',
        last_name: `Copy${token}`,
        email: `dup-email.${token}@example.com`,
        duplicate_confirmed: true,
      });

    expect(forced.status).toBe(201);
    createdIds.push(forced.body.lead.id);
  });

  it('flags duplicate phone numbers by digits only', async () => {
    const original = await request(app.getHttpServer())
      .post('/leads')
      .set(as(repToken))
      .send({
        first_name: 'Phone',
        last_name: `Original${token}`,
        phone: `+1 (555) 01${suffix}`,
        email: `phone-a.${token}@example.com`,
      });

    expect(original.status).toBe(201);
    createdIds.push(original.body.lead.id);

    const warning = await request(app.getHttpServer())
      .post('/leads')
      .set(as(repToken))
      .send({
        first_name: 'Phone',
        last_name: `Copy${token}`,
        phone: `155501${suffix}`,
        email: `phone-b.${token}@example.com`,
      });

    expect(warning.status).toBe(200);
    expect(warning.body.duplicate).toBe(true);
    expect(
      warning.body.candidates.some(
        (candidate: { id: string }) => candidate.id === original.body.lead.id,
      ),
    ).toBe(true);
  });

  it('applies duplicate detection to REST capture too', async () => {
    const warning = await request(app.getHttpServer())
      .post('/leads/capture')
      .set(as(repToken))
      .send({
        first_name: 'Api',
        last_name: `Dupe${token}`,
        email: `api.${token}@example.com`,
      });

    expect(warning.status).toBe(200);
    expect(warning.body.duplicate).toBe(true);
  });

  it('ignores archived leads when detecting duplicates', async () => {
    const archived = await request(app.getHttpServer())
      .post('/leads')
      .set(as(repToken))
      .send({
        first_name: 'Old',
        last_name: `Archived${token}`,
        email: `archived.${token}@example.com`,
      });

    expect(archived.status).toBe(201);
    createdIds.push(archived.body.lead.id);

    const archive = await request(app.getHttpServer())
      .post(`/leads/${archived.body.lead.id}/archive`)
      .set(as(repToken));

    expect(archive.status).toBe(200);

    const fresh = await request(app.getHttpServer())
      .post('/leads')
      .set(as(repToken))
      .send({
        first_name: 'New',
        last_name: `Fresh${token}`,
        email: `archived.${token}@example.com`,
      });

    expect(fresh.status).toBe(201);
    createdIds.push(fresh.body.lead.id);
  });
});
