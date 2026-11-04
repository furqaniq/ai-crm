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

interface Activity {
  id: string;
  subject: string;
  due_at: string | null;
  completed_at: string | null;
  recurrence: {
    cadence: string;
    day?: number;
    time: string;
    timezone: string;
  } | null;
  related_type: string;
  related_id: string;
}

interface Proposal {
  id: string;
  op: string;
  entity: string;
  record_id: string | null;
  after: Record<string, unknown>;
}

class CronLlm implements LlmStreamingClient {
  completeCalls: LlmMessage[][] = [];

  async complete(messages: LlmMessage[]): Promise<string> {
    this.completeCalls.push(messages);
    return JSON.stringify({ tool_calls: [] });
  }

  async *stream(): AsyncGenerator<string> {
    yield 'This should not be used by /cron.';
  }
}

describe('recurring activities and /cron', () => {
  let app: INestApplication;
  let pool: Pool;
  let baseUrl: string;
  let managerToken: string;
  let leadId: string;
  const llm = new CronLlm();
  const token = `c${Date.now()}`;
  const leadName = `Cron Lead${token}`;
  const cronMessage = `/cron every Monday at 9:30 review pipeline for lead "${leadName}"`;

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

    const manager = await login('manager@demo.com');
    managerToken = manager.accessToken;

    const lead = await request(app.getHttpServer())
      .post('/leads')
      .set(as(managerToken))
      .send({
        first_name: 'Cron',
        last_name: `Lead${token}`,
        company: `Cron Co ${token}`,
        email: `cron.${token}@example.com`,
      });

    expect(lead.status).toBe(201);
    leadId = lead.body.lead.id;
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

  async function chat(
    message: string,
  ): Promise<{ status: number; body?: Record<string, unknown>; events: SseEvent[] }> {
    const response = await fetch(`${baseUrl}/agent/chat`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${managerToken}`,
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

  it('creates a recurring activity with its next due occurrence', async () => {
    const response = await request(app.getHttpServer())
      .post('/activities')
      .set(as(managerToken))
      .send({
        type: 'task',
        subject: `Daily check ${token}`,
        related_type: 'lead',
        related_id: leadId,
        recurrence: { cadence: 'daily', time: '00:00' },
      });

    expect(response.status).toBe(201);
    const activity = response.body.activity as Activity;

    expect(activity.recurrence).toEqual({
      cadence: 'daily',
      time: '00:00',
      timezone: 'UTC',
    });
    expect(new Date(activity.due_at as string).getTime()).toBeGreaterThan(
      Date.now(),
    );

    const completed = await request(app.getHttpServer())
      .post(`/activities/${activity.id}/complete`)
      .set(as(managerToken));

    expect(completed.status).toBe(200);
    expect(completed.body.activity.completed_at).not.toBeNull();
    expect(completed.body.next_activity).toMatchObject({
      recurrence: { cadence: 'daily', time: '00:00', timezone: 'UTC' },
      completed_at: null,
    });
    expect(completed.body.next_activity.id).not.toBe(activity.id);

    const nextDue = new Date(completed.body.next_activity.due_at).getTime();
    const previousDue = new Date(activity.due_at as string).getTime();
    expect(nextDue - previousDue).toBe(24 * 60 * 60_000);
  });

  it('surfaces upcoming recurring activities as reminders', async () => {
    const dueAt = new Date(Date.now() + 5 * 60_000).toISOString();
    const created = await request(app.getHttpServer())
      .post('/activities')
      .set(as(managerToken))
      .send({
        type: 'task',
        subject: `Soon reminder ${token}`,
        due_at: dueAt,
        related_type: 'lead',
        related_id: leadId,
        recurrence: { cadence: 'daily', time: '08:00' },
      });

    expect(created.status).toBe(201);

    const reminders = await request(app.getHttpServer())
      .get('/activities/reminders')
      .set(as(managerToken));

    expect(reminders.status).toBe(200);
    const reminder = reminders.body.items.find(
      (item: Activity & { related_name?: string; href?: string }) =>
        item.id === created.body.activity.id,
    );
    expect(reminder).toMatchObject({
      subject: `Soon reminder ${token}`,
      recurrence: { cadence: 'daily', time: '08:00', timezone: 'UTC' },
      related_name: leadName,
      href: `/leads/${leadId}`,
    });
  });

  it('rejects invalid recurrence input', async () => {
    const response = await request(app.getHttpServer())
      .post('/activities')
      .set(as(managerToken))
      .send({
        type: 'task',
        subject: `Bad recurrence ${token}`,
        related_type: 'lead',
        related_id: leadId,
        recurrence: { cadence: 'weekly', time: '09:00' },
      });

    expect(response.status).toBe(400);
    expect(response.body.error.fields.recurrence).toBeDefined();
  });

  it('proposes a recurring activity from /cron without calling the LLM or mutating', async () => {
    const before = await pool.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM activities
       WHERE related_type = 'lead' AND related_id = $1`,
      [leadId],
    );
    const callsBefore = llm.completeCalls.length;
    const result = await chat(cronMessage);

    expect(result.status).toBe(200);
    expect(llm.completeCalls).toHaveLength(callsBefore);

    const proposalEvent = result.events.find(
      (event) => event.event === 'proposal',
    );
    expect(proposalEvent?.data).toMatchObject({
      op: 'create',
      entity: 'activity',
      after: {
        subject: 'review pipeline',
        related: leadName,
        recurrence: {
          cadence: 'weekly',
          day: 1,
          time: '09:30',
          timezone: 'UTC',
        },
      },
    });

    const after = await pool.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM activities
       WHERE related_type = 'lead' AND related_id = $1`,
      [leadId],
    );
    expect(after.rows[0].count).toBe(before.rows[0].count);

    const done = result.events.find((event) => event.event === 'done');
    const interaction = await pool.query<{ action_taken: string; prompt: string }>(
      'SELECT action_taken, prompt FROM ai_interactions WHERE id = $1',
      [done?.data.interaction_id],
    );
    expect(interaction.rows[0]).toEqual({
      action_taken: 'slash:cron',
      prompt: cronMessage,
    });

    const stored = await pool.query<{ prompt: string }>(
      'SELECT prompt FROM agent_proposals WHERE id = $1',
      [(proposalEvent?.data as unknown as Proposal).id],
    );
    expect(stored.rows[0].prompt).toBe(cronMessage);
  });

  it('creates the recurring activity only after confirmation', async () => {
    const result = await chat(cronMessage);
    const proposal = result.events.find(
      (event) => event.event === 'proposal',
    )?.data as unknown as Proposal;

    const confirmed = await request(app.getHttpServer())
      .post(`/agent/proposals/${proposal.id}/confirm`)
      .set(as(managerToken));

    expect(confirmed.status).toBe(200);
    expect(confirmed.body.result.activity).toMatchObject({
      subject: 'review pipeline',
      related_type: 'lead',
      related_id: leadId,
      recurrence: {
        cadence: 'weekly',
        day: 1,
        time: '09:30',
        timezone: 'UTC',
      },
    });

    const activity = confirmed.body.result.activity as Activity;
    const due = new Date(activity.due_at as string);
    expect(due.getUTCDay()).toBe(1);
    expect(due.getUTCHours()).toBe(9);
    expect(due.getUTCMinutes()).toBe(30);

    const timeline = await request(app.getHttpServer())
      .get(`/activities?related_type=lead&related_id=${leadId}&limit=100`)
      .set(as(managerToken));

    expect(
      timeline.body.items.some(
        (item: Activity) => item.id === activity.id && item.recurrence?.day === 1,
      ),
    ).toBe(true);
  });

  it('returns inline validation for bad /cron cadence and unknown records', async () => {
    const cadence = await chat(
      `/cron whenever review pipeline for lead "${leadName}"`,
    );

    expect(cadence.status).toBe(400);
    expect(cadence.body?.error).toMatchObject({
      code: 'validation_error',
      fields: { args: expect.stringContaining('daily or weekly') },
    });

    const missingRecord = await chat('/cron every Monday review pipeline');

    expect(missingRecord.status).toBe(400);
    expect(missingRecord.body?.error).toMatchObject({
      code: 'validation_error',
      fields: { args: expect.stringContaining('Name the lead or deal') },
    });

    const unknown = await chat(
      `/cron every Monday review pipeline for lead "Missing ${token}"`,
    );

    expect(unknown.status).toBe(400);
    expect(unknown.body?.error).toMatchObject({
      code: 'validation_error',
      fields: { args: expect.stringContaining('No lead or deal matched') },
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
