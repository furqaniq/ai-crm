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

interface Artifact {
  kind: string;
  record_type: string;
  record_id: string;
  record_name: string;
  href: string;
  score?: { value: number; band: string; reasons: string[] };
}

class CapabilityLlm implements LlmStreamingClient {
  plan: Record<string, unknown> = { tool_calls: [] };
  answer = 'Grounded answer.';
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

describe('AI agent read capabilities', () => {
  let app: INestApplication;
  let pool: Pool;
  let baseUrl: string;
  let repToken: string;
  let repId: string;
  let leadId: string;
  let opportunityId: string;
  let stageId: string;
  const llm = new CapabilityLlm();

  const token = `c${Date.now()}`;
  const leadName = `Capability${token}`;
  const dealTitle = `Capability deal ${token}`;
  const activitySubject = `Discovery call ${token}`;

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

    const rep = await login('rep@demo.com');
    repToken = rep.accessToken;
    repId = rep.user.id;

    const pipelines = await request(app.getHttpServer())
      .get('/pipelines?limit=100')
      .set(as(repToken));
    const pipeline = pipelines.body.items.find(
      (item: { is_default: boolean }) => item.is_default,
    );
    stageId = pipeline.stages[2].id;

    const lead = await request(app.getHttpServer())
      .post('/leads')
      .set(as(repToken))
      .send({
        first_name: 'Capability',
        last_name: leadName,
        company: `Capability Co ${token}`,
        email: `capability.${token}@example.com`,
        phone: `+1 555 ${String(Date.now()).slice(-7)}`,
        source: 'referral',
        status: 'qualified',
        tags: ['enterprise', 'vip'],
        notes: 'Budget confirmed for the annual plan.',
      });

    expect(lead.status).toBe(201);
    leadId = lead.body.lead.id;

    const note = await request(app.getHttpServer())
      .post('/notes')
      .set(as(repToken))
      .send({
        body: `Security review completed ${token}`,
        related_type: 'lead',
        related_id: leadId,
      });
    expect(note.status).toBe(201);

    const activity = await request(app.getHttpServer())
      .post('/activities')
      .set(as(repToken))
      .send({
        type: 'meeting',
        subject: activitySubject,
        notes: 'They asked for a follow-up proposal.',
        related_type: 'lead',
        related_id: leadId,
      });
    expect(activity.status).toBe(201);

    const opportunity = await request(app.getHttpServer())
      .post('/opportunities')
      .set(as(repToken))
      .send({
        title: dealTitle,
        value: 42000,
        stage_id: stageId,
        expected_close_date: futureDate(21),
      });
    expect(opportunity.status).toBe(201);
    opportunityId = opportunity.body.opportunity.id;

    const dealActivity = await request(app.getHttpServer())
      .post('/activities')
      .set(as(repToken))
      .send({
        type: 'email',
        subject: `Proposal sent ${token}`,
        notes: 'Shared pricing and implementation plan.',
        related_type: 'opportunity',
        related_id: opportunityId,
      });
    expect(dealActivity.status).toBe(201);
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

  function futureDate(days: number): string {
    return new Date(Date.now() + days * 86_400_000)
      .toISOString()
      .slice(0, 10);
  }

  async function chat(message: string): Promise<SseEvent[]> {
    const response = await fetch(`${baseUrl}/agent/chat`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${repToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ message, history: [] }),
    });
    return parseSse(await response.text());
  }

  async function completed(message: string) {
    const events = await chat(message);
    const done = events.find((event) => event.event === 'done');
    expect(done).toBeDefined();
    return { events, done: done! };
  }

  async function assertLogged(
    interactionId: unknown,
    prompt: string,
  ): Promise<void> {
    const row = await pool.query<{
      prompt: string;
      action_taken: string;
      response: string;
    }>(
      'SELECT prompt, action_taken, response FROM ai_interactions WHERE id = $1',
      [interactionId],
    );

    expect(row.rows[0]).toMatchObject({
      prompt,
      action_taken: 'answered',
    });
    expect(row.rows[0].response.length).toBeGreaterThan(0);
  }

