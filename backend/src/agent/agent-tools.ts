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
    ];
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

function toolLimit(value: unknown): number {
  return Math.min(20, Math.max(1, Math.trunc(Number(value) || 10)));
}

function requiredId(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error('A record id is required');
  }

  return value.trim();
}
