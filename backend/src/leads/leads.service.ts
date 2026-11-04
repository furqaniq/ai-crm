import { Injectable } from '@nestjs/common';
import { ApiError, ErrorFields } from '../common/api-error';
import { DatabaseService } from '../database/database.service';
import { OpportunitiesService } from '../opportunities/opportunities.service';
import { Actor, authorize, canViewRecord } from '../policy/policy';
import { LeadScoreResult, scoreLead } from '../scoring/lead-scoring';
import { SettingsService } from '../settings/settings.service';

export interface LeadOwner {
  id: string;
  name: string;
  email: string;
  role: string;
}

export interface Lead {
  id: string;
  first_name: string;
  last_name: string;
  company: string | null;
  email: string | null;
  phone: string | null;
  company_domain: string | null;
  industry: string | null;
  company_size: string | null;
  source: string;
  status: string;
  owner_id: string | null;
  tags: string[];
  notes: string | null;
  score: number | null;
  archived_at: Date | null;
  created_at: Date;
  updated_at: Date;
  owner: LeadOwner | null;
}

interface LeadRow extends Omit<Lead, 'owner'> {
  owner_name: string | null;
  owner_email: string | null;
  owner_role: string | null;
}

export interface TimelineEvent {
  id: string;
  type: string;
  title: string;
  at: Date;
}

export interface DuplicateCandidate {
  id: string;
  first_name: string;
  last_name: string;
  company: string | null;
}

export type CreateResult =
  | { lead: Lead; timeline: TimelineEvent[] }
  | { duplicate: true; candidates: DuplicateCandidate[] };

interface CreatePayload {
  first_name: string;
  last_name: string;
  company: string | null;
  email: string | null;
  phone: string | null;
  company_domain: string | null;
  industry: string | null;
  company_size: string | null;
  source: string;
  status: string;
  owner_id: string | null;
  tags: string[];
  notes: string | null;
}

interface CreateOptions {
  owner: 'actor' | null;
  source: 'input' | string;
  status: 'input' | string;
}

const PUBLIC_RATE_WINDOW_MS = 3_600_000;
const PUBLIC_RATE_LIMIT = 10;

