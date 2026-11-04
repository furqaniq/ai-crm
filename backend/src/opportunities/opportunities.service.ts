import { Injectable } from '@nestjs/common';
import { ApiError, ErrorFields } from '../common/api-error';
import { DatabaseService } from '../database/database.service';
import { Actor, authorize, canViewRecord } from '../policy/policy';
import { SettingsService } from '../settings/settings.service';

export interface OpportunityOwner {
  id: string;
  name: string;
  email: string;
  role: string;
}

export interface OpportunityLead {
  id: string;
  first_name: string;
  last_name: string;
  company: string | null;
  score: number | null;
}

export interface Opportunity {
  id: string;
  lead_id: string | null;
  pipeline_id: string;
  stage_id: string;
  title: string;
  value: number;
  currency: string;
  probability: number;
  probability_overridden: boolean;
  expected_close_date: string | null;
  owner_id: string | null;
  status: string;
  lost_reason: string | null;
  won_at: Date | null;
  lost_at: Date | null;
  created_at: Date;
  updated_at: Date;
  pipeline_name: string;
  stage_name: string;
  stage_position: number;
  lead_score: number | null;
  owner: OpportunityOwner | null;
  lead: OpportunityLead | null;
}

interface OpportunityRow
  extends Omit<Opportunity, 'value' | 'owner' | 'lead'> {
  value: string;
  owner_name: string | null;
  owner_email: string | null;
  owner_role: string | null;
  lead_first_name: string | null;
  lead_last_name: string | null;
  lead_company: string | null;
}

interface StageRow {
  id: string;
  pipeline_id: string;
  name: string;
  position: number;
  probability: number;
}

interface PipelineRow {
  id: string;
  name: string;
  is_default: boolean;
}

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATUSES = new Set(['open', 'won', 'lost']);
const CLOSED_FIELDS = [
  'stage_id',
  'pipeline_id',
  'value',
  'expected_close_date',
  'probability',
] as const;

const SELECT = `
  SELECT o.id, o.lead_id, o.pipeline_id, o.stage_id, o.title,
         o.value, o.currency, o.probability, o.probability_overridden,
         o.expected_close_date::text AS expected_close_date,
         o.owner_id, o.status, o.lost_reason, o.won_at, o.lost_at,
         o.created_at, o.updated_at,
         p.name AS pipeline_name,
         s.name AS stage_name, s.position AS stage_position,
         u.name AS owner_name, u.email AS owner_email, u.role AS owner_role,
         l.first_name AS lead_first_name, l.last_name AS lead_last_name,
         l.company AS lead_company, l.score AS lead_score
  FROM opportunities o
  JOIN pipelines p ON p.id = o.pipeline_id
  JOIN stages s ON s.id = o.stage_id
  LEFT JOIN users u ON u.id = o.owner_id
  LEFT JOIN leads l ON l.id = o.lead_id
`;

@Injectable()
export class OpportunitiesService {
  constructor(
    private readonly db: DatabaseService,
    private readonly settings: SettingsService,
  ) {}

