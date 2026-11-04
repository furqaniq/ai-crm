import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Pool } from 'pg';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { runMigrations } from '../src/db/migrate';
import { runSeed } from '../src/db/seed';
import {
  LLM_CLIENT,
  LlmMessage,
  LlmStreamingClient,
  LlmUnavailableError,
} from '../src/llm/llm';

interface SseEvent {
  event: string;
  data: Record<string, unknown>;
}

class MockLlm implements LlmStreamingClient {
  mode: 'ok' | 'fail' = 'ok';
  completeCalls: LlmMessage[][] = [];
  streamCalls: LlmMessage[][] = [];

  async complete(messages: LlmMessage[]): Promise<string> {
    this.completeCalls.push(messages);

    if (this.mode === 'fail') {
      throw new LlmUnavailableError('LLM is offline');
    }

    return JSON.stringify({
      tool_calls: [
        {
          name: 'list_leads',
          arguments: { search: this.search, limit: 100 },
        },
      ],
    });
  }

  async *stream(messages: LlmMessage[]): AsyncGenerator<string> {
    this.streamCalls.push(messages);

    if (this.mode === 'fail') {
      throw new LlmUnavailableError('LLM is offline');
    }

    const grounded = messages
      .map((message) => message.content)
      .join('\n')
      .includes(this.lastName);

    yield grounded ? 'I found ' : 'I could not find ';
    yield 'the matching lead.';
  }

  search = '';
  lastName = '';
}

