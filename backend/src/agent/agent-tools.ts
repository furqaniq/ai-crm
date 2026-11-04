import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { LeadsService } from '../leads/leads.service';
import { OpportunitiesService } from '../opportunities/opportunities.service';
import { Actor } from '../policy/policy';

export interface ToolDefinition {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
  read_only: boolean;
}

export interface ToolExecution {
  input: Record<string, unknown>;
  data: unknown;
}

export interface CrmTool extends ToolDefinition {
  execute(actor: Actor, input: Record<string, unknown>): Promise<ToolExecution>;
}

const ENTITY_TARGET_SCHEMA = {
  type: 'object',
  properties: {
    entity: {
      type: 'string',
      enum: ['lead', 'opportunity'],
      description: 'Whether the named record is a lead or an opportunity',
    },
    id: { type: 'string', description: 'Record UUID when already known' },
    search: {
      type: 'string',
      description: 'Distinctive name, company, or deal title from the prompt',
    },
  },
  required: ['entity'],
  additionalProperties: false,
};

const TARGET_SCHEMA = {
  type: 'object',
  properties: {
    id: { type: 'string', description: 'Record UUID when already known' },
    search: {
      type: 'string',
      description: 'Distinctive name, company, or deal title from the prompt',
    },
  },
  additionalProperties: false,
};

const LIST_SCHEMA = {
  type: 'object',
  properties: {
    search: { type: 'string', description: 'Free-text search' },
    owner: {
      type: 'string',
      description: 'Owner user id, "me", or "unassigned"',
    },
    limit: {
      type: 'integer',
      minimum: 1,
      maximum: 20,
      description: 'Maximum records to return',
    },
  },
  additionalProperties: false,
};

@Injectable()
export class AgentToolsService {
  constructor(
    private readonly leads: LeadsService,
    private readonly opportunities: OpportunitiesService,
    private readonly db: DatabaseService,
  ) {}

  catalog(): ToolDefinition[] {
    return this.tools().map(
      ({ name, description, input_schema, read_only }) => ({
        name,
        description,
        input_schema,
        read_only,
      }),
    );
  }

  get(name: string): CrmTool | undefined {
    return this.tools().find((tool) => tool.name === name);
  }

