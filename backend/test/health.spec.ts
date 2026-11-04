import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';

describe('GET /health', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('reports the database as up when Postgres is reachable', async () => {
    const response = await request(app.getHttpServer()).get('/health');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: 'ok', db: 'up' });
  });

  it('reports the LLM as configured when a base URL and model are set', async () => {
    const previous = {
      baseUrl: process.env.LLM_BASE_URL,
      model: process.env.LLM_MODEL,
    };
    process.env.LLM_BASE_URL = 'http://localhost:11434/v1';
    process.env.LLM_MODEL = 'llama3.1';

    try {
      const response = await request(app.getHttpServer()).get('/health');
      expect(response.body.llm).toBe('configured');
    } finally {
      restore('LLM_BASE_URL', previous.baseUrl);
      restore('LLM_MODEL', previous.model);
    }
  });

  it('reports the LLM as unconfigured when the model is missing', async () => {
    const previous = {
      baseUrl: process.env.LLM_BASE_URL,
      model: process.env.LLM_MODEL,
    };
    process.env.LLM_BASE_URL = 'http://localhost:11434/v1';
    delete process.env.LLM_MODEL;

    try {
      const response = await request(app.getHttpServer()).get('/health');
      expect(response.body.llm).toBe('unconfigured');
    } finally {
      restore('LLM_BASE_URL', previous.baseUrl);
      restore('LLM_MODEL', previous.model);
    }
  });
});

function restore(name: string, value: string | undefined): void {
  if (value === undefined) {
    delete process.env[name];
  } else {
    process.env[name] = value;
  }
}