describe('AI agent core', () => {
  let app: INestApplication;
  let pool: Pool;
  let baseUrl: string;
  let adminToken: string;
  let repToken: string;
  let leadId: string;
  let leadCount: number;
  const llm = new MockLlm();

  const token = `g${Date.now()}`;
  const lastName = `Agent${token}`;
  const search = `Agent${token}`;

  beforeAll(async () => {
    llm.search = search;
    llm.lastName = lastName;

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

    const admin = await login('admin@demo.com');
    adminToken = admin.accessToken;

    const repEmail = `agent-rep-${token}@example.com`;
    const repUser = await request(app.getHttpServer())
      .post('/users')
      .set(as(adminToken))
      .send({
        email: repEmail,
        name: `Agent Rep ${token}`,
        role: 'rep',
        password: 'Secret@123',
      });

    expect(repUser.status).toBe(201);
    const rep = await login(repEmail, 'Secret@123');
    repToken = rep.accessToken;

    const lead = await request(app.getHttpServer())
      .post('/leads')
      .set(as(repToken))
      .send({
        first_name: 'Grounding',
        last_name: lastName,
        company: `Agent Co ${token}`,
        email: `agent.${token}@example.com`,
      });

    expect(lead.status).toBe(201);
    leadId = lead.body.lead.id;

    const counted = await pool.query<{ count: number }>(
      'SELECT count(*)::int AS count FROM leads WHERE owner_id = $1',
      [rep.user.id],
    );
    leadCount = counted.rows[0].count;
  });

  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  function login(email: string, password = 'Demo@1234') {
    return request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password })
      .then((response) => response.body);
  }

  function as(accessToken: string) {
    return { Authorization: `Bearer ${accessToken}` };
  }

  async function chat(
    message: string,
    history: { role: 'user' | 'assistant'; content: string }[] = [],
  ): Promise<{ status: number; contentType: string; events: SseEvent[] }> {
    const response = await fetch(`${baseUrl}/agent/chat`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${repToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ message, history }),
    });
    const text = await response.text();

    return {
      status: response.status,
      contentType: response.headers.get('content-type') ?? '',
      events: parseSse(text),
    };
  }

  it('streams a grounded read-only answer and logs the interaction', async () => {
    const result = await chat('Which leads do we have?');

    expect(result.status).toBe(200);
    expect(result.contentType).toContain('text/event-stream');
    expect(result.events[0].event).toBe('start');

    const toolCall = result.events.find((event) => event.event === 'tool_call');
    expect(toolCall?.data).toMatchObject({
      name: 'list_leads',
      ok: true,
      count: 1,
    });
    expect((toolCall?.data.input as { limit: number }).limit).toBe(20);

    const deltas = result.events
      .filter((event) => event.event === 'delta')
      .map((event) => event.data.text)
      .join('');
    expect(deltas).toBe('I found the matching lead.');

    const done = result.events.find((event) => event.event === 'done');
    expect(done?.data).toMatchObject({
      text: 'I found the matching lead.',
    });
    expect(typeof done?.data.interaction_id).toBe('string');

    const finalPrompt = llm.streamCalls.at(-1)
      ?.map((message) => message.content)
      .join('\n');
    expect(finalPrompt).toContain(lastName);
    expect(finalPrompt).toContain('list_leads');

    const plannerPrompt = llm.completeCalls.at(-1)
      ?.map((message) => message.content)
      .join('\n');
    expect(plannerPrompt).toContain('get_opportunity');

    const interaction = await pool.query<{
      kind: string;
      prompt: string;
      response: string;
      action_taken: string;
      related_type: string;
      related_id: string | null;
    }>(
      `SELECT kind, prompt, response, action_taken, related_type, related_id
       FROM ai_interactions WHERE id = $1`,
      [done?.data.interaction_id],
    );

    expect(interaction.rows[0]).toMatchObject({
      kind: 'agent_chat',
      prompt: 'Which leads do we have?',
      response: 'I found the matching lead.',
      action_taken: 'answered',
      related_type: 'agent',
      related_id: null,
    });

    const after = await pool.query<{ count: number }>(
      'SELECT count(*)::int AS count FROM leads WHERE owner_id = (SELECT owner_id FROM leads WHERE id = $1)',
      [leadId],
    );
    expect(after.rows[0].count).toBe(leadCount);
  });

  it('sends conversation history with the next request', async () => {
    const history = [
      { role: 'user' as const, content: 'Earlier user question' },
      { role: 'assistant' as const, content: 'Earlier grounded answer' },
    ];

    const result = await chat('What about now?', history);

    expect(result.status).toBe(200);
    expect(result.events.some((event) => event.event === 'done')).toBe(true);

    const plannerPrompt = llm.completeCalls.at(-1)
      ?.map((message) => message.content)
      .join('\n');
    const finalPrompt = llm.streamCalls.at(-1)
      ?.map((message) => message.content)
      .join('\n');

    expect(plannerPrompt).toContain('Earlier user question');
    expect(finalPrompt).toContain('Earlier grounded answer');
    expect(finalPrompt).toContain('What about now?');
  });

  it('streams a friendly error and logs the failed interaction', async () => {
    llm.mode = 'fail';

    const result = await chat('Which leads do we have?');

    expect(result.status).toBe(200);
    const error = result.events.find((event) => event.event === 'error');
    expect(error?.data.message).toContain('could not reach the AI model');
    expect(result.events.some((event) => event.event === 'done')).toBe(false);

    const interaction = await pool.query<{
      action_taken: string;
      response: { error: string };
    }>(
      'SELECT action_taken, response FROM ai_interactions WHERE id = $1',
      [error?.data.interaction_id],
    );

    expect(interaction.rows[0].action_taken).toBe('failed');
    expect(interaction.rows[0].response).toMatchObject({
      error: 'llm_unavailable',
    });

    llm.mode = 'ok';
  });

  it('requires auth and rejects empty prompts before streaming', async () => {
    const unauthorized = await fetch(`${baseUrl}/agent/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'Hello' }),
    });
    expect(unauthorized.status).toBe(401);

    const invalid = await request(app.getHttpServer())
      .post('/agent/chat')
      .set(as(repToken))
      .send({ message: '   ' });

    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe('validation_error');
    expect(invalid.body.error.fields.message).toBeDefined();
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
