import * as dotenv from 'dotenv';
import { Client } from 'pg';

dotenv.config();

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL ?? '';
  const target = new URL(databaseUrl);
  const name = decodeURIComponent(target.pathname.replace(/^\//, ''));

  if (process.env.E2E_TEST !== '1' || !name.endsWith('_e2e')) {
    throw new Error('Refusing to prepare a non-E2E database');
  }

  const maintenance = new URL(databaseUrl);
  maintenance.pathname = '/postgres';

  const client = new Client({ connectionString: maintenance.toString() });

  try {
    await client.connect();
    const existing = await client.query(
      'SELECT 1 FROM pg_database WHERE datname = $1',
      [name],
    );

    if (!existing.rowCount) {
      const quoted = `"${name.replace(/"/g, '""')}"`;
      await client.query(`CREATE DATABASE ${quoted}`);
    }
  } finally {
    await client.end();
  }
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