  it('summarizes a named lead from its record, notes, and activity', async () => {
    llm.plan = {
      tool_calls: [
        {
          name: 'summarize_record',
          arguments: { entity: 'lead', search: `Capability ${leadName}` },
        },
      ],
    };
    llm.answer = `Summary for ${leadName}: an enterprise, qualified referral.`;

    const message = `Summarize the lead ${leadName}`;
    const { events, done } = await completed(message);
    const toolCall = events.find((event) => event.event === 'tool_call');

    expect(toolCall?.data).toMatchObject({
      name: 'summarize_record',
      ok: true,
      count: 1,
    });

    const finalPrompt = llm.streamCalls.at(-1)
      ?.map((entry) => entry.content)
      .join('\n');
    expect(finalPrompt).toContain(`Capability Co ${token}`);
    expect(finalPrompt).toContain('Budget confirmed for the annual plan.');
    expect(finalPrompt).toContain(`Security review completed ${token}`);
    expect(finalPrompt).toContain(activitySubject);

    const artifact = (done.data.artifacts as Artifact[])[0];
    expect(artifact).toMatchObject({
      kind: 'summary',
      record_type: 'lead',
      record_id: leadId,
      record_name: `Capability ${leadName}`,
      href: `/leads/${leadId}`,
    });
    await assertLogged(done.data.interaction_id, message);
  });

  it('drafts a follow-up for an opportunity and saves it as a note only on action', async () => {
    llm.plan = {
      tool_calls: [
        {
          name: 'draft_followup',
          arguments: { entity: 'opportunity', search: dealTitle },
        },
      ],
    };
    llm.answer = `Hi there,\n\nFollowing up on ${dealTitle} and the proposal we shared.`;

    const before = await writesForOpportunity();
    const message = `Draft a follow-up message for the deal ${dealTitle}`;
    const { events, done } = await completed(message);
    const toolCall = events.find((event) => event.event === 'tool_call');

    expect(toolCall?.data).toMatchObject({
      name: 'draft_followup',
      ok: true,
      count: 1,
    });

    const finalPrompt = llm.streamCalls.at(-1)
      ?.map((entry) => entry.content)
      .join('\n');
    expect(finalPrompt).toContain(dealTitle);
    expect(finalPrompt).toContain('Proposal');
    expect(finalPrompt).toContain('42000');
    expect(finalPrompt).toContain(`Proposal sent ${token}`);

    const artifact = (done.data.artifacts as Artifact[])[0];
    expect(artifact).toMatchObject({
      kind: 'draft',
      record_type: 'opportunity',
      record_id: opportunityId,
      record_name: dealTitle,
      href: `/pipelines/opportunities/${opportunityId}`,
    });

    expect(await writesForOpportunity()).toEqual(before);

    const saved = await request(app.getHttpServer())
      .post('/notes')
      .set(as(repToken))
      .send({
        body: done.data.text,
        related_type: artifact.record_type,
        related_id: artifact.record_id,
      });
    expect(saved.status).toBe(201);
    expect(saved.body.note).toMatchObject({
      related_type: 'opportunity',
      related_id: opportunityId,
      author_id: repId,
      body: llm.answer,
    });

    await assertLogged(done.data.interaction_id, message);
  });