const SOURCES = new Set([
  'web',
  'referral',
  'outbound',
  'import',
  'api',
  'manual',
]);
const STATUSES = new Set([
  'new',
  'contacted',
  'qualified',
  'converted',
  'unqualified',
]);
const SORTS: Record<string, string> = {
  created_at: 'l.created_at',
  updated_at: 'l.updated_at',
  score: 'l.score',
  name: 'l.last_name',
  company: 'l.company',
};
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class LeadsService {
  private readonly publicAttempts = new Map<
    string,
    { count: number; resetAt: number }
  >();

  constructor(
    private readonly db: DatabaseService,
    private readonly settings: SettingsService,
    private readonly opportunities: OpportunitiesService,
  ) {}

  async list(actor: Actor, query: Record<string, unknown>) {
    const conditions: string[] = ['l.archived_at IS NULL'];
    const values: unknown[] = [];
    const fields: ErrorFields = {};

    const status = one(query.status);
    if (status) {
      if (!STATUSES.has(status)) {
        fields.status = 'Unknown lead status';
      } else {
        values.push(status);
        conditions.push(`l.status = $${values.length}`);
      }
    } else {
      conditions.push("l.status <> 'converted'");
    }

    const source = one(query.source);
    if (source) {
      if (!SOURCES.has(source)) {
        fields.source = 'Unknown lead source';
      } else {
        values.push(source);
        conditions.push(`l.source = $${values.length}`);
      }
    }

    if (actor.role === 'rep') {
      values.push(actor.id);
      conditions.push(`l.owner_id = $${values.length}`);
    } else {
      const owner = one(query.owner);
      if (owner) {
        if (owner === 'me') {
          values.push(actor.id);
          conditions.push(`l.owner_id = $${values.length}`);
        } else if (owner === 'unassigned') {
          conditions.push('l.owner_id IS NULL');
        } else if (UUID.test(owner)) {
          values.push(owner);
          conditions.push(`l.owner_id = $${values.length}`);
        } else {
          fields.owner = 'Owner must be a user id, me, or unassigned';
        }
      }
    }

    const search = one(query.search)?.trim();
    if (search) {
      values.push(`%${search}%`);
      const index = values.length;
      conditions.push(
        `(l.first_name ILIKE $${index} OR l.last_name ILIKE $${index} OR (l.first_name || ' ' || l.last_name) ILIKE $${index} OR l.company ILIKE $${index} OR l.email ILIKE $${index})`,
      );
    }

    const tagList = parseTagQuery(one(query.tags));
    if (tagList && tagList.length > 0) {
      values.push(tagList);
      conditions.push(`l.tags @> $${values.length}::text[]`);
    }

    let sort = one(query.sort) ?? 'created_at';
    let order = one(query.order) === 'asc' ? 'asc' : 'desc';

    if (sort.startsWith('-')) {
      order = 'desc';
      sort = sort.slice(1);
    }

    if (!SORTS[sort]) {
      fields.sort = 'Unsupported sort field';
    }

    if (Object.keys(fields).length > 0) {
      throw validation(fields);
    }

    const direction = order === 'asc' ? 'ASC' : 'DESC';
    const orderBy =
      sort === 'name'
        ? `l.last_name ${direction}, l.first_name ${direction}`
        : `${SORTS[sort]} ${direction} NULLS LAST`;

    const limit = clamp(Math.trunc(Number(one(query.limit)) || 25), 1, 100);
    const offset = Math.max(0, Math.trunc(Number(one(query.offset)) || 0));
    const where = `WHERE ${conditions.join(' AND ')}`;

    const [rows, total] = await Promise.all([
      this.db.query<LeadRow>(
        `SELECT l.*, u.name AS owner_name, u.email AS owner_email, u.role AS owner_role
         FROM leads l
         LEFT JOIN users u ON u.id = l.owner_id
         ${where}
         ORDER BY ${orderBy}, l.id ${direction}
         LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
        [...values, limit, offset],
      ),
      this.db.query<{ count: number }>(
        `SELECT count(*)::int AS count FROM leads l ${where}`,
        values,
      ),
    ]);

    return {
      items: rows.rows.map(toLead),
      total: total.rows[0].count,
      limit,
      offset,
    };
  }

  async owners(actor: Actor) {
    const result =
      actor.role === 'rep'
        ? await this.db.query<LeadOwner>(
            `SELECT id, name, email, role FROM users
             WHERE id = $1 AND is_active = true`,
            [actor.id],
          )
        : await this.db.query<LeadOwner>(
            `SELECT id, name, email, role FROM users
             WHERE is_active = true
             ORDER BY name ASC`,
          );

    return { items: result.rows };
  }

  async create(
    actor: Actor,
    body: Record<string, unknown>,
  ): Promise<CreateResult> {
    const payload = await this.buildCreate(actor, body, {
      owner: 'actor',
      source: 'input',
      status: 'input',
    });

    return this.insertLead(actor, payload, body.duplicate_confirmed === true);
  }

  async capture(
    actor: Actor,
    body: Record<string, unknown>,
  ): Promise<CreateResult> {
    const payload = await this.buildCreate(actor, body, {
      owner: null,
      source: 'api',
      status: 'new',
    });

    return this.insertLead(actor, payload, body.duplicate_confirmed === true);
  }

  async publicCapture(
    body: Record<string, unknown>,
    ip: string,
  ): Promise<
    { ok: true } | { duplicate: true; candidates: DuplicateCandidate[] }
  > {
    this.checkPublicRateLimit(ip);

    if (isHoneypot(body)) {
      return { ok: true };
    }

    const payload = await this.buildCreate(null, body, {
      owner: null,
      source: 'web',
      status: 'new',
    });

    const candidates = await this.findDuplicates(payload.email, payload.phone);

    if (candidates.length > 0 && body.duplicate_confirmed !== true) {
      return { duplicate: true, candidates };
    }

    await this.insert(payload);

    return { ok: true };
  }

  async detail(actor: Actor, id: string) {
    const row = await this.findRow(id);

    if (!row || !canViewRecord(actor, { type: 'lead', ownerId: row.owner_id })) {
      throw notFound();
    }

    return { lead: toLead(row), timeline: timelineFor(row) };
  }

  async update(actor: Actor, id: string, body: Record<string, unknown>) {
    const row = await this.findRow(id);

    if (
      !row ||
      !canViewRecord(actor, { type: 'lead', ownerId: row.owner_id }) ||
      !authorize(actor, 'update', { type: 'lead', ownerId: row.owner_id })
    ) {
      throw notFound();
    }

    const fields: ErrorFields = {};
    const changes: Record<string, unknown> = {};

    if ('first_name' in body) {
      const value = text(body.first_name, 'First name is required', fields, 'first_name');
      if (value) {
        changes.first_name = value;
      }
    }
    if ('last_name' in body) {
      const value = text(body.last_name, 'Last name is required', fields, 'last_name');
      if (value) {
        changes.last_name = value;
      }
    }
    if ('company' in body) {
      changes.company = optionalText(body.company, fields, 'company');
    }
    if ('email' in body) {
      changes.email = emailField(body.email, fields);
    }
    if ('phone' in body) {
      changes.phone = optionalText(body.phone, fields, 'phone');
    }
    if ('company_domain' in body) {
      changes.company_domain = optionalText(
        body.company_domain,
        fields,
        'company_domain',
      );
    }
    if ('industry' in body) {
      changes.industry = optionalText(body.industry, fields, 'industry');
    }
    if ('company_size' in body) {
      changes.company_size = optionalText(
        body.company_size,
        fields,
        'company_size',
      );
    }
    if ('notes' in body) {
      changes.notes = optionalText(body.notes, fields, 'notes');
    }
    if ('source' in body) {
      changes.source = enumField(
        body.source,
        SOURCES,
        row.source,
        fields,
        'source',
        'Unknown lead source',
      );
    }
    if ('status' in body) {
      changes.status = enumField(
        body.status,
        STATUSES,
        row.status,
        fields,
        'status',
        'Unknown lead status',
      );
    }
    if ('tags' in body) {
      changes.tags = tagsField(body.tags, fields);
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
      throw validation(fields);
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
      `UPDATE leads SET ${sets.join(', ')} WHERE id = $${values.length}`,
      values,
    );

    await this.scoreAndPersist(id);

    return this.detail(actor, id);
  }

  async archive(actor: Actor, id: string) {
    const row = await this.findRow(id);

    if (
      !row ||
      !canViewRecord(actor, { type: 'lead', ownerId: row.owner_id }) ||
      !authorize(actor, 'update', { type: 'lead', ownerId: row.owner_id })
    ) {
      throw notFound();
    }

    await this.db.query(
      `UPDATE leads
       SET archived_at = COALESCE(archived_at, now()), updated_at = now()
       WHERE id = $1`,
      [id],
    );

    return this.detail(actor, id);
  }

  async convert(actor: Actor, id: string) {
    const currency = (await this.settings.get()).currency;

    const converted = await this.db.transaction(async (client) => {
      if (!UUID.test(id)) {
        throw notFound();
      }

      const leadResult = await client.query<LeadRow>(
        'SELECT * FROM leads WHERE id = $1 FOR UPDATE',
        [id],
      );
      const row = leadResult.rows[0];

      if (
        !row ||
        !canViewRecord(actor, { type: 'lead', ownerId: row.owner_id }) ||
        !authorize(actor, 'update', { type: 'lead', ownerId: row.owner_id })
      ) {
        throw notFound();
      }

      if (row.status === 'converted') {
        throw new ApiError(
          409,
          'lead_converted',
          'This lead has already been converted',
        );
      }

      if (row.archived_at) {
        throw new ApiError(
          409,
          'lead_archived',
          'Archived leads cannot be converted',
        );
      }

      const linked = await client.query(
        'SELECT 1 FROM opportunities WHERE lead_id = $1 LIMIT 1',
        [id],
      );

      if (linked.rowCount) {
        throw new ApiError(
          409,
          'lead_converted',
          'This lead has already been converted',
        );
      }

      const stageResult = await client.query<{
        id: string;
        pipeline_id: string;
        probability: number;
      }>(
        `SELECT s.id, s.pipeline_id, s.probability
         FROM stages s
         JOIN pipelines p ON p.id = s.pipeline_id
         WHERE p.is_default = true
         ORDER BY s.position ASC
         LIMIT 1`,
      );
      const stage = stageResult.rows[0];

      if (!stage) {
        throw new ApiError(
          409,
          'pipeline_required',
          'Create a pipeline with at least one stage before converting leads',
        );
      }

      const company = row.company?.trim();
      const title = company
        ? `${company} — ${row.first_name} ${row.last_name}`
        : `${row.first_name} ${row.last_name}`;

      const opportunity = await client.query<{ id: string }>(
        `INSERT INTO opportunities (
           lead_id, pipeline_id, stage_id, title, value, currency,
           probability, owner_id
         )
         VALUES ($1, $2, $3, $4, 0, $5, $6, $7)
         RETURNING id`,
        [
          id,
          stage.pipeline_id,
          stage.id,
          title,
          currency,
          stage.probability,
          row.owner_id,
        ],
      );
      const opportunityId = opportunity.rows[0].id;

      await client.query(
        `UPDATE activities
         SET related_type = 'opportunity', related_id = $2, updated_at = now()
         WHERE related_type = 'lead' AND related_id = $1`,
        [id, opportunityId],
      );
      await client.query(
        `UPDATE notes
         SET related_type = 'opportunity', related_id = $2, updated_at = now()
         WHERE related_type = 'lead' AND related_id = $1`,
        [id, opportunityId],
      );
      await client.query(
        `UPDATE leads
         SET status = 'converted', updated_at = now()
         WHERE id = $1`,
        [id],
      );

      return opportunityId;
    });

    const [opportunity, lead] = await Promise.all([
      this.opportunities.detail(actor, converted),
      this.detail(actor, id),
    ]);

    return {
      opportunity: opportunity.opportunity,
      lead: lead.lead,
      timeline: lead.timeline,
    };
  }

  async score(actor: Actor, id: string) {
    const row = await this.findRow(id);

    if (!row || !canViewRecord(actor, { type: 'lead', ownerId: row.owner_id })) {
      throw notFound();
    }

    const result = await this.scoreAndPersist(id);
    const full = await this.findRow(id);

    if (!full) {
      throw notFound();
    }

    return { score: result, lead: toLead(full) };
  }

  async scorePreview(actor: Actor, id: string) {
    const row = await this.findRow(id);

    if (!row || !canViewRecord(actor, { type: 'lead', ownerId: row.owner_id })) {
      throw notFound();
    }

    return {
      score: await this.buildScore(row),
      lead: toLead(row),
    };
  }

  private async scoreAndPersist(id: string): Promise<LeadScoreResult> {
    const row = await this.findRow(id);

    if (!row) {
      throw notFound();
    }

    const result = await this.buildScore(row);

    await this.db.query('UPDATE leads SET score = $1 WHERE id = $2', [
      result.value,
      id,
    ]);

    return result;
  }

  private async buildScore(row: LeadRow): Promise<LeadScoreResult> {
    const activity = await this.activitySummary(row.id);

    return scoreLead({
      lead: {
        company: row.company,
        email: row.email,
        phone: row.phone,
        source: row.source,
        status: row.status,
        tags: row.tags,
        notes: row.notes,
      },
      activity,
      now: new Date(),
    });
  }

  private async activitySummary(
    id: string,
  ): Promise<{ count: number; last_at: Date | null }> {
    const table = await this.db.query<{ table: string | null }>(
      "SELECT to_regclass('public.activities') AS table",
    );

    if (!table.rows[0].table) {
      return { count: 0, last_at: null };
    }

    const result = await this.db.query<{
      count: number;
      last_at: Date | null;
    }>(
      `SELECT count(*)::int AS count, max(created_at) AS last_at
       FROM activities
       WHERE related_type = 'lead' AND related_id = $1`,
      [id],
    );

    return result.rows[0];
  }

  async remove(actor: Actor, id: string): Promise<{ ok: true }> {
    const row = await this.findRow(id);

    if (!row) {
      throw notFound();
    }

    if (!authorize(actor, 'delete', { type: 'lead', ownerId: row.owner_id })) {
      throw new ApiError(
        403,
        'forbidden',
        'You do not have permission to perform this action',
      );
    }

    const table = await this.db.query<{ table: string | null }>(
      "SELECT to_regclass('public.opportunities') AS table",
    );

    if (table.rows[0].table) {
      const linked = await this.db.query<{ count: number }>(
        'SELECT count(*)::int AS count FROM opportunities WHERE lead_id = $1',
        [id],
      );

      if (linked.rows[0].count > 0) {
        throw new ApiError(
          409,
          'lead_has_opportunities',
          'This lead has opportunities; archive it instead of deleting',
        );
      }
    }

    await this.db.query('DELETE FROM leads WHERE id = $1', [id]);

    return { ok: true };
  }

  private async buildCreate(
    actor: Actor | null,
    body: Record<string, unknown>,
    options: CreateOptions,
  ): Promise<CreatePayload> {
    const fields: ErrorFields = {};
    const first_name = text(
      body.first_name,
      'First name is required',
      fields,
      'first_name',
    );
    const last_name = text(
      body.last_name,
      'Last name is required',
      fields,
      'last_name',
    );
    const company = optionalText(body.company, fields, 'company');
    const email = emailField(body.email, fields);
    const phone = optionalText(body.phone, fields, 'phone');
    const company_domain = optionalText(
      body.company_domain,
      fields,
      'company_domain',
    );
    const industry = optionalText(body.industry, fields, 'industry');
    const company_size = optionalText(
      body.company_size,
      fields,
      'company_size',
    );
    const notes = optionalText(body.notes, fields, 'notes');
    const source =
      options.source === 'input'
        ? enumField(
            body.source,
            SOURCES,
            'manual',
            fields,
            'source',
            'Unknown lead source',
          )
        : options.source;
    const status =
      options.status === 'input'
        ? enumField(
            body.status,
            STATUSES,
            'new',
            fields,
            'status',
            'Unknown lead status',
          )
        : options.status;
    const tags = tagsField(body.tags, fields);

    let ownerId: string | null = null;

    if (options.owner === 'actor') {
      if (!actor) {
        throw new Error('An actor is required to assign an owner');
      }
      ownerId = await this.ownerField(
        actor,
        body.owner_id,
        true,
        actor.id,
        fields,
      );
    }

    if (Object.keys(fields).length > 0) {
      throw validation(fields);
    }

    return {
      first_name,
      last_name,
      company,
      email,
      phone,
      company_domain,
      industry,
      company_size,
      source,
      status,
      owner_id: ownerId,
      tags,
      notes,
    };
  }

  private async insertLead(
    actor: Actor,
    payload: CreatePayload,
    duplicateConfirmed: boolean,
  ): Promise<CreateResult> {
    const candidates = await this.findDuplicates(payload.email, payload.phone);

    if (candidates.length > 0 && !duplicateConfirmed) {
      return { duplicate: true, candidates };
    }

    const row = await this.insert(payload);

    await this.scoreAndPersist(row.id);

    const full = await this.findRow(row.id);

    if (!full) {
      throw new Error('Created lead could not be read back');
    }

    return { lead: toLead(full), timeline: timelineFor(full) };
  }

  private async insert(payload: CreatePayload): Promise<LeadRow> {
    const result = await this.db.query<LeadRow>(
      `INSERT INTO leads
         (first_name, last_name, company, email, phone, company_domain, industry, company_size, source, status, owner_id, tags, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
       RETURNING *`,
      [
        payload.first_name,
        payload.last_name,
        payload.company,
        payload.email,
        payload.phone,
        payload.company_domain,
        payload.industry,
        payload.company_size,
        payload.source,
        payload.status,
        payload.owner_id,
        payload.tags,
        payload.notes,
      ],
    );

    return result.rows[0];
  }

  private async findDuplicates(
    email: string | null,
    phone: string | null,
  ): Promise<DuplicateCandidate[]> {
    const conditions: string[] = [];
    const values: unknown[] = [];

    if (email) {
      values.push(email.toLowerCase());
      conditions.push(`lower(email) = $${values.length}`);
    }

    const digits = phone ? phone.replace(/\D/g, '') : '';

    if (digits) {
      values.push(digits);
      conditions.push(`regexp_replace(phone, '\\D', '', 'g') = $${values.length}`);
    }

    if (conditions.length === 0) {
      return [];
    }

    const result = await this.db.query<DuplicateCandidate>(
      `SELECT id, first_name, last_name, company
       FROM leads
       WHERE archived_at IS NULL AND (${conditions.join(' OR ')})
       ORDER BY created_at DESC
       LIMIT 5`,
      values,
    );

    return result.rows;
  }

  private checkPublicRateLimit(ip: string): void {
    const now = Date.now();
    const entry = this.publicAttempts.get(ip);

    if (!entry || entry.resetAt <= now) {
      this.publicAttempts.set(ip, {
        count: 1,
        resetAt: now + PUBLIC_RATE_WINDOW_MS,
      });
      return;
    }

    entry.count += 1;

    if (entry.count > PUBLIC_RATE_LIMIT) {
      throw new ApiError(429, 'rate_limited', 'Too many submissions');
    }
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
        'Sales reps can only assign leads to themselves',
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

  private async findRow(id: string): Promise<LeadRow | null> {
    if (!UUID.test(id)) {
      return null;
    }

    const result = await this.db.query<LeadRow>(
      `SELECT l.*, u.name AS owner_name, u.email AS owner_email, u.role AS owner_role
       FROM leads l
       LEFT JOIN users u ON u.id = l.owner_id
       WHERE l.id = $1`,
      [id],
    );

    return result.rows[0] ?? null;
  }

}

function toLead(row: LeadRow): Lead {
  return {
    id: row.id,
    first_name: row.first_name,
    last_name: row.last_name,
    company: row.company,
    email: row.email,
    phone: row.phone,
    company_domain: row.company_domain,
    industry: row.industry,
    company_size: row.company_size,
    source: row.source,
    status: row.status,
    owner_id: row.owner_id,
    tags: row.tags,
    notes: row.notes,
    score: row.score,
    archived_at: row.archived_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
    owner:
      row.owner_id && row.owner_name
        ? {
            id: row.owner_id,
            name: row.owner_name,
            email: row.owner_email ?? '',
            role: row.owner_role ?? '',
          }
        : null,
  };
}

function timelineFor(row: LeadRow): TimelineEvent[] {
  const events: TimelineEvent[] = [
    {
      id: `${row.id}:created`,
      type: 'created',
      title: 'Lead created',
      at: row.created_at,
    },
  ];

  if (new Date(row.updated_at).getTime() > new Date(row.created_at).getTime()) {
    events.push({
      id: `${row.id}:updated`,
      type: 'updated',
      title: 'Lead updated',
      at: row.updated_at,
    });
  }

  if (row.archived_at) {
    events.push({
      id: `${row.id}:archived`,
      type: 'archived',
      title: 'Lead archived',
      at: row.archived_at,
    });
  }

  return events;
}

function one(value: unknown): string | undefined {
  if (Array.isArray(value)) {
    return typeof value[0] === 'string' ? value[0] : undefined;
  }
  return typeof value === 'string' ? value : undefined;
}

function text(
  value: unknown,
  message: string,
  fields: ErrorFields,
  key: string,
): string {
  if (typeof value !== 'string' || !value.trim()) {
    fields[key] = message;
    return '';
  }
  return value.trim();
}

function optionalText(
  value: unknown,
  fields: ErrorFields,
  key: string,
): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== 'string') {
    fields[key] = 'Must be text';
    return null;
  }
  const trimmed = value.trim();
  return trimmed || null;
}

function emailField(value: unknown, fields: ErrorFields): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())) {
    fields.email = 'A valid email is required';
    return null;
  }
  return value.trim().toLowerCase();
}

function enumField(
  value: unknown,
  allowed: Set<string>,
  fallback: string,
  fields: ErrorFields,
  key: string,
  message: string,
): string {
  if (value === undefined) {
    return fallback;
  }
  if (typeof value !== 'string' || !allowed.has(value)) {
    fields[key] = message;
    return fallback;
  }
  return value;
}

function tagsField(value: unknown, fields: ErrorFields): string[] {
  if (value === undefined) {
    return [];
  }
  if (!Array.isArray(value) || !value.every((tag) => typeof tag === 'string')) {
    fields.tags = 'Tags must be a list of strings';
    return [];
  }

  return [...new Set(value.map((tag) => tag.trim().toLowerCase()).filter(Boolean))];
}

function parseTagQuery(value: string | undefined): string[] | null {
  if (!value) {
    return null;
  }
  return [...new Set(value.split(',').map((tag) => tag.trim().toLowerCase()).filter(Boolean))];
}

function isHoneypot(body: Record<string, unknown>): boolean {
  for (const key of ['website', 'company_website', 'honeypot']) {
    const value = body?.[key];
    if (typeof value === 'string' && value.trim()) {
      return true;
    }
  }
  return false;
}

function validation(fields: ErrorFields): ApiError {
  return new ApiError(400, 'validation_error', 'Validation failed', fields);
}

function notFound(): ApiError {
  return new ApiError(404, 'not_found', 'Lead not found');
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
