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

  it('seeds one default pipeline with ordered stages', async () => {
    await runSeed(pool);

    const pipelines = await pool.query<{
      id: string;
      name: string;
      is_default: boolean;
    }>('SELECT id, name, is_default FROM pipelines');

    expect(pipelines.rows).toHaveLength(1);
    expect(pipelines.rows[0]).toMatchObject({
      name: 'Sales pipeline',
      is_default: true,
    });

    const stages = await pool.query<{ position: number }>(
      'SELECT position FROM stages WHERE pipeline_id = $1 ORDER BY position',
      [pipelines.rows[0].id],
    );

    expect(stages.rows.map((stage) => stage.position)).toEqual([
      1, 2, 3, 4, 5,
    ]);
  });

  it('seeds generic open opportunities idempotently', async () => {
    await runSeed(pool);
    await runSeed(pool);

    const opportunities = await pool.query<{
      title: string;
      value: string;
      status: string;
    }>(
      `SELECT title, value, status FROM opportunities
       WHERE title = ANY($1::text[])
       ORDER BY title`,
      [
        [
          'Cedar & Co onboarding',
          'Harborline Goods renewal',
          'Northwind Studio expansion',
        ],
      ],
    );

    expect(opportunities.rows).toHaveLength(3);
    expect(
      opportunities.rows.every((opportunity) => opportunity.status === 'open'),
    ).toBe(true);
    expect(
      opportunities.rows
        .map((opportunity) => Number(opportunity.value))
        .sort((a, b) => a - b),
    ).toEqual([9000, 24000, 58000]);
  });
});
