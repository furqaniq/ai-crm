import * as dotenv from 'dotenv';
import { Pool } from 'pg';
import { runMigrations } from './migrate';
import { runSeed } from './seed';

dotenv.config();

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL ?? '';
  const name = decodeURIComponent(new URL(databaseUrl).pathname.replace(/^\//, ''));

  if (process.env.E2E_TEST !== '1' || !name.endsWith('_e2e')) {
    throw new Error('Refusing to reset a non-E2E database');
  }

  const pool = new Pool({ connectionString: databaseUrl });

  try {
    await runMigrations(pool);
    const tables = await pool.query<{ table_name: string }>(
      `SELECT table_name
       FROM information_schema.tables
       WHERE table_schema = 'public'
         AND table_type = 'BASE TABLE'
         AND table_name <> '_migrations'
       ORDER BY table_name`,
    );

    if (tables.rowCount) {
      const names = tables.rows
        .map((row) => `"${row.table_name.replace(/"/g, '""')}"`)
        .join(', ');
      await pool.query(`TRUNCATE TABLE ${names} RESTART IDENTITY CASCADE`);
    }

    await runSeed(pool);
  } finally {
    await pool.end();
  }
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