  private tools(): CrmTool[] {
    return [
      {
        name: 'list_leads',
        description:
          'Search and list CRM leads visible to the current user. Use for questions about leads, prospects, lead status, ownership, or follow-up gaps.',
        read_only: true,
        input_schema: {
          ...LIST_SCHEMA,
          properties: {
            ...LIST_SCHEMA.properties,
            status: {
              type: 'string',
              enum: [
                'new',
                'contacted',
                'qualified',
                'converted',
                'unqualified',
              ],
            },
            source: {
              type: 'string',
              enum: ['web', 'referral', 'outbound', 'import', 'api', 'manual'],
            },
            tags: { type: 'string', description: 'Comma-separated tags' },
            sort: {
              type: 'string',
              enum: ['created_at', 'updated_at', 'score', 'name', 'company'],
            },
            order: { type: 'string', enum: ['asc', 'desc'] },
          },
        },
        execute: async (actor, input) => {
          const query = pick(input, [
            'status',
            'source',
            'owner',
            'search',
            'tags',
            'sort',
            'order',
          ]);
          const limit = toolLimit(input.limit);
          const result = await this.leads.list(actor, {
            ...query,
            limit: String(limit),
          });
          const activity = await this.lastActivity(
            'lead',
            result.items.map((lead) => lead.id),
          );

          return {
            input: { ...query, limit },
            data: {
              total: result.total,
              returned: result.items.length,
              leads: result.items.map((lead) =>
                projectLead(lead, activity.get(lead.id) ?? null),
              ),
            },
          };
        },
      },
      {
        name: 'get_lead',
        description:
          'Get one lead by id with its recent history. Use when the question names a specific lead or follows up on a previous result.',
        read_only: true,
        input_schema: {
          type: 'object',
          properties: {
            id: { type: 'string', description: 'Lead UUID' },
          },
          required: ['id'],
          additionalProperties: false,
        },
        execute: async (actor, input) => {
          const id = requiredId(input.id);
          const result = await this.leads.detail(actor, id);

          return {
            input: { id },
            data: {
              lead: projectLead(result.lead),
              timeline: result.timeline.slice(0, 10),
            },
          };
        },
      },
      {
        name: 'list_opportunities',
        description:
          'Search and list CRM deals visible to the current user. Use for pipeline, stage, revenue, risk, or deal questions.',
        read_only: true,
        input_schema: {
          ...LIST_SCHEMA,
          properties: {
            ...LIST_SCHEMA.properties,
            status: { type: 'string', enum: ['open', 'won', 'lost'] },
            pipeline_id: { type: 'string' },
            stage_id: { type: 'string' },
          },
        },
        execute: async (actor, input) => {
          const query = pick(input, [
            'status',
            'owner',
            'search',
            'pipeline_id',
            'stage_id',
          ]);
          const limit = toolLimit(input.limit);
          const result = await this.opportunities.list(actor, {
            ...query,
            limit: String(limit),
          });
          const activity = await this.lastActivity(
            'opportunity',
            result.items.map((opportunity) => opportunity.id),
          );

          return {
            input: { ...query, limit },
            data: {
              total: result.total,
              returned: result.items.length,
              opportunities: result.items.map((opportunity) =>
                projectOpportunity(
                  opportunity,
                  activity.get(opportunity.id) ?? null,
                ),
              ),
            },
          };
        },
      },
      {
        name: 'get_opportunity',
        description:
          'Get one opportunity by id with its value, stage, owner, and linked lead.',
        read_only: true,
        input_schema: {
          type: 'object',
          properties: {
            id: { type: 'string', description: 'Opportunity UUID' },
          },
          required: ['id'],
          additionalProperties: false,
        },
        execute: async (actor, input) => {
          const id = requiredId(input.id);
          const result = await this.opportunities.detail(actor, id);

          return {
            input: { id },
            data: { opportunity: projectOpportunity(result.opportunity) },
          };
        },
      },
      {
        name: 'summarize_record',
        description:
          'Load a named lead or opportunity with its notes, activities, and linked records so the user can be brought up to speed. Use for summarize, summary, brief me, or catch-me-up requests.',
        read_only: true,
        input_schema: ENTITY_TARGET_SCHEMA,
        execute: async (actor, input) => {
          const entity = requiredEntity(input.entity);
          const target = capabilityInput(entity, input);
          const record = await this.loadCapabilityRecord(actor, entity, target);

          return {
            input: target,
            data: {
              capability: 'summary',
              record_type: entity,
              record_name: record.name,
              record: record.data,
              context: await this.contextFor(entity, record.id),
            },
          };
        },
      },
      {
        name: 'draft_followup',
        description:
          'Load a named lead or opportunity and its recent context so the user can review a drafted follow-up email or message. This never sends or saves a draft.',
        read_only: true,
        input_schema: ENTITY_TARGET_SCHEMA,
        execute: async (actor, input) => {
          const entity = requiredEntity(input.entity);
          const target = capabilityInput(entity, input);
          const record = await this.loadCapabilityRecord(actor, entity, target);

          return {
            input: target,
            data: {
              capability: 'draft',
              record_type: entity,
              record_name: record.name,
              record: record.data,
              context: await this.contextFor(entity, record.id),
            },
          };
        },
      },
      {
        name: 'next_best_action',
        description:
          'Load a named opportunity with its stage, value, probability, close date, and recent activity so the agent can recommend one concrete next step. Use for next-best-action or what-should-I-do-next deal requests.',
        read_only: true,
        input_schema: TARGET_SCHEMA,
        execute: async (actor, input) => {
          const target = capabilityInput('opportunity', input);
          const record = await this.loadCapabilityRecord(
            actor,
            'opportunity',
            target,
          );

          return {
            input: target,
            data: {
              capability: 'next_action',
              record_type: 'opportunity',
              record_name: record.name,
              record: record.data,
              context: await this.contextFor('opportunity', record.id),
            },
          };
        },
      },
      {
        name: 'explain_lead_score',
        description:
          'Load a named lead and the deterministic scoring factors behind its score. Use when the user asks why a lead has its score or wants the score explained.',
        read_only: true,
        input_schema: TARGET_SCHEMA,
        execute: async (actor, input) => {
          const target = capabilityInput('lead', input);
          const resolved = await this.resolveLead(actor, target);
          const scored = await this.leads.scorePreview(
            actor,
            resolved.lead.id,
          );
          const record = projectLead(scored.lead);

          return {
            input: target,
            data: {
              capability: 'score_explanation',
              record_type: 'lead',
              record_name: record.name,
              record,
              score: scored.score,
              context: await this.contextFor('lead', record.id),
            },
          };
        },
      },
    ];
  }

