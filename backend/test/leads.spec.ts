import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Pool } from 'pg';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { runMigrations } from '../src/db/migrate';
import { runSeed } from '../src/db/seed';

describe('leads', () => {
  let app: INestApplication;
  let adminToken: string;
  let managerToken: string;
  let repToken: string;
  let repId: string;
  let managerId: string;
  let repLeadId: string;
  let managerLeadId: string;
  let unassignedLeadId: string;

  const token = `t${Date.now()}`;
  const search = `lead${token}`;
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

    const admin = await login('admin@demo.com');
    adminToken = admin.accessToken;
    const manager = await login('manager@demo.com');
    managerToken = manager.accessToken;
    managerId = manager.user.id;
    const rep = await login('rep@demo.com');
    repToken = rep.accessToken;
    repId = rep.user.id;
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

  function as(token: string) {
    return { Authorization: `Bearer ${token}` };
  }

  it('creates a rep-owned lead with defaults and normalized tags', async () => {
    const response = await request(app.getHttpServer())
      .post('/leads')
      .set(as(repToken))
      .send({
        first_name: 'Ada',
        last_name: `Lovelace${search}`,
        company: 'Analytical Engines',
        email: `ada.${token}@example.com`,
        phone: `+1 555 09${suffix}`,
        source: 'manual',
        tags: ['VIP', ' enterprise '],
        notes: 'Met at a conference.',
      });

    expect(response.status).toBe(201);
    expect(response.body.lead).toMatchObject({
      first_name: 'Ada',
      company: 'Analytical Engines',
      source: 'manual',
      status: 'new',
      owner_id: repId,
      tags: ['vip', 'enterprise'],
      score: expect.any(Number),
      archived_at: null,
    });
    expect(response.body.lead.owner).toMatchObject({ id: repId, role: 'rep' });

    repLeadId = response.body.lead.id;
  });

  it('rejects invalid input and cross-owner assignment by reps', async () => {
    const missingName = await request(app.getHttpServer())
      .post('/leads')
      .set(as(repToken))
      .send({ first_name: 'Only' });

    expect(missingName.status).toBe(400);
    expect(missingName.body.error.code).toBe('validation_error');
    expect(missingName.body.error.fields.last_name).toBeDefined();

    const badSource = await request(app.getHttpServer())
      .post('/leads')
      .set(as(repToken))
      .send({
        first_name: 'Bad',
        last_name: 'Source',
        source: 'carrier-pigeon',
      });

    expect(badSource.status).toBe(400);
    expect(badSource.body.error.fields.source).toBeDefined();

    const badEmail = await request(app.getHttpServer())
      .post('/leads')
      .set(as(repToken))
      .send({ first_name: 'Bad', last_name: 'Email', email: 'nope' });

    expect(badEmail.status).toBe(400);
    expect(badEmail.body.error.fields.email).toBeDefined();

    const foreignOwner = await request(app.getHttpServer())
      .post('/leads')
      .set(as(repToken))
      .send({
        first_name: 'Not',
        last_name: 'Mine',
        owner_id: managerId,
      });

    expect(foreignOwner.status).toBe(403);
    expect(foreignOwner.body.error.code).toBe('forbidden');
  });

  it('scopes list visibility by role', async () => {
    const managerLead = await request(app.getHttpServer())
      .post('/leads')
      .set(as(managerToken))
      .send({
        first_name: 'Grace',
        last_name: `Hopper${search}`,
        company: `Navy${search}`,
        source: 'outbound',
      });

    expect(managerLead.status).toBe(201);
    expect(managerLead.body.lead.owner_id).toBe(managerId);
    managerLeadId = managerLead.body.lead.id;

    const unassigned = await request(app.getHttpServer())
      .post('/leads')
      .set(as(adminToken))
      .send({
        first_name: 'Unassigned',
        last_name: `Prospect${search}`,
        company: `Orphan${search}`,
        owner_id: null,
      });

    expect(unassigned.status).toBe(201);
    expect(unassigned.body.lead.owner_id).toBeNull();
    unassignedLeadId = unassigned.body.lead.id;

    const repList = await request(app.getHttpServer())
      .get(`/leads?search=${search}`)
      .set(as(repToken));

    expect(repList.status).toBe(200);
    expect(repList.body.items).toHaveLength(1);
    expect(repList.body.items[0].id).toBe(repLeadId);
    expect(repList.body.items.every((lead: { owner_id: string }) => lead.owner_id === repId)).toBe(
      true,
    );

    const managerList = await request(app.getHttpServer())
      .get(`/leads?search=${search}`)
      .set(as(managerToken));

    expect(managerList.status).toBe(200);
    expect(managerList.body.total).toBe(3);

    const adminList = await request(app.getHttpServer())
      .get(`/leads?search=${search}`)
      .set(as(adminToken));

    expect(adminList.status).toBe(200);
    expect(adminList.body.total).toBe(3);
  });

  it('returns a detail with owner and timeline, hiding other owners from reps', async () => {
    const own = await request(app.getHttpServer())
      .get(`/leads/${repLeadId}`)
      .set(as(repToken));

    expect(own.status).toBe(200);
    expect(own.body.lead.owner).toMatchObject({ id: repId, email: 'rep@demo.com' });
    expect(own.body.timeline[0]).toMatchObject({ type: 'created' });

    const foreign = await request(app.getHttpServer())
      .get(`/leads/${managerLeadId}`)
      .set(as(repToken));

    expect(foreign.status).toBe(404);
    expect(foreign.body.error.code).toBe('not_found');

    const managerView = await request(app.getHttpServer())
      .get(`/leads/${repLeadId}`)
      .set(as(managerToken));

    expect(managerView.status).toBe(200);
  });

  it('updates own leads and refuses cross-owner edits', async () => {
    const updated = await request(app.getHttpServer())
      .patch(`/leads/${repLeadId}`)
      .set(as(repToken))
      .send({ status: 'qualified', tags: ['Hot'], notes: 'Qualified by phone.' });

    expect(updated.status).toBe(200);
    expect(updated.body.lead).toMatchObject({
      status: 'qualified',
      tags: ['hot'],
      notes: 'Qualified by phone.',
    });

    const foreign = await request(app.getHttpServer())
      .patch(`/leads/${managerLeadId}`)
      .set(as(repToken))
      .send({ status: 'contacted' });

    expect(foreign.status).toBe(404);

    const reassign = await request(app.getHttpServer())
      .patch(`/leads/${repLeadId}`)
      .set(as(repToken))
      .send({ owner_id: managerId });

    expect(reassign.status).toBe(403);
  });

  it('exposes assignable owners and lets admins assign leads', async () => {
    const adminOwners = await request(app.getHttpServer())
      .get('/leads/owners')
      .set(as(adminToken));

    expect(adminOwners.status).toBe(200);
    expect(
      adminOwners.body.items.some(
        (owner: { email: string }) => owner.email === 'rep@demo.com',
      ),
    ).toBe(true);

    const repOwners = await request(app.getHttpServer())
      .get('/leads/owners')
      .set(as(repToken));

    expect(repOwners.status).toBe(200);
    expect(repOwners.body.items).toHaveLength(1);
    expect(repOwners.body.items[0].id).toBe(repId);

    const assigned = await request(app.getHttpServer())
      .patch(`/leads/${managerLeadId}`)
      .set(as(adminToken))
      .send({ owner_id: repId });

    expect(assigned.status).toBe(200);
    expect(assigned.body.lead.owner_id).toBe(repId);

    const repView = await request(app.getHttpServer())
      .get(`/leads/${managerLeadId}`)
      .set(as(repToken));

    expect(repView.status).toBe(200);
  });

  it('searches, filters, sorts, and paginates', async () => {
    const filtered = await request(app.getHttpServer())
      .get(
        `/leads?search=${search}&status=qualified&source=manual&owner=me&tags=hot&sort=created_at&order=desc&limit=25&offset=0`,
      )
      .set(as(repToken));

    expect(filtered.status).toBe(200);
    expect(filtered.body).toMatchObject({ limit: 25, offset: 0 });
    expect(filtered.body.total).toBe(1);
    expect(filtered.body.items[0].id).toBe(repLeadId);

    const sorted = await request(app.getHttpServer())
      .get(`/leads?search=${search}&sort=name&order=asc`)
      .set(as(adminToken));

    expect(sorted.status).toBe(200);
    expect(sorted.body.items.map((lead: { last_name: string }) => lead.last_name)).toEqual([
      `Hopper${search}`,
      `Lovelace${search}`,
      `Prospect${search}`,
    ]);

    const paged = await request(app.getHttpServer())
      .get(`/leads?search=${search}&sort=name&order=asc&limit=1&offset=1`)
      .set(as(adminToken));

    expect(paged.status).toBe(200);
    expect(paged.body.items).toHaveLength(1);
    expect(paged.body.items[0].last_name).toBe(`Lovelace${search}`);
    expect(paged.body.total).toBe(3);

    const invalid = await request(app.getHttpServer())
      .get('/leads?status=banana')
      .set(as(adminToken));

    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe('validation_error');
  });

  it('archives leads and excludes them from default lists', async () => {
    const archived = await request(app.getHttpServer())
      .post(`/leads/${repLeadId}/archive`)
      .set(as(repToken));

    expect(archived.status).toBe(200);
    expect(archived.body.lead.archived_at).toEqual(expect.any(String));

    const list = await request(app.getHttpServer())
      .get(`/leads?search=${search}`)
      .set(as(repToken));

    expect(list.body.items.map((lead: { id: string }) => lead.id)).not.toContain(
      repLeadId,
    );

    const detail = await request(app.getHttpServer())
      .get(`/leads/${repLeadId}`)
      .set(as(repToken));

    expect(detail.status).toBe(200);
  });

  it('hard deletes only as an admin and refuses reps', async () => {
    const repDelete = await request(app.getHttpServer())
      .delete(`/leads/${unassignedLeadId}`)
      .set(as(repToken));

    expect(repDelete.status).toBe(403);

    const deleted = await request(app.getHttpServer())
      .delete(`/leads/${managerLeadId}`)
      .set(as(adminToken));

    expect(deleted.status).toBe(200);
    expect(deleted.body).toEqual({ ok: true });

    const gone = await request(app.getHttpServer())
      .get(`/leads/${managerLeadId}`)
      .set(as(adminToken));

    expect(gone.status).toBe(404);

    await request(app.getHttpServer())
      .post(`/leads/${unassignedLeadId}/archive`)
      .set(as(adminToken));
  });

  it('requires authentication', async () => {
    const response = await request(app.getHttpServer()).get('/leads');

    expect(response.status).toBe(401);
  });
});
