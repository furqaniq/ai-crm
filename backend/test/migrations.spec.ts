import { Pool } from 'pg';
import { runMigrations } from '../src/db/migrate';

describe('database migrations', () => {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });

  afterAll(async () => {
    await pool.end();
  });

  it('creates the users table and can run twice', async () => {
    await runMigrations(pool);
    await runMigrations(pool);

    const result = await pool.query<{ table: string | null }>(
      "SELECT to_regclass('public.users') AS table",
    );

    expect(result.rows[0].table).toBe('users');
  });
});
