import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Pool } from 'pg';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { runMigrations } from '../src/db/migrate';
import { runSeed } from '../src/db/seed';
import {
  LLM_CLIENT,
  LlmConfig,
  LlmMessage,
  LlmStreamingClient,
} from '../src/llm/llm';

interface SseEvent {
  event: string;
  data: Record<string, unknown>;
}

class ModelLlm implements LlmStreamingClient {
  completeConfigs: Array<LlmConfig | undefined> = [];
  streamConfigs: Array<LlmConfig | undefined> = [];

  async complete(
    _messages: LlmMessage[],
    config?: LlmConfig,
  ): Promise<string> {
    this.completeConfigs.push(config);
    return JSON.stringify({ tool_calls: [] });
  }

  async *stream(
    _messages: LlmMessage[],
    config?: LlmConfig,
  ): AsyncGenerator<string> {
    this.streamConfigs.push(config);
    yield 'Model preference answer.';
  }
}

const PROVIDERS = [
  {
    id: 'alpha',
    label: 'Alpha',
    base_url: 'https://alpha.test/v1',
    model: 'alpha-model',
  },
  {
    id: 'beta',
    label: 'Beta',
    base_url: 'https://beta.test/v1',
    model: 'beta-model',
  },
];

describe('/model provider preference', () => {
  let app: INestApplication;
  let pool: Pool;
  let baseUrl: string;
  let adminToken: string;
  let adminId: string;
  let managerToken: string;
  let repToken: string;
  const llm = new ModelLlm();
  const token = `m${Date.now()}`;
  const originalProviders = process.env.LLM_PROVIDERS;

  beforeAll(async () => {
    process.env.LLM_PROVIDERS = JSON.stringify(PROVIDERS);

    pool = new Pool({ connectionString: process.env.DATABASE_URL });
    await runMigrations(pool);
    await runSeed(pool);

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(LLM_CLIENT)
      .useValue(llm)
      .compile();

    app = moduleRef.createNestApplication();
    await app.init();
    await app.listen(0);
    const address = app.getHttpServer().address();
    const port = typeof address === 'object' && address ? address.port : 0;
    baseUrl = `http://127.0.0.1:${port}`;

    const seedAdmin = await login('admin@demo.com', 'Demo@1234');
    const created = await request(app.getHttpServer())
      .post('/users')
      .set(as(seedAdmin.accessToken))
      .send({
        email: `model-admin-${token}@example.com`,
        name: `Model Admin ${token}`,
        role: 'admin',
        password: 'Secret@123',
      });

    expect(created.status).toBe(201);
    adminId = created.body.user.id;
    adminToken = (
      await login(`model-admin-${token}@example.com`, 'Secret@123')
    ).accessToken;
    managerToken = (await login('manager@demo.com', 'Demo@1234')).accessToken;
    repToken = (await login('rep@demo.com', 'Demo@1234')).accessToken;
  });

  afterAll(async () => {
    if (originalProviders === undefined) {
      delete process.env.LLM_PROVIDERS;
    } else {
      process.env.LLM_PROVIDERS = originalProviders;
    }

    if (adminId) {
      await pool.query(
        "UPDATE users SET role = 'rep', is_active = false WHERE id = $1",
        [adminId],
      );
    }

    await app.close();
    await pool.end();
  });

  function login(email: string, password: string) {
    return request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password })
      .then((response) => response.body);
  }

  function as(accessToken: string) {
    return { Authorization: `Bearer ${accessToken}` };
  }

  async function chat(accessToken: string) {
    const response = await fetch(`${baseUrl}/agent/chat`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ message: 'Hello', history: [] }),
    });
    const text = await response.text();

    return { status: response.status, text, events: parseSse(text) };
  }

  it('lists the env allowlist for admins and exposes the /provider alias', async () => {
    const response = await request(app.getHttpServer())
      .get('/ai/model')
      .set(as(adminToken));

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      providers: [
        { id: 'alpha', label: 'Alpha', model: 'alpha-model' },
        { id: 'beta', label: 'Beta', model: 'beta-model' },
      ],
      selected: null,
    });
    expect(JSON.stringify(response.body)).not.toContain('alpha.test');
    expect(JSON.stringify(response.body)).not.toContain('api_key');

    const commands = await request(app.getHttpServer())
      .get('/ai/commands')
      .set(as(adminToken));

    expect(
      commands.body.find((entry: { name: string }) => entry.name === 'model'),
    ).toMatchObject({ aliases: ['provider'], kind: 'ui' });
  });

  it('rejects non-admins at the registry and API boundary', async () => {
    for (const accessToken of [managerToken, repToken]) {
      const read = await request(app.getHttpServer())
        .get('/ai/model')
        .set(as(accessToken));
      expect(read.status).toBe(403);
      expect(read.body.error.code).toBe('forbidden');

      const write = await request(app.getHttpServer())
        .put('/ai/model')
        .set(as(accessToken))
        .send({ provider_id: 'alpha' });
      expect(write.status).toBe(403);
      expect(write.body.error.code).toBe('forbidden');
    }

    const forbiddenAlias = await fetch(`${baseUrl}/agent/chat`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${repToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ message: '/provider', history: [] }),
    });
    expect(forbiddenAlias.status).toBe(403);
  });

  it('rejects unknown providers and client-supplied connection details', async () => {
    const unknown = await request(app.getHttpServer())
      .put('/ai/model')
      .set(as(adminToken))
      .send({ provider_id: 'unknown' });

    expect(unknown.status).toBe(400);
    expect(unknown.body.error.fields.provider_id).toBeDefined();

    for (const extra of [
      { base_url: 'https://evil.test/v1' },
      { api_key: 'client-secret' },
      { model: 'client-model' },
    ]) {
      const response = await request(app.getHttpServer())
        .put('/ai/model')
        .set(as(adminToken))
        .send({ provider_id: 'alpha', ...extra });

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('validation_error');
    }

    const row = await pool.query(
      'SELECT 1 FROM user_preferences WHERE user_id = $1',
      [adminId],
    );
    expect(row.rowCount).toBe(0);
  });

  it('persists the selected provider and applies it only to that admin', async () => {
    const selected = await request(app.getHttpServer())
      .put('/ai/model')
      .set(as(adminToken))
      .send({ provider_id: 'beta' });

    expect(selected.status).toBe(200);
    expect(selected.body.selected).toBe('beta');

    const stored = await pool.query<{ value: { provider_id: string } }>(
      `SELECT value FROM user_preferences
       WHERE user_id = $1 AND key = 'llm_provider'`,
      [adminId],
    );
    expect(stored.rows[0].value).toEqual({ provider_id: 'beta' });

    const adminChat = await chat(adminToken);
    expect(adminChat.status).toBe(200);
    expect(adminChat.events.find((event) => event.event === 'done')).toBeDefined();
    expect(llm.completeConfigs.at(-1)).toEqual({
      baseUrl: 'https://beta.test/v1',
      model: 'beta-model',
    });
    expect(llm.streamConfigs.at(-1)).toEqual({
      baseUrl: 'https://beta.test/v1',
      model: 'beta-model',
    });

    const repChat = await chat(repToken);
    expect(repChat.status).toBe(200);
    expect(llm.completeConfigs.at(-1)).toBeUndefined();
    expect(llm.streamConfigs.at(-1)).toBeUndefined();
  });

  it('fails the chat instead of silently falling back when the preference is missing', async () => {
    process.env.LLM_PROVIDERS = JSON.stringify([PROVIDERS[0]]);
    const before = llm.completeConfigs.length;
    const result = await chat(adminToken);
    const error = result.events.find((event) => event.event === 'error');

    expect(error?.data).toMatchObject({ code: 'llm_unavailable' });
    expect(llm.completeConfigs).toHaveLength(before);
    expect(llm.streamConfigs).toHaveLength(before);
  });
});

function parseSse(text: string): SseEvent[] {
  return text
    .split(/\r?\n\r?\n/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => {
      let event = 'message';
      const data: string[] = [];

      for (const line of block.split(/\r?\n/)) {
        if (line.startsWith('event:')) {
          event = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          data.push(line.slice(5).trim());
        }
      }

      return {
        event,
        data: data.length > 0 ? JSON.parse(data.join('\n')) : {},
      };
    });
}
