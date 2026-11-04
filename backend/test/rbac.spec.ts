import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Pool } from 'pg';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { runMigrations } from '../src/db/migrate';
import { runSeed } from '../src/db/seed';

describe('rbac, users, and settings', () => {
  let app: INestApplication;
  let adminToken: string;
  let managerToken: string;
  let repToken: string;
  let adminId: string;
  let createdUserId: string;
  const createdEmail = `new-person-${Date.now()}@example.com`;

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
    managerToken = (await login('manager@demo.com')).accessToken;
    repToken = (await login('rep@demo.com')).accessToken;
  });

  afterAll(async () => {
    await app.close();
  });

  function login(email: string, password = 'Demo@1234') {
    return request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password })
      .then((response) => response.body);
  }

  it('lets an admin create a user and list the team without password hashes', async () => {
    const created = await request(app.getHttpServer())
      .post('/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        email: createdEmail,
        name: 'New Person',
        role: 'rep',
        password: 'Secret@123',
      });

    expect(created.status).toBe(201);
    expect(created.body.user).toMatchObject({
      email: createdEmail,
      name: 'New Person',
      role: 'rep',
      is_active: true,
    });
    expect(created.body.user.password_hash).toBeUndefined();

    const list = await request(app.getHttpServer())
      .get('/users?limit=100')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(list.status).toBe(200);
    expect(list.body).toMatchObject({ limit: 100, offset: 0 });
    expect(list.body.total).toBeGreaterThanOrEqual(4);

    const users = [...list.body.items] as { email: string }[];
    let offset = list.body.items.length;

    while (offset < list.body.total) {
      const page = await request(app.getHttpServer())
        .get(`/users?limit=100&offset=${offset}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(page.status).toBe(200);
      users.push(...page.body.items);
      offset += page.body.items.length;
    }

    expect(users.some((user) => user.email === createdEmail)).toBe(true);
    expect(JSON.stringify(users)).not.toContain('password_hash');

    createdUserId = created.body.user.id;
  });

  it('lets an admin assign a role and deactivate a user', async () => {
    const promoted = await request(app.getHttpServer())
      .patch(`/users/${createdUserId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ role: 'manager' });

    expect(promoted.status).toBe(200);
    expect(promoted.body.user.role).toBe('manager');

    const deactivated = await request(app.getHttpServer())
      .post(`/users/${createdUserId}/deactivate`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(deactivated.status).toBe(200);
    expect(deactivated.body.user.is_active).toBe(false);

    const blocked = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: createdEmail, password: 'Secret@123' });

    expect(blocked.status).toBe(401);
    expect(blocked.body.error.code).toBe('invalid_credentials');
  });

  it('refuses self-deactivation and removing the last admin', async () => {
    const self = await request(app.getHttpServer())
      .post(`/users/${adminId}/deactivate`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(self.status).toBe(422);
    expect(self.body.error.code).toBe('cannot_deactivate_self');

    const demote = await request(app.getHttpServer())
      .patch(`/users/${adminId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ role: 'rep' });

    expect(demote.status).toBe(422);
    expect(demote.body.error.code).toBe('last_admin');
  });

  it('refuses user and settings administration for non-admins', async () => {
    const managerList = await request(app.getHttpServer())
      .get('/users?limit=100')
      .set('Authorization', `Bearer ${managerToken}`);

    expect(managerList.status).toBe(403);
    expect(managerList.body.error.code).toBe('forbidden');

    const managerCreate = await request(app.getHttpServer())
      .post('/users')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        email: `manager-made-${Date.now()}@example.com`,
        name: 'Nope',
        role: 'rep',
        password: 'Secret@123',
      });

    expect(managerCreate.status).toBe(403);

    const repList = await request(app.getHttpServer())
      .get('/users?limit=100')
      .set('Authorization', `Bearer ${repToken}`);

    expect(repList.status).toBe(403);

    const managerSettings = await request(app.getHttpServer())
      .put('/settings')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ org_name: 'Manager Org' });

    expect(managerSettings.status).toBe(403);
  });

  it('lets every role read settings and only admins write them', async () => {
    const defaults = await request(app.getHttpServer())
      .get('/settings')
      .set('Authorization', `Bearer ${repToken}`);

    expect(defaults.status).toBe(200);
    expect(defaults.body.settings).toMatchObject({
      org_name: 'Relay',
      timezone: 'UTC',
      currency: 'USD',
      working_hours: {
        days: [1, 2, 3, 4, 5],
        start: '09:00',
        end: '17:00',
      },
    });

    const updated = await request(app.getHttpServer())
      .put('/settings')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ org_name: 'Acme CRM', currency: 'EUR' });

    expect(updated.status).toBe(200);
    expect(updated.body.settings).toMatchObject({
      org_name: 'Acme CRM',
      currency: 'EUR',
      timezone: 'UTC',
    });

    const reread = await request(app.getHttpServer())
      .get('/settings')
      .set('Authorization', `Bearer ${repToken}`);

    expect(reread.body.settings.org_name).toBe('Acme CRM');

    await request(app.getHttpServer())
      .put('/settings')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ org_name: 'Relay', currency: 'USD' });
  });

  it('updates the current profile and requires the current password to change it', async () => {
    const me = await request(app.getHttpServer())
      .get('/users/me')
      .set('Authorization', `Bearer ${repToken}`);

    expect(me.status).toBe(200);
    expect(me.body.user).toMatchObject({
      email: 'rep@demo.com',
      role: 'rep',
    });

    const renamed = await request(app.getHttpServer())
      .patch('/users/me')
      .set('Authorization', `Bearer ${repToken}`)
      .send({ name: 'Renamed Rep' });

    expect(renamed.status).toBe(200);
    expect(renamed.body.user.name).toBe('Renamed Rep');

    const wrong = await request(app.getHttpServer())
      .patch('/users/me')
      .set('Authorization', `Bearer ${repToken}`)
      .send({ currentPassword: 'wrong', newPassword: 'NewSecret@123' });

    expect(wrong.status).toBe(400);
    expect(wrong.body.error.code).toBe('validation_error');

    const changed = await request(app.getHttpServer())
      .patch('/users/me')
      .set('Authorization', `Bearer ${repToken}`)
      .send({
        currentPassword: 'Demo@1234',
        newPassword: 'NewSecret@123',
      });

    expect(changed.status).toBe(200);

    const relogin = await login('rep@demo.com', 'NewSecret@123');
    expect(relogin.accessToken).toEqual(expect.any(String));

    const freshRepToken = relogin.accessToken;
    const restored = await request(app.getHttpServer())
      .patch('/users/me')
      .set('Authorization', `Bearer ${freshRepToken}`)
      .send({
        name: 'Demo Sales Rep',
        currentPassword: 'NewSecret@123',
        newPassword: 'Demo@1234',
      });

    expect(restored.status).toBe(200);
    expect(restored.body.user.name).toBe('Demo Sales Rep');
  });
});
