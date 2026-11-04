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

interface Proposal {
  id: string;
  op: string;
  entity: string;
  record_id: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown>;
  record_name?: string;
  created_at: string;
  expires_at: string;
  expected_updated_at?: string | null;
}

class WriteLlm implements LlmStreamingClient {
  plan: Record<string, unknown> = { tool_calls: [] };
  completeCalls: LlmMessage[][] = [];

  async complete(messages: LlmMessage[]): Promise<string> {
    this.completeCalls.push(messages);
    return JSON.stringify(this.plan);
  }

  async *stream(): AsyncGenerator<string> {
    yield 'Unexpected streamed answer.';
  }
}

describe('AI agent controlled writes', () => {
  let app: INestApplication;
  let pool: Pool;
  let baseUrl: string;
  let repToken: string;
  let managerToken: string;
  let leadId: string;
  let opportunityId: string;
  let negotiationStageId: string;
  let proposalStageId: string;
  const llm = new WriteLlm();

  const token = `w${Date.now()}`;
  const leadFirst = 'Write';
  const leadLast = `Lead${token}`;
  const leadName = `${leadFirst} ${leadLast}`;
  const originalCompany = `Original Co ${token}`;
  const originalNotes = `Original note ${token}`;
  const dealTitle = `Write deal ${token}`;
  const createEmail = `created.${token}@example.com`;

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
    managerToken = (await login('manager@demo.com')).accessToken;

    const lead = await request(app.getHttpServer())
      .post('/leads')
      .set(as(repToken))
      .send({
        first_name: leadFirst,
        last_name: leadLast,
        company: originalCompany,
        email: `write.${token}@example.com`,
        phone: `+1 555 ${String(Date.now()).slice(-7)}`,
        source: 'referral',
        status: 'qualified',
        notes: originalNotes,
      });

    expect(lead.status).toBe(201);
    leadId = lead.body.lead.id;

    const pipelines = await request(app.getHttpServer())
      .get('/pipelines?limit=100')
      .set(as(repToken));
    const pipeline = pipelines.body.items.find(
      (item: { is_default: boolean }) => item.is_default,
    );
    proposalStageId = pipeline.stages.find(
      (stage: { name: string }) => stage.name === 'Proposal',
    ).id;
    negotiationStageId = pipeline.stages.find(
      (stage: { name: string }) => stage.name === 'Negotiation',
    ).id;

    const opportunity = await request(app.getHttpServer())
      .post('/opportunities')
      .set(as(repToken))
      .send({
        title: dealTitle,
        value: 12000,
        stage_id: proposalStageId,
      });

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

  async function propose(
    message: string,
    plan: Record<string, unknown>,
  ): Promise<Proposal> {
    llm.plan = { tool_calls: [plan] };
    const events = await chat(message);
    const event = events.find((entry) => entry.event === 'proposal');

    if (!event) {
      throw new Error(`No proposal event: ${JSON.stringify(events)}`);
    }

    return event.data as unknown as Proposal;
  }

  async function confirm(proposalId: string, accessToken = repToken) {
    return request(app.getHttpServer())
      .post(`/agent/proposals/${proposalId}/confirm`)
      .set(as(accessToken));
  }

  async function dismiss(proposalId: string, accessToken = repToken) {
    return request(app.getHttpServer())
      .post(`/agent/proposals/${proposalId}/dismiss`)
      .set(as(accessToken));
  }

  async function proposalRow(id: string) {
    const result = await pool.query<{
      status: string;
      expires_at: Date;
      created_at: Date;
      prompt: string;
      apply_result: Record<string, unknown> | null;
    }>(
      'SELECT status, expires_at, created_at, prompt, apply_result FROM agent_proposals WHERE id = $1',
      [id],
    );

    return result.rows[0];
  }

  it('proposes an update with a readable diff and does not mutate', async () => {
    const nextCompany = `Proposed Co ${token}`;
    const message = `Change the company for ${leadName} to ${nextCompany}`;
    const proposal = await propose(message, {
      name: 'update_lead',
      arguments: { search: leadName, company: nextCompany },
    });

    expect(proposal).toMatchObject({
      op: 'update',
      entity: 'lead',
      record_id: leadId,
      record_name: leadName,
      before: { company: originalCompany },
      after: { company: nextCompany },
    });
    expect(typeof proposal.id).toBe('string');
    expect(typeof proposal.created_at).toBe('string');
    expect(proposal.expected_updated_at).toBeTruthy();

    const minutes =
      (new Date(proposal.expires_at).getTime() -
        new Date(proposal.created_at).getTime()) /
      60_000;
    expect(minutes).toBeGreaterThan(14.9);
    expect(minutes).toBeLessThan(15.1);

    const lead = await pool.query<{ company: string; notes: string }>(
      'SELECT company, notes FROM leads WHERE id = $1',
      [leadId],
    );
    expect(lead.rows[0]).toEqual({
      company: originalCompany,
      notes: originalNotes,
    });

    const row = await proposalRow(proposal.id);
    expect(row.status).toBe('pending');
    expect(row.prompt).toBe(message);

    const interactions = await pool.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM ai_interactions
       WHERE action_taken = 'proposed' AND related_id = $1`,
      [leadId],
    );
    expect(interactions.rows[0].count).toBe(1);
  });

  it('applies exactly the proposed change, logs it, and confirms idempotently', async () => {
    const nextCompany = `Applied Co ${token}`;
    const proposal = await propose(
      `Change the company for ${leadName} to ${nextCompany}`,
      {
        name: 'update_lead',
        arguments: { search: leadName, company: nextCompany },
      },
    );

    const applied = await confirm(proposal.id);

    expect(applied.status).toBe(200);
    expect(applied.body).toMatchObject({
      already_applied: false,
      proposal: { id: proposal.id, status: 'applied' },
      result: { lead: { id: leadId, company: nextCompany } },
    });
    expect(typeof applied.body.interaction_id).toBe('string');

    const lead = await pool.query<{
      company: string;
      status: string;
      notes: string;
      updated_at: Date;
    }>('SELECT company, status, notes, updated_at FROM leads WHERE id = $1', [
      leadId,
    ]);
    expect(lead.rows[0]).toMatchObject({
      company: nextCompany,
      status: 'qualified',
      notes: originalNotes,
    });

    const logged = await pool.query<{
      kind: string;
      action_taken: string;
      related_type: string;
      related_id: string;
      response: { proposal_id: string };
    }>(
      `SELECT kind, action_taken, related_type, related_id, response
       FROM ai_interactions WHERE id = $1`,
      [applied.body.interaction_id],
    );
    expect(logged.rows[0]).toMatchObject({
      kind: 'agent_action',
      action_taken: 'applied',
      related_type: 'lead',
      related_id: leadId,
      response: { proposal_id: proposal.id },
    });

    const appliedAt = lead.rows[0].updated_at;
    const again = await confirm(proposal.id);

    expect(again.status).toBe(200);
    expect(again.body).toMatchObject({
      already_applied: true,
      proposal: { id: proposal.id, status: 'applied' },
    });

    const afterSecond = await pool.query<{ updated_at: Date }>(
      'SELECT updated_at FROM leads WHERE id = $1',
      [leadId],
    );
    expect(afterSecond.rows[0].updated_at).toEqual(appliedAt);

    const appliedLogs = await pool.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM ai_interactions
       WHERE action_taken = 'applied' AND related_id = $1`,
      [leadId],
    );
    expect(appliedLogs.rows[0].count).toBe(1);
  });

  it('dismisses without mutating, logs the dismissal, and blocks later confirmation', async () => {
    const nextNotes = `Proposed note ${token}`;
    const message = `Update the notes for ${leadName}`;
    const proposal = await propose(message, {
      name: 'update_lead',
      arguments: { search: leadName, notes: nextNotes },
    });

    const dismissed = await dismiss(proposal.id);

    expect(dismissed.status).toBe(200);
    expect(dismissed.body).toMatchObject({
      already_dismissed: false,
      proposal: { id: proposal.id, status: 'dismissed' },
    });

    const lead = await pool.query<{ notes: string }>(
      'SELECT notes FROM leads WHERE id = $1',
      [leadId],
    );
    expect(lead.rows[0].notes).toBe(originalNotes);

    const row = await proposalRow(proposal.id);
    expect(row.status).toBe('dismissed');

    const logged = await pool.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM ai_interactions
       WHERE action_taken = 'dismissed' AND related_id = $1`,
      [leadId],
    );
    expect(logged.rows[0].count).toBe(1);

    const blocked = await confirm(proposal.id);
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('proposal_dismissed');

    const still = await pool.query<{ notes: string }>(
      'SELECT notes FROM leads WHERE id = $1',
      [leadId],
    );
    expect(still.rows[0].notes).toBe(originalNotes);
  });

  it('rejects an expired proposal without mutating', async () => {
    const nextCompany = `Expired Co ${token}`;
    const proposal = await propose(
      `Change the company for ${leadName} to ${nextCompany}`,
      {
        name: 'update_lead',
        arguments: { search: leadName, company: nextCompany },
      },
    );

    await pool.query(
      "UPDATE agent_proposals SET expires_at = now() - interval '1 minute' WHERE id = $1",
      [proposal.id],
    );

    const blocked = await confirm(proposal.id);

    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('proposal_expired');

    const row = await proposalRow(proposal.id);
    expect(row.status).toBe('expired');

    const lead = await pool.query<{ company: string }>(
      'SELECT company FROM leads WHERE id = $1',
      [leadId],
    );
    expect(lead.rows[0].company).not.toBe(nextCompany);
  });

  it('rejects confirmation when the record changed after the proposal', async () => {
    const proposed = `Stale proposed ${token}`;
    const external = `External change ${token}`;
    const proposal = await propose(
      `Change the company for ${leadName} to ${proposed}`,
      {
        name: 'update_lead',
        arguments: { search: leadName, company: proposed },
      },
    );

    const changed = await request(app.getHttpServer())
      .patch(`/leads/${leadId}`)
      .set(as(repToken))
      .send({ company: external });
    expect(changed.status).toBe(200);
    await pool.query(
      "UPDATE leads SET updated_at = now() + interval '1 second' WHERE id = $1",
      [leadId],
    );

    const blocked = await confirm(proposal.id);

    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('proposal_expired');

    const row = await proposalRow(proposal.id);
    expect(row.status).toBe('expired');

    const lead = await pool.query<{ company: string }>(
      'SELECT company FROM leads WHERE id = $1',
      [leadId],
    );
    expect(lead.rows[0].company).toBe(external);
  });

  it('creates a lead only on confirmation and returns the created record', async () => {
    const first = 'Created';
    const last = `Lead${token}`;
    const proposal = await propose(
      `Create a lead named ${first} ${last}`,
      {
        name: 'create_lead',
        arguments: {
          first_name: first,
          last_name: last,
          company: `Created Co ${token}`,
          email: createEmail,
          source: 'web',
          status: 'new',
        },
      },
    );

    expect(proposal).toMatchObject({
      op: 'create',
      entity: 'lead',
      record_id: null,
      before: null,
      after: {
        first_name: first,
        last_name: last,
        company: `Created Co ${token}`,
        email: createEmail,
      },
    });

    const before = await pool.query<{ count: number }>(
      'SELECT count(*)::int AS count FROM leads WHERE email = $1',
      [createEmail],
    );
    expect(before.rows[0].count).toBe(0);

    const applied = await confirm(proposal.id);
    expect(applied.status).toBe(200);
    expect(applied.body.result.lead).toMatchObject({
      first_name: first,
      last_name: last,
      email: createEmail,
    });
    expect(applied.body.proposal.record_id).toBe(applied.body.result.lead.id);

    const after = await pool.query<{ count: number }>(
      'SELECT count(*)::int AS count FROM leads WHERE email = $1',
      [createEmail],
    );
    expect(after.rows[0].count).toBe(1);
  });

  it('moves a deal stage only on confirmation', async () => {
    const proposal = await propose(
      `Move ${dealTitle} to Negotiation`,
      {
        name: 'move_opportunity_stage',
        arguments: { search: dealTitle, stage_name: 'Negotiation' },
      },
    );

    expect(proposal).toMatchObject({
      op: 'move_stage',
      entity: 'opportunity',
      record_id: opportunityId,
      record_name: dealTitle,
      before: { stage: 'Proposal', probability: 55 },
      after: { stage: 'Negotiation', probability: 80 },
    });

    const before = await pool.query<{ stage_id: string }>(
      'SELECT stage_id FROM opportunities WHERE id = $1',
      [opportunityId],
    );
    expect(before.rows[0].stage_id).toBe(proposalStageId);

    const applied = await confirm(proposal.id);
    expect(applied.status).toBe(200);
    expect(applied.body.result.opportunity).toMatchObject({
      stage_id: negotiationStageId,
      stage_name: 'Negotiation',
      probability: 80,
    });

    const after = await pool.query<{ stage_id: string }>(
      'SELECT stage_id FROM opportunities WHERE id = $1',
      [opportunityId],
    );
    expect(after.rows[0].stage_id).toBe(negotiationStageId);
  });

  it('creates an activity only on confirmation', async () => {
    const subject = `Follow up ${token}`;
    const dueAt = new Date(Date.now() + 2 * 86_400_000).toISOString();
    const proposal = await propose(
      `Create a follow-up task for ${leadName}`,
      {
        name: 'create_activity',
        arguments: {
          type: 'task',
          subject,
          due_at: dueAt,
          related_type: 'lead',
          related_id: leadId,
        },
      },
    );

    expect(proposal).toMatchObject({
      op: 'create',
      entity: 'activity',
      record_id: null,
      before: null,
      after: {
        type: 'task',
        subject,
        related: leadName,
      },
    });

    const before = await pool.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM activities
       WHERE related_type = 'lead' AND related_id = $1`,
      [leadId],
    );
    expect(before.rows[0].count).toBe(0);

    const applied = await confirm(proposal.id);
    expect(applied.status).toBe(200);
    expect(applied.body.result.activity).toMatchObject({
      type: 'task',
      subject,
      related_type: 'lead',
      related_id: leadId,
    });
    expect(applied.body.proposal.record_id).toBe(
      applied.body.result.activity.id,
    );

    const after = await pool.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM activities
       WHERE related_type = 'lead' AND related_id = $1`,
      [leadId],
    );
    expect(after.rows[0].count).toBe(1);

    const logged = await pool.query<{ related_type: string; related_id: string }>(
      'SELECT related_type, related_id FROM ai_interactions WHERE id = $1',
      [applied.body.interaction_id],
    );
    expect(logged.rows[0]).toEqual({
      related_type: 'activity',
      related_id: applied.body.result.activity.id,
    });
  });

  it('creates a booking only on confirmation', async () => {
    const digits = token.replace(/\D/g, '');
    const start = new Date(
      Date.now() + (45 + (Number(digits) % 1000)) * 86_400_000,
    );
    start.setUTCHours(15, Number(digits.slice(-2)) % 60, 0, 0);
    const startAt = start.toISOString();
    const proposal = await propose(
      `Book a discovery call for ${leadName}`,
      {
        name: 'create_booking',
        arguments: {
          meeting_type: 'discovery',
          start_at: startAt,
          lead_id: leadId,
        },
      },
    );

    expect(proposal).toMatchObject({
      op: 'create',
      entity: 'booking',
      record_id: null,
      before: null,
      after: {
        meeting_type: 'discovery',
        start_at: startAt,
        lead: leadName,
      },
    });

    const before = await pool.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM bookings
       WHERE lead_id = $1`,
      [leadId],
    );
    expect(before.rows[0].count).toBe(0);

    const applied = await confirm(proposal.id);
    expect(applied.status).toBe(200);
    expect(applied.body.result.booking).toMatchObject({
      meeting_type: 'discovery',
      lead_id: leadId,
      status: 'scheduled',
      source: 'internal',
    });

    const after = await pool.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM bookings
       WHERE lead_id = $1`,
      [leadId],
    );
    expect(after.rows[0].count).toBe(1);
  });

  it('keeps a create proposal pending when applying would create a duplicate lead', async () => {
    const proposal = await propose(
      `Create a duplicate lead for ${leadName}`,
      {
        name: 'create_lead',
        arguments: {
          first_name: 'Duplicate',
          last_name: `Lead${token}`,
          email: `write.${token}@example.com`,
        },
      },
    );

    const blocked = await confirm(proposal.id);

    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('duplicate_lead');

    const row = await proposalRow(proposal.id);
    expect(row.status).toBe('pending');

    const count = await pool.query<{ count: number }>(
      'SELECT count(*)::int AS count FROM leads WHERE email = $1',
      [`write.${token}@example.com`],
    );
    expect(count.rows[0].count).toBe(1);
  });

  it('keeps proposals private to the actor who requested them', async () => {
    const proposal = await propose(
      `Change the company for ${leadName} to Private ${token}`,
      {
        name: 'update_lead',
        arguments: { search: leadName, company: `Private ${token}` },
      },
    );

    const other = await confirm(proposal.id, managerToken);
    expect(other.status).toBe(404);
    expect(other.body.error.code).toBe('not_found');

    const row = await proposalRow(proposal.id);
    expect(row.status).toBe('pending');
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
