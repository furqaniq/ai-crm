import { Algorithm, hash } from '@node-rs/argon2';
import * as dotenv from 'dotenv';
import { Pool } from 'pg';

dotenv.config();

const DEMO_PASSWORD = 'Demo@1234';

const DEMO_USERS = [
  { email: 'admin@demo.com', name: 'Demo Admin', role: 'admin' },
  { email: 'manager@demo.com', name: 'Demo Manager', role: 'manager' },
  { email: 'rep@demo.com', name: 'Demo Sales Rep', role: 'rep' },
] as const;

const DEFAULT_SETTINGS: [string, unknown][] = [
  ['org_name', 'Relay'],
  ['timezone', 'UTC'],
  ['currency', 'USD'],
  [
    'working_hours',
    { days: [1, 2, 3, 4, 5], start: '09:00', end: '17:00' },
  ],
];

export async function runSeed(pool: Pool): Promise<void> {
  const passwordHash = await hash(DEMO_PASSWORD, {
    algorithm: Algorithm.Argon2id,
  });

  for (const user of DEMO_USERS) {
    await pool.query(
      `INSERT INTO users (email, password_hash, name, role)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (email) DO NOTHING`,
      [user.email, passwordHash, user.name, user.role],
    );
  }

  for (const [key, value] of DEFAULT_SETTINGS) {
    await pool.query(
      `INSERT INTO settings (key, value)
       VALUES ($1, $2::jsonb)
       ON CONFLICT (key) DO NOTHING`,
      [key, JSON.stringify(value)],
    );
  }
}

if (require.main === module) {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });

  runSeed(pool)
    .then(() => pool.end())
    .catch(async (error: unknown) => {
      console.error(error);
      await pool.end();
      process.exit(1);
    });
}
