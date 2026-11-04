import { verify } from '@node-rs/argon2';
import { Pool } from 'pg';
import { runMigrations } from '../src/db/migrate';
import { runSeed } from '../src/db/seed';

describe('demo seed', () => {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });

  beforeAll(async () => {
    await runMigrations(pool);
  });

  afterAll(async () => {
    await pool.end();
  });

  it('creates the three demo accounts with the documented password', async () => {
    await runSeed(pool);
    await runSeed(pool);

    const accounts = await pool.query<{
      email: string;
      role: string;
      password_hash: string;
    }>(
      "SELECT email, role, password_hash FROM users WHERE email LIKE '%@demo.com' ORDER BY email",
    );

    expect(
      accounts.rows.map(({ email, role }) => ({ email, role })),
    ).toEqual([
      { email: 'admin@demo.com', role: 'admin' },
      { email: 'manager@demo.com', role: 'manager' },
      { email: 'rep@demo.com', role: 'rep' },
    ]);

    const valid = await Promise.all(
      accounts.rows.map(({ password_hash }) =>
        verify(password_hash, 'Demo@1234'),
      ),
    );
    expect(valid).toEqual([true, true, true]);
  });
});