  it('recommends a next best action for a deal without creating an activity', async () => {
    llm.plan = {
      tool_calls: [
        {
          name: 'next_best_action',
          arguments: { search: dealTitle },
        },
      ],
    };
    llm.answer = `Next, schedule a proposal review call with ${dealTitle} this week.`;

    const before = await writesForOpportunity();
    const message = `What is the next best action for ${dealTitle}?`;
    const { events, done } = await completed(message);
    const toolCall = events.find((event) => event.event === 'tool_call');

    expect(toolCall?.data).toMatchObject({
      name: 'next_best_action',
      ok: true,
      count: 1,
    });

    const finalPrompt = llm.streamCalls.at(-1)
      ?.map((entry) => entry.content)
      .join('\n');
    expect(finalPrompt).toContain('Proposal');
    expect(finalPrompt).toContain('42000');
    expect(finalPrompt).toContain(`Proposal sent ${token}`);
    expect(finalPrompt).toContain('next best action');

    const artifact = (done.data.artifacts as Artifact[])[0];
    expect(artifact).toMatchObject({
      kind: 'next_action',
      record_type: 'opportunity',
      record_id: opportunityId,
      record_name: dealTitle,
      href: `/pipelines/opportunities/${opportunityId}`,
    });
    expect(done.data.text).toContain('schedule');

    expect(await writesForOpportunity()).toEqual(before);
    await assertLogged(done.data.interaction_id, message);
  });

  it('explains a lead score from the deterministic factors without changing the stored score', async () => {
    llm.plan = {
      tool_calls: [
        {
          name: 'explain_lead_score',
          arguments: { search: leadName },
        },
      ],
    };
    llm.answer = `The score is driven by fit, recent engagement, referral source, and value signals.`;

    await pool.query('UPDATE leads SET score = 1 WHERE id = $1', [leadId]);
    const message = `Explain the score for lead ${leadName}`;
    const { events, done } = await completed(message);
    const toolCall = events.find((event) => event.event === 'tool_call');

    expect(toolCall?.data).toMatchObject({
      name: 'explain_lead_score',
      ok: true,
      count: 1,
    });

    const finalPrompt = llm.streamCalls.at(-1)
      ?.map((entry) => entry.content)
      .join('\n');
    expect(finalPrompt).toContain('Firmographic fit');
    expect(finalPrompt).toContain('Engagement');
    expect(finalPrompt).toContain('Source quality');
    expect(finalPrompt).toContain('Value signal');
    expect(finalPrompt).toContain('referral');

    const artifact = (done.data.artifacts as Artifact[])[0];
    expect(artifact.kind).toBe('score_explanation');
    expect(artifact.score?.value).toBeGreaterThanOrEqual(0);
    expect(artifact.score?.reasons).toHaveLength(4);
    expect(artifact.score?.reasons[0]).toContain('Firmographic fit');

    const stored = await pool.query<{ score: number }>(
      'SELECT score FROM leads WHERE id = $1',
      [leadId],
    );
    expect(stored.rows[0].score).toBe(1);
    await assertLogged(done.data.interaction_id, message);
  });

  it('does not guess when a named capability record cannot be found', async () => {
    llm.plan = {
      tool_calls: [
        {
          name: 'summarize_record',
          arguments: { entity: 'lead', search: `Missing ${token}` },
        },
      ],
    };

    const message = `Summarize lead Missing ${token}`;
    const events = await chat(message);
    const error = events.find((event) => event.event === 'error');
    const done = events.find((event) => event.event === 'done');

    expect(done).toBeUndefined();
    expect(error?.data).toMatchObject({
      code: 'tool_error',
    });
    expect(String(error?.data.message)).toContain('No lead matched');

    const row = await pool.query<{ action_taken: string }>(
      'SELECT action_taken FROM ai_interactions WHERE id = $1',
      [error?.data.interaction_id],
    );
    expect(row.rows[0].action_taken).toBe('failed');
  });

  async function writesForOpportunity() {
    const [notes, activities] = await Promise.all([
      pool.query<{ count: number }>(
        `SELECT count(*)::int AS count FROM notes
         WHERE related_type = 'opportunity' AND related_id = $1`,
        [opportunityId],
      ),
      pool.query<{ count: number }>(
        `SELECT count(*)::int AS count FROM activities
         WHERE related_type = 'opportunity' AND related_id = $1`,
        [opportunityId],
      ),
    ]);

    return {
      notes: notes.rows[0].count,
      activities: activities.rows[0].count,
    };
  }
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