  private async loadCapabilityRecord(
    actor: Actor,
    entity: 'lead' | 'opportunity',
    target: Record<string, unknown>,
  ): Promise<{
    id: string;
    name: string;
    data: ReturnType<typeof projectLead> | ReturnType<typeof projectOpportunity>;
  }> {
    if (entity === 'lead') {
      const resolved = await this.resolveLead(actor, target);
      const data = projectLead(resolved.lead);

      return { id: resolved.lead.id, name: data.name, data };
    }

    const resolved = await this.resolveOpportunity(actor, target);
    const data = projectOpportunity(resolved.opportunity);

    return { id: resolved.opportunity.id, name: data.title, data };
  }

  private async resolveLead(
    actor: Actor,
    target: Record<string, unknown>,
  ): Promise<Awaited<ReturnType<LeadsService['detail']>>> {
    const id = optionalId(target.id);

    if (id) {
      return this.leads.detail(actor, id);
    }

    const search = targetSearch(target.search);
    const list = await this.leads.list(actor, {
      search,
      limit: '5',
    });

    if (list.total === 0 || list.items.length === 0) {
      throw new Error(`No lead matched "${search}"`);
    }

    if (list.total > 1) {
      throw new Error(
        `More than one lead matched "${search}"; ask the user to be more specific`,
      );
    }

    return this.leads.detail(actor, list.items[0].id);
  }

  private async resolveOpportunity(
    actor: Actor,
    target: Record<string, unknown>,
  ): Promise<Awaited<ReturnType<OpportunitiesService['detail']>>> {
    const id = optionalId(target.id);

    if (id) {
      return this.opportunities.detail(actor, id);
    }

    const search = targetSearch(target.search);
    const list = await this.opportunities.list(actor, {
      search,
      limit: '5',
    });

    if (list.total === 0 || list.items.length === 0) {
      throw new Error(`No opportunity matched "${search}"`);
    }

    if (list.total > 1) {
      throw new Error(
        `More than one opportunity matched "${search}"; ask the user to be more specific`,
      );
    }

    return this.opportunities.detail(actor, list.items[0].id);
  }

  private async contextFor(
    relatedType: 'lead' | 'opportunity',
    id: string,
  ): Promise<Record<string, unknown>> {
    const [activities, notes] = await Promise.all([
      this.db.query<{
        type: string;
        subject: string;
        notes: string | null;
        due_at: Date | null;
        completed_at: Date | null;
        created_at: Date;
      }>(
        `SELECT type, subject, notes, due_at, completed_at, created_at
         FROM activities
         WHERE related_type = $1 AND related_id = $2
         ORDER BY created_at DESC, id DESC
         LIMIT 8`,
        [relatedType, id],
      ),
      this.db.query<{ body: string; created_at: Date }>(
        `SELECT body, created_at
         FROM notes
         WHERE related_type = $1 AND related_id = $2
         ORDER BY created_at DESC, id DESC
         LIMIT 8`,
        [relatedType, id],
      ),
    ]);
    const context: Record<string, unknown> = {
      activities: activities.rows,
      notes: notes.rows,
    };

    if (relatedType === 'lead') {
      const linked = await this.db.query<{
        id: string;
        title: string;
        value: string;
        currency: string;
        probability: number;
        status: string;
        expected_close_date: string | null;
        stage_name: string;
        pipeline_name: string;
      }>(
        `SELECT o.id, o.title, o.value, o.currency, o.probability, o.status,
                o.expected_close_date::text AS expected_close_date,
                s.name AS stage_name, p.name AS pipeline_name
         FROM opportunities o
         JOIN stages s ON s.id = o.stage_id
         JOIN pipelines p ON p.id = o.pipeline_id
         WHERE o.lead_id = $1
         ORDER BY o.created_at DESC, o.id DESC
         LIMIT 5`,
        [id],
      );
      context.opportunities = linked.rows;
    }

    return context;
  }

