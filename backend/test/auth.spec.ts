import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Pool } from 'pg';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { runMigrations } from '../src/db/migrate';
import { runSeed } from '../src/db/seed';

describe('auth', () => {
  let app: INestApplication;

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
  });

  afterAll(async () => {
    await app.close();
  });

  it('logs in a seeded demo account and returns a user', async () => {
    const response = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'admin@demo.com', password: 'Demo@1234' });

    expect(response.status).toBe(200);
    expect(response.body.user).toMatchObject({
      email: 'admin@demo.com',
      role: 'admin',
    });
    expect(typeof response.body.accessToken).toBe('string');
    expect(response.headers['set-cookie']?.[0]).toContain('refresh_token=');
  });

  it('rejects bad credentials with a generic error', async () => {
    const response = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'manager@demo.com', password: 'wrong-password' });

    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      error: { code: 'invalid_credentials', message: 'Invalid credentials' },
    });
  });

  it('returns the current user for a valid access token', async () => {
    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'rep@demo.com', password: 'Demo@1234' });

    const response = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${login.body.accessToken}`);

    expect(response.status).toBe(200);
    expect(response.body.user).toMatchObject({
      email: 'rep@demo.com',
      role: 'rep',
    });
  });

  it('rejects protected routes without a token', async () => {
    const response = await request(app.getHttpServer()).get('/auth/me');

    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      error: {
        code: 'unauthenticated',
        message: 'Authentication required',
      },
    });
  });

  it('rotates the refresh token and issues a new access token', async () => {
    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'admin@demo.com', password: 'Demo@1234' });
    const previousCookie = refreshCookie(login);

    const response = await request(app.getHttpServer())
      .post('/auth/refresh')
      .set('Cookie', previousCookie);

    expect(response.status).toBe(200);
    expect(typeof response.body.accessToken).toBe('string');
    expect(refreshCookie(response)).not.toBe(previousCookie);
  });

  it('clears the refresh cookie on logout', async () => {
    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'rep@demo.com', password: 'Demo@1234' });
    const cookie = refreshCookie(login);

    const response = await request(app.getHttpServer())
      .post('/auth/logout')
      .set('Cookie', cookie);

    expect(response.status).toBe(200);
    expect(refreshCookie(response)).toBe('refresh_token=');
  });

  it('rate limits repeated failed logins', async () => {
    const attempt = () =>
      request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: 'ratelimit@demo.com', password: 'nope' });

    for (let i = 0; i < 5; i += 1) {
      const response = await attempt();
      expect(response.status).toBe(401);
    }

    const blocked = await attempt();
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('rate_limited');
  });
});

function refreshCookie(response: request.Response): string {
  const header = response.headers['set-cookie'] as unknown as
    | string[]
    | string
    | undefined;
  const cookies = Array.isArray(header) ? header : header ? [header] : [];
  const raw = cookies.find((cookie) => cookie.startsWith('refresh_token='));

  if (!raw) {
    throw new Error('missing refresh_token cookie');
  }

  return raw.split(';')[0];
}