  async list(actor: Actor, query: Record<string, unknown> = {}) {
    const fields: ErrorFields = {};
    const conditions: string[] = [];
    const values: unknown[] = [];

    const pipelineId = one(query.pipeline_id)?.trim();
    if (pipelineId) {
      if (UUID.test(pipelineId)) {
        values.push(pipelineId);
        conditions.push(`o.pipeline_id = $${values.length}`);
      } else {
        fields.pipeline_id = 'Pipeline must be a valid id';
      }
    }

    const stageId = one(query.stage_id)?.trim();
    if (stageId) {
      if (UUID.test(stageId)) {
        values.push(stageId);
        conditions.push(`o.stage_id = $${values.length}`);
      } else {
        fields.stage_id = 'Stage must be a valid id';
      }
    }

    const status = one(query.status)?.trim();
    if (status) {
      if (STATUSES.has(status)) {
        values.push(status);
        conditions.push(`o.status = $${values.length}`);
      } else {
        fields.status = 'Status must be open, won, or lost';
      }
    }

    if (actor.role === 'rep') {
      values.push(actor.id);
      conditions.push(`o.owner_id = $${values.length}`);
    } else {
      const owner = one(query.owner)?.trim();
      if (owner) {
        if (owner === 'me') {
          values.push(actor.id);
          conditions.push(`o.owner_id = $${values.length}`);
        } else if (owner === 'unassigned') {
          conditions.push('o.owner_id IS NULL');
        } else if (UUID.test(owner)) {
          values.push(owner);
          conditions.push(`o.owner_id = $${values.length}`);
        } else {
          fields.owner = 'Owner must be a user id, me, or unassigned';
        }
      }
    }

    const search = one(query.search)?.trim();
    if (search) {
      values.push(`%${search}%`);
      conditions.push(`o.title ILIKE $${values.length}`);
    }

    if (Object.keys(fields).length > 0) {
      throw new ApiError(400, 'validation_error', 'Validation failed', fields);
    }

    const limit = clamp(Math.trunc(Number(one(query.limit)) || 25), 1, 100);
    const offset = Math.max(0, Math.trunc(Number(one(query.offset)) || 0));
    const where = conditions.length
      ? `WHERE ${conditions.join(' AND ')}`
      : '';

    const [rows, total] = await Promise.all([
      this.db.query<OpportunityRow>(
        `${SELECT}
         ${where}
         ORDER BY s.position ASC, o.updated_at DESC, o.id DESC
         LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
        [...values, limit, offset],
      ),
      this.db.query<{ count: number }>(
        `SELECT count(*)::int AS count FROM opportunities o ${where}`,
        values,
      ),
    ]);

    return {
      items: rows.rows.map(toOpportunity),
      total: total.rows[0].count,
      limit,
      offset,
    };
  }

  async owners(actor: Actor) {
    const result =
      actor.role === 'rep'
        ? await this.db.query<OpportunityOwner>(
            `SELECT id, name, email, role FROM users
             WHERE id = $1 AND is_active = true`,
            [actor.id],
          )
        : await this.db.query<OpportunityOwner>(
            `SELECT id, name, email, role FROM users
             WHERE is_active = true
             ORDER BY name ASC`,
          );

    return { items: result.rows };
  }

  async detail(actor: Actor, id: string) {
    const row = await this.findRow(id);

    if (
      !row ||
      !canViewRecord(actor, { type: 'opportunity', ownerId: row.owner_id })
    ) {
      throw notFound();
    }

    return { opportunity: toOpportunity(row) };
  }

  async create(actor: Actor, body: Record<string, unknown>) {
    const fields: ErrorFields = {};
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const settings = await this.settings.get();
    const value = moneyField(body.value, fields);
    const expectedCloseDate = dateField(
      body.expected_close_date,
      fields,
      'expected_close_date',
    );
    const ownerId = await this.ownerField(
      actor,
      body.owner_id,
      true,
      actor.id,
      fields,
    );

    if (!title) {
      fields.title = 'Title is required';
    }

    if ('status' in body && body.status !== 'open') {
      fields.status = 'New opportunities start open';
    }

    let currency = settings.currency;

    if ('currency' in body) {
      const supplied =
        typeof body.currency === 'string'
          ? body.currency.trim().toUpperCase()
          : '';

      if (!/^[A-Z]{3}$/.test(supplied)) {
        fields.currency = 'Currency must be a 3-letter code';
      } else if (supplied !== settings.currency) {
        fields.currency = `Opportunities use the organization currency (${settings.currency})`;
      } else {
        currency = supplied;
      }
    }

    let probability: number | undefined;

    if ('probability' in body) {
      if (!validProbability(body.probability)) {
        fields.probability = 'Probability must be an integer from 0 to 100';
      } else {
        probability = body.probability as number;
      }
    }

    const resolution = await this.resolveStage(body, fields);
    const stage = resolution.stage;

    if (probability === undefined && stage) {
      probability = stage.probability;
    }

    if (Object.keys(fields).length > 0) {
      throw new ApiError(400, 'validation_error', 'Validation failed', fields);
    }

    if (!stage) {
      throw new ApiError(
        409,
        'pipeline_required',
        'Create a pipeline with at least one stage before adding opportunities',
      );
    }

    const result = await this.db.query<{ id: string }>(
      `INSERT INTO opportunities (
         pipeline_id, stage_id, title, value, currency, probability,
         probability_overridden, expected_close_date, owner_id
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING id`,
      [
        stage.pipeline_id,
        stage.id,
        title,
        value ?? 0,
        currency,
        probability ?? stage.probability,
        'probability' in body,
        expectedCloseDate ?? null,
        ownerId,
      ],
    );

    return this.detail(actor, result.rows[0].id);
  }

  async update(actor: Actor, id: string, body: Record<string, unknown>) {
    const row = await this.findRow(id);

    if (
      !row ||
      !canViewRecord(actor, { type: 'opportunity', ownerId: row.owner_id }) ||
      !authorize(actor, 'update', {
        type: 'opportunity',
        ownerId: row.owner_id,
      })
    ) {
      throw notFound();
    }

    if (row.status !== 'open') {
      if (CLOSED_FIELDS.some((field) => field in body)) {
        throw new ApiError(
          409,
          'closed_opportunity',
          'Won and lost opportunities are read-only for stage, value, probability, and close date',
        );
      }
    }

    const fields: ErrorFields = {};
    const changes: Record<string, unknown> = {};

    if ('title' in body) {
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      if (!title) {
        fields.title = 'Title is required';
      } else {
        changes.title = title;
      }
    }

    if ('value' in body && row.status === 'open') {
      const value = moneyField(body.value, fields);
      if (value !== undefined) {
        changes.value = value;
      }
    }

    if ('expected_close_date' in body && row.status === 'open') {
      changes.expected_close_date = dateField(
        body.expected_close_date,
        fields,
        'expected_close_date',
      );
    }

    if ('probability' in body && row.status === 'open') {
      if (!validProbability(body.probability)) {
        fields.probability = 'Probability must be an integer from 0 to 100';
      } else {
        changes.probability = body.probability;
        changes.probability_overridden = true;
      }
    }

    if ('pipeline_id' in body) {
      const pipelineId =
        typeof body.pipeline_id === 'string' ? body.pipeline_id : '';
      if (!UUID.test(pipelineId) || pipelineId !== row.pipeline_id) {
        fields.pipeline_id = 'Pipeline cannot be changed after creation';
      }
    }

    if ('stage_id' in body && row.status === 'open') {
      const stageId =
        typeof body.stage_id === 'string' ? body.stage_id : '';

      if (!UUID.test(stageId)) {
        fields.stage_id = 'Stage must be a valid id';
      } else {
        const stage = await this.findStage(stageId);

        if (!stage || stage.pipeline_id !== row.pipeline_id) {
          fields.stage_id = 'Stage must belong to this opportunity’s pipeline';
        } else {
          changes.stage_id = stage.id;

          if (!('probability' in body) && !row.probability_overridden) {
            changes.probability = stage.probability;
          }
        }
      }
    }

    if ('status' in body) {
      fields.status = 'Use the win or lose actions to close an opportunity';
    }

    if ('lost_reason' in body) {
      fields.lost_reason = 'Use the lose action to record a lost reason';
    }

    if ('currency' in body) {
      fields.currency = 'Currency follows the organization settings';
    }

    if ('owner_id' in body) {
      changes.owner_id = await this.ownerField(
        actor,
        body.owner_id,
        false,
        row.owner_id,
        fields,
      );
    }

    if (Object.keys(fields).length > 0) {
      throw new ApiError(400, 'validation_error', 'Validation failed', fields);
    }

    if (Object.keys(changes).length === 0) {
      return this.detail(actor, id);
    }

    const sets: string[] = [];
    const values: unknown[] = [];

    for (const [column, value] of Object.entries(changes)) {
      values.push(value);
      sets.push(`${column} = $${values.length}`);
    }

    sets.push('updated_at = now()');
    values.push(id);

    await this.db.query(
      `UPDATE opportunities SET ${sets.join(', ')} WHERE id = $${values.length}`,
      values,
    );

    return this.detail(actor, id);
  }

  async moveStage(actor: Actor, id: string, body: Record<string, unknown>) {
    if (!('stage_id' in body)) {
      throw new ApiError(400, 'validation_error', 'Validation failed', {
        stage_id: 'Stage is required',
      });
    }

    return this.update(actor, id, { stage_id: body.stage_id });
  }

  async win(actor: Actor, id: string) {
    await this.findOpenForUpdate(actor, id);

    await this.db.query(
      `UPDATE opportunities
       SET status = 'won', won_at = now(), lost_at = NULL,
           lost_reason = NULL, updated_at = now()
       WHERE id = $1`,
      [id],
    );

    return this.detail(actor, id);
  }

  async lose(actor: Actor, id: string, body: Record<string, unknown>) {
    await this.findOpenForUpdate(actor, id);

    const fields: ErrorFields = {};
    const reason =
      typeof body.lost_reason === 'string' ? body.lost_reason.trim() : '';

    if (!reason) {
      fields.lost_reason = 'A lost reason is required';
    } else if (reason.length > 500) {
      fields.lost_reason = 'Lost reason must be 500 characters or fewer';
    }

    if (Object.keys(fields).length > 0) {
      throw new ApiError(400, 'validation_error', 'Validation failed', fields);
    }

    await this.db.query(
      `UPDATE opportunities
       SET status = 'lost', lost_reason = $2, lost_at = now(),
           won_at = NULL, updated_at = now()
       WHERE id = $1`,
      [id, reason],
    );

    return this.detail(actor, id);
  }

  private async findOpenForUpdate(
    actor: Actor,
    id: string,
  ): Promise<OpportunityRow> {
    const row = await this.findRow(id);

    if (
      !row ||
      !canViewRecord(actor, { type: 'opportunity', ownerId: row.owner_id }) ||
      !authorize(actor, 'update', {
        type: 'opportunity',
        ownerId: row.owner_id,
      })
    ) {
      throw notFound();
    }

    if (row.status !== 'open') {
      throw new ApiError(
        409,
        'invalid_status',
        'Only open opportunities can be won or lost',
      );
    }

    return row;
  }

  private async resolveStage(
    body: Record<string, unknown>,
    fields: ErrorFields,
  ): Promise<{ stage: StageRow | null; pipeline: PipelineRow | null }> {
    let stage: StageRow | null = null;
    let pipeline: PipelineRow | null = null;

    if ('stage_id' in body) {
      const stageId =
        typeof body.stage_id === 'string' ? body.stage_id : '';

      if (!UUID.test(stageId)) {
        fields.stage_id = 'Stage must be a valid id';
      } else {
        stage = await this.findStage(stageId);

        if (!stage) {
          fields.stage_id = 'Stage not found';
        }
      }
    }

    if ('pipeline_id' in body) {
      const pipelineId =
        typeof body.pipeline_id === 'string' ? body.pipeline_id : '';

      if (!UUID.test(pipelineId)) {
        fields.pipeline_id = 'Pipeline must be a valid id';
      } else {
        pipeline = await this.findPipeline(pipelineId);

        if (!pipeline) {
          fields.pipeline_id = 'Pipeline not found';
        }
      }
    }

    if (stage && pipeline && stage.pipeline_id !== pipeline.id) {
      fields.stage_id = 'Stage must belong to the selected pipeline';
      return { stage: null, pipeline };
    }

    if (stage) {
      return { stage, pipeline };
    }

    if (pipeline) {
      const first = await this.firstStage(pipeline.id);
      return { stage: first, pipeline };
    }

    const fallback = await this.firstStage();

    if (!fallback) {
      return { stage: null, pipeline: null };
    }

    return { stage: fallback, pipeline: null };
  }

  private async findRow(id: string): Promise<OpportunityRow | null> {
    if (!UUID.test(id)) {
      return null;
    }

    const result = await this.db.query<OpportunityRow>(
      `${SELECT} WHERE o.id = $1`,
      [id],
    );

    return result.rows[0] ?? null;
  }

  private async findStage(id: string): Promise<StageRow | null> {
    if (!UUID.test(id)) {
      return null;
    }

    const result = await this.db.query<StageRow>(
      'SELECT id, pipeline_id, name, position, probability FROM stages WHERE id = $1',
      [id],
    );

    return result.rows[0] ?? null;
  }

  private async findPipeline(id: string): Promise<PipelineRow | null> {
    if (!UUID.test(id)) {
      return null;
    }

    const result = await this.db.query<PipelineRow>(
      'SELECT id, name, is_default FROM pipelines WHERE id = $1',
      [id],
    );

    return result.rows[0] ?? null;
  }

  private async firstStage(pipelineId?: string): Promise<StageRow | null> {
    const result = pipelineId
      ? await this.db.query<StageRow>(
          `SELECT id, pipeline_id, name, position, probability
           FROM stages
           WHERE pipeline_id = $1
           ORDER BY position ASC
           LIMIT 1`,
          [pipelineId],
        )
      : await this.db.query<StageRow>(
          `SELECT s.id, s.pipeline_id, s.name, s.position, s.probability
           FROM stages s
           JOIN pipelines p ON p.id = s.pipeline_id
           WHERE p.is_default = true
           ORDER BY s.position ASC
           LIMIT 1`,
        );

    return result.rows[0] ?? null;
  }

  private async ownerField(
    actor: Actor,
    value: unknown,
    defaultToActor: boolean,
    fallback: string | null,
    fields: ErrorFields,
  ): Promise<string | null> {
    let ownerId: string | null;

    if (value === undefined) {
      ownerId = defaultToActor ? actor.id : fallback;
    } else if (value === null) {
      ownerId = null;
    } else if (typeof value === 'string' && UUID.test(value)) {
      ownerId = value;
    } else {
      fields.owner_id = 'Owner must be a valid user';
      return null;
    }

    if (actor.role === 'rep' && ownerId !== actor.id) {
      throw new ApiError(
        403,
        'forbidden',
        'Sales reps can only assign opportunities to themselves',
      );
    }

    if (ownerId && UUID.test(ownerId)) {
      const owner = await this.db.query(
        'SELECT 1 FROM users WHERE id = $1 AND is_active = true',
        [ownerId],
      );

      if (!owner.rowCount) {
        fields.owner_id = 'Owner not found';
      }
    }

    return ownerId;
  }
}

function toOpportunity(row: OpportunityRow): Opportunity {
  return {
    id: row.id,
    lead_id: row.lead_id,
    pipeline_id: row.pipeline_id,
    stage_id: row.stage_id,
    title: row.title,
    value: Number(row.value),
    currency: row.currency,
    probability: row.probability,
    probability_overridden: row.probability_overridden,
    expected_close_date: row.expected_close_date,
    owner_id: row.owner_id,
    status: row.status,
    lost_reason: row.lost_reason,
    won_at: row.won_at,
    lost_at: row.lost_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
    pipeline_name: row.pipeline_name,
    stage_name: row.stage_name,
    stage_position: row.stage_position,
    lead_score: row.lead_score,
    owner:
      row.owner_id && row.owner_name
        ? {
            id: row.owner_id,
            name: row.owner_name,
            email: row.owner_email ?? '',
            role: row.owner_role ?? '',
          }
        : null,
    lead:
      row.lead_id && row.lead_first_name && row.lead_last_name
        ? {
            id: row.lead_id,
            first_name: row.lead_first_name,
            last_name: row.lead_last_name,
            company: row.lead_company,
            score: row.lead_score,
          }
        : null,
  };
}

function one(value: unknown): string | undefined {
  if (Array.isArray(value)) {
    return typeof value[0] === 'string' ? value[0] : undefined;
  }
  return typeof value === 'string' ? value : undefined;
}

function validProbability(value: unknown): boolean {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= 100
  );
}

function moneyField(value: unknown, fields: ErrorFields): number | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < 0 ||
    value > 999_999_999_999.99
  ) {
    fields.value = 'Value must be a number of zero or more';
    return undefined;
  }

  return value;
}

function dateField(
  value: unknown,
  fields: ErrorFields,
  key: string,
): string | null {
  if (value === undefined || value === null || value === '') {
    return null;
  }

  if (typeof value !== 'string') {
    fields[key] = 'Expected close date must be YYYY-MM-DD';
    return null;
  }

  const date = value.trim();
  const parsed = new Date(`${date}T00:00:00.000Z`);

  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== date
  ) {
    fields[key] = 'Expected close date must be a valid date';
    return null;
  }

  if (date < new Date().toISOString().slice(0, 10)) {
    fields[key] = 'Expected close date cannot be in the past';
    return null;
  }

  return date;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function notFound(): ApiError {
  return new ApiError(404, 'not_found', 'Opportunity not found');
}