  private async lastActivity(
    relatedType: 'lead' | 'opportunity',
    ids: string[],
  ): Promise<Map<string, Date | null>> {
    if (ids.length === 0) {
      return new Map();
    }

    const rows = await this.db.query<{
      related_id: string;
      last_activity_at: Date | null;
    }>(
      `SELECT related_id, max(created_at) AS last_activity_at
       FROM activities
       WHERE related_type = $1 AND related_id = ANY($2::uuid[])
       GROUP BY related_id`,
      [relatedType, ids],
    );

    return new Map(
      rows.rows.map((row) => [row.related_id, row.last_activity_at]),
    );
  }
}

export function projectLead(lead: {
  id: string;
  first_name: string;
  last_name: string;
  company: string | null;
  email: string | null;
  phone: string | null;
  source: string;
  status: string;
  tags: string[];
  score: number | null;
  notes?: string | null;
  created_at: Date;
  updated_at: Date;
  owner?: { id: string; name: string; email: string } | null;
}, lastActivityAt: Date | null = null) {
  return {
    id: lead.id,
    name: `${lead.first_name} ${lead.last_name}`,
    company: lead.company,
    email: lead.email,
    phone: lead.phone,
    source: lead.source,
    status: lead.status,
    tags: lead.tags,
    score: lead.score,
    notes: lead.notes ?? null,
    owner: lead.owner
      ? { id: lead.owner.id, name: lead.owner.name }
      : null,
    last_activity_at: lastActivityAt,
    created_at: lead.created_at,
    updated_at: lead.updated_at,
  };
}

export function projectOpportunity(opportunity: {
  id: string;
  title: string;
  value: number;
  currency: string;
  probability: number;
  expected_close_date: string | null;
  status: string;
  lost_reason: string | null;
  pipeline_name: string;
  stage_name: string;
  owner?: { id: string; name: string; email: string } | null;
  lead?: {
    id: string;
    first_name: string;
    last_name: string;
    company: string | null;
    score?: number | null;
  } | null;
  created_at: Date;
  updated_at: Date;
}, lastActivityAt: Date | null = null) {
  return {
    id: opportunity.id,
    title: opportunity.title,
    value: opportunity.value,
    currency: opportunity.currency,
    probability: opportunity.probability,
    expected_close_date: opportunity.expected_close_date,
    status: opportunity.status,
    lost_reason: opportunity.lost_reason,
    pipeline: opportunity.pipeline_name,
    stage: opportunity.stage_name,
    owner: opportunity.owner
      ? { id: opportunity.owner.id, name: opportunity.owner.name }
      : null,
    lead: opportunity.lead
      ? {
          id: opportunity.lead.id,
          name: `${opportunity.lead.first_name} ${opportunity.lead.last_name}`,
          company: opportunity.lead.company,
          score: opportunity.lead.score ?? null,
        }
      : null,
    last_activity_at: lastActivityAt,
    created_at: opportunity.created_at,
    updated_at: opportunity.updated_at,
  };
}

function pick(
  input: Record<string, unknown>,
  keys: string[],
): Record<string, unknown> {
  const result: Record<string, unknown> = {};

  for (const key of keys) {
    const value = input[key];

    if (
      typeof value === 'string' ||
      typeof value === 'number' ||
      typeof value === 'boolean'
    ) {
      result[key] = value;
    }
  }

  return result;
}

function requiredEntity(value: unknown): 'lead' | 'opportunity' {
  if (value !== 'lead' && value !== 'opportunity') {
    throw new Error('Choose a lead or opportunity');
  }

  return value;
}

function capabilityInput(
  entity: 'lead' | 'opportunity',
  input: Record<string, unknown>,
): Record<string, unknown> {
  const id = optionalId(input.id);

  if (id) {
    return { entity, id };
  }

  return { entity, search: targetSearch(input.search) };
}

function optionalId(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function targetSearch(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error('A record name or id is required');
  }

  return value.trim();
}

function toolLimit(value: unknown): number {
  return Math.min(20, Math.max(1, Math.trunc(Number(value) || 10)));
}

function requiredId(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error('A record id is required');
  }

  return value.trim();
}
