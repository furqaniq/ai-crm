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
} from '../src/llm/llm';

interface SseEvent {
  event: string;
  data: Record<string, unknown>;
}

interface CommandEntry {
  name: string;
  description: string;
  template: string;
  args: string[];
  roles: string[];
  kind: string;
  example?: string;
}

class SlashLlm implements LlmStreamingClient {
  plan: Record<string, unknown> = { tool_calls: [] };
  answer = 'Slash command answer.';
  completeCalls: LlmMessage[][] = [];
  streamCalls: LlmMessage[][] = [];

  async complete(messages: LlmMessage[]): Promise<string> {
    this.completeCalls.push(messages);
    return JSON.stringify(this.plan);
  }

  async *stream(messages: LlmMessage[]): AsyncGenerator<string> {
    this.streamCalls.push(messages);
    yield this.answer;
  }
}

describe('AI agent slash commands', () => {
  let app: INestApplication;
  let pool: Pool;
  let baseUrl: string;
  let adminToken: string;
  let managerToken: string;
  let repToken: string;
  let opportunityId: string;
  const llm = new SlashLlm();

  const token = `s${Date.now()}`;
  const dealTitle = `Slash deal ${token}`;

  beforeAll(async () => {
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

    adminToken = (await login('admin@demo.com')).accessToken;
    managerToken = (await login('manager@demo.com')).accessToken;
    repToken = (await login('rep@demo.com')).accessToken;

    const pipelines = await request(app.getHttpServer())
      .get('/pipelines?limit=100')
      .set(as(repToken));
    const pipeline = pipelines.body.items.find(
      (item: { is_default: boolean }) => item.is_default,
    );
    const stage = pipeline.stages.find(
      (entry: { name: string }) => entry.name === 'Proposal',
    );

    const opportunity = await request(app.getHttpServer())
      .post('/opportunities')
      .set(as(repToken))
      .send({ title: dealTitle, stage_id: stage.id });
    expect(opportunity.status).toBe(201);
    opportunityId = opportunity.body.opportunity.id;
  });

  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  function login(email: string) {
    return request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password: 'Demo@1234' })
      .then((response) => response.body);
  }

  function as(accessToken: string) {
    return { Authorization: `Bearer ${accessToken}` };
  }

  async function commands(accessToken: string): Promise<CommandEntry[]> {
    const response = await request(app.getHttpServer())
      .get('/ai/commands')
      .set(as(accessToken));

    expect(response.status).toBe(200);
    expect(Array.isArray(response.body)).toBe(true);
    return response.body as CommandEntry[];
  }

  async function chat(
    message: string,
    accessToken = repToken,
  ): Promise<{ status: number; body?: Record<string, unknown>; events: SseEvent[] }> {
    const response = await fetch(`${baseUrl}/agent/chat`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ message, history: [] }),
    });
    const text = await response.text();

    if (!text.startsWith('event:')) {
      return {
        status: response.status,
        body: text ? JSON.parse(text) : undefined,
        events: [],
      };
    }

    return { status: response.status, events: parseSse(text) };
  }

  it('serves a role-filtered command registry with presentation metadata', async () => {
    const rep = await commands(repToken);
    const repNames = rep.map((entry) => entry.name);

    expect(repNames).toEqual(
      expect.arrayContaining([
        'help',
        'clear',
        'find',
        'summarize',
        'draft',
        'score',
        'next',
        'move',
        'new-lead',
      ]),
    );
    expect(repNames).not.toContain('cron');
    expect(repNames).not.toContain('model');

    for (const entry of rep) {
      expect(typeof entry.description).toBe('string');
      expect(typeof entry.template).toBe('string');
      expect(Array.isArray(entry.args)).toBe(true);
      expect(Array.isArray(entry.roles)).toBe(true);
      expect(['ui', 'read', 'write']).toContain(entry.kind);
    }

    expect(rep.find((entry) => entry.name === 'find')).toMatchObject({
      kind: 'read',
      args: ['query'],
      example: '/find "Harborline"',
    });

    const managerNames = (await commands(managerToken)).map(
      (entry) => entry.name,
    );
    expect(managerNames).toContain('cron');
    expect(managerNames).not.toContain('model');

    const adminNames = (await commands(adminToken)).map(
      (entry) => entry.name,
    );
    expect(adminNames).toContain('cron');
    expect(adminNames).toContain('model');
  });

  it('executes a read slash command, streams the answer, and logs slash:find', async () => {
    llm.plan = { tool_calls: [] };
    const message = '/find "Harborline"';
    const result = await chat(message);

    expect(result.status).toBe(200);
    const done = result.events.find((event) => event.event === 'done');
    expect(done?.data.text).toBe('Slash command answer.');

    const prompt = llm.completeCalls.at(-1)
      ?.map((entry) => entry.content)
      .join('\n');
    expect(prompt).toContain('Find CRM leads or deals matching: Harborline');

    const interaction = await pool.query<{ action_taken: string; prompt: string }>(
      `SELECT action_taken, prompt FROM ai_interactions
       WHERE id = $1`,
      [done?.data.interaction_id],
    );
    expect(interaction.rows[0]).toEqual({
      action_taken: 'slash:find',
      prompt: message,
    });
  });

  it('routes /move through the proposal flow and logs slash:move', async () => {
    llm.plan = {
      tool_calls: [
        {
          name: 'move_opportunity_stage',
          arguments: { search: dealTitle, stage_name: 'Negotiation' },
        },
      ],
    };
    const before = await pool.query<{ stage_id: string }>(
      'SELECT stage_id FROM opportunities WHERE id = $1',
      [opportunityId],
    );
    const message = `/move "${dealTitle}" to Negotiation`;
    const result = await chat(message);

    expect(result.status).toBe(200);
    const proposal = result.events.find((event) => event.event === 'proposal');
    expect(proposal?.data).toMatchObject({
      op: 'move_stage',
      entity: 'opportunity',
      record_id: opportunityId,
    });

    const after = await pool.query<{ stage_id: string }>(
      'SELECT stage_id FROM opportunities WHERE id = $1',
      [opportunityId],
    );
    expect(after.rows[0].stage_id).toBe(before.rows[0].stage_id);

    const interaction = await pool.query<{
      action_taken: string;
      prompt: string;
    }>(
      'SELECT action_taken, prompt FROM ai_interactions WHERE id = $1',
      [result.events.find((event) => event.event === 'done')?.data.interaction_id],
    );
    expect(interaction.rows[0]).toEqual({
      action_taken: 'slash:move',
      prompt: message,
    });

    const stored = await pool.query<{ prompt: string }>(
      'SELECT prompt FROM agent_proposals WHERE id = $1',
      [proposal?.data.id],
    );
    expect(stored.rows[0].prompt).toBe(message);
  });

  it('routes /new-lead through the proposal flow and logs slash:new-lead', async () => {
    const first = 'Slash';
    const last = `New${token}`;
    llm.plan = {
      tool_calls: [
        {
          name: 'create_lead',
          arguments: {
            first_name: first,
            last_name: last,
            company: `Slash Co ${token}`,
          },
        },
      ],
    };
    const message = `/new-lead "${first}" "${last}" "Slash Co ${token}"`;
    const result = await chat(message);

    expect(result.status).toBe(200);
    const proposal = result.events.find((event) => event.event === 'proposal');
    expect(proposal?.data).toMatchObject({
      op: 'create',
      entity: 'lead',
      before: null,
      after: {
        first_name: first,
        last_name: last,
        company: `Slash Co ${token}`,
      },
    });

    const prompt = llm.completeCalls.at(-1)
      ?.map((entry) => entry.content)
      .join('\n');
    expect(prompt).toContain(`Create a lead named ${first} ${last}`);
    expect(prompt).toContain(`Slash Co ${token}`);

    const interaction = await pool.query<{ action_taken: string }>(
      'SELECT action_taken FROM ai_interactions WHERE id = $1',
      [result.events.find((event) => event.event === 'done')?.data.interaction_id],
    );
    expect(interaction.rows[0].action_taken).toBe('slash:new-lead');
  });

  it('blocks unknown commands, missing arguments, and forbidden commands', async () => {
    const unknown = await chat('/nope');
    expect(unknown.status).toBe(400);
    expect(unknown.body?.error).toMatchObject({
      code: 'unknown_command',
    });

    const missing = await chat('/move "Only a target"');
    expect(missing.status).toBe(400);
    expect(missing.body?.error).toMatchObject({
      code: 'command_arguments',
    });
    expect(
      (missing.body?.error as { fields?: { args?: string } }).fields?.args,
    ).toContain('/move');

    const forbidden = await chat('/model', repToken);
    expect(forbidden.status).toBe(403);
    expect(forbidden.body?.error).toMatchObject({
      code: 'forbidden_command',
    });

    const adminModel = await chat('/model', adminToken);
    expect(adminModel.status).toBe(400);
    expect(adminModel.body?.error).toMatchObject({
      code: 'command_not_sendable',
    });
  });

  it('sends a leading double slash as a literal message', async () => {
    llm.plan = { tool_calls: [] };
    const result = await chat('//keep this slash');

    expect(result.status).toBe(200);
    const done = result.events.find((event) => event.event === 'done');
    expect(done?.data.text).toBe('Slash command answer.');

    const prompt = llm.completeCalls.at(-1)
      ?.map((entry) => entry.content)
      .join('\n');
    expect(prompt).toContain('/keep this slash');
    expect(prompt).not.toContain('//keep this slash');

    const interaction = await pool.query<{
      action_taken: string;
      prompt: string;
    }>(
      'SELECT action_taken, prompt FROM ai_interactions WHERE id = $1',
      [done?.data.interaction_id],
    );
    expect(interaction.rows[0]).toEqual({
      action_taken: 'answered',
      prompt: '//keep this slash',
    });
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
