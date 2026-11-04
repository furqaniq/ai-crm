import 'reflect-metadata';
import * as dotenv from 'dotenv';

dotenv.config();

import { NestFactory } from '@nestjs/core';
import { Pool } from 'pg';
import { AppModule } from './app.module';
import { runMigrations } from './db/migrate';
import { runSeed } from './db/seed';

async function prepareDatabase(): Promise<void> {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });

  try {
    await runMigrations(pool);
    await runSeed(pool);
  } finally {
    await pool.end();
  }
}

async function bootstrap(): Promise<void> {
  await prepareDatabase();

  const app = await NestFactory.create(AppModule);
  app.getHttpAdapter().getInstance().set('trust proxy', true);
  app.enableCors({ origin: true, credentials: true });
  const port = Number(process.env.BACKEND_PORT ?? process.env.PORT ?? 3001);
  await app.listen(port);
}

void bootstrap();
