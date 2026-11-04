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

const DEFAULT_PIPELINE = {
  name: 'Sales pipeline',
  stages: [
    ['New', 10],
    ['Qualified', 30],
    ['Proposal', 55],
    ['Negotiation', 80],
    ['Closing', 95],
  ] as [string, number][],
};

const DEMO_OPPORTUNITIES = [
  {
    title: 'Harborline Goods renewal',
    value: 58000,
    stage: 'Negotiation',
    owner: 'rep@demo.com',
    closeInDays: 21,
  },
  {
    title: 'Northwind Studio expansion',
    value: 24000,
    stage: 'Proposal',
    owner: 'manager@demo.com',
    closeInDays: 35,
  },
  {
    title: 'Cedar & Co onboarding',
    value: 9000,
    stage: 'Qualified',
    owner: 'rep@demo.com',
    closeInDays: 14,
  },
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

  const pipelines = await pool.query<{ id: string }>(
    `INSERT INTO pipelines (name, is_default)
     SELECT $1, true
     WHERE NOT EXISTS (SELECT 1 FROM pipelines)
     ON CONFLICT DO NOTHING
     RETURNING id`,
    [DEFAULT_PIPELINE.name],
  );

  if (pipelines.rows[0]) {
    for (const [index, [name, probability]] of DEFAULT_PIPELINE.stages.entries()) {
      await pool.query(
        `INSERT INTO stages (pipeline_id, name, position, probability)
         VALUES ($1, $2, $3, $4)`,
        [pipelines.rows[0].id, name, index + 1, probability],
      );
    }
  }

  const currency = await pool.query<{ currency: string }>(
    `SELECT value #>> '{}' AS currency FROM settings WHERE key = 'currency'`,
  );
  const orgCurrency = currency.rows[0]?.currency ?? 'USD';

  for (const opportunity of DEMO_OPPORTUNITIES) {
    const stage = await pool.query<{
      id: string;
      pipeline_id: string;
      probability: number;
    }>(
      `SELECT s.id, s.pipeline_id, s.probability
       FROM stages s
       JOIN pipelines p ON p.id = s.pipeline_id
       WHERE p.is_default = true AND s.name = $1`,
      [opportunity.stage],
    );
    const owner = await pool.query<{ id: string }>(
      'SELECT id FROM users WHERE email = $1',
      [opportunity.owner],
    );

    if (!stage.rows[0] || !owner.rows[0]) {
      continue;
    }

    const closeDate = new Date();
    closeDate.setUTCDate(closeDate.getUTCDate() + opportunity.closeInDays);

    await pool.query(
      `INSERT INTO opportunities (
         pipeline_id, stage_id, title, value, currency, probability,
         expected_close_date, owner_id
       )
       SELECT $1, $2, $3, $4, $5, $6, $7, $8
       WHERE NOT EXISTS (
         SELECT 1 FROM opportunities WHERE title = $3
       )`,
      [
        stage.rows[0].pipeline_id,
        stage.rows[0].id,
        opportunity.title,
        opportunity.value,
        orgCurrency,
        stage.rows[0].probability,
        closeDate.toISOString().slice(0, 10),
        owner.rows[0].id,
      ],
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
