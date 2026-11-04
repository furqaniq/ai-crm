import { Injectable } from '@nestjs/common';
import { ApiError, ErrorFields } from '../common/api-error';
import { DatabaseService } from '../database/database.service';
import { Actor, canViewRecord } from '../policy/policy';

export interface ActivityOwner {
  id: string;
  name: string;
  email: string;
  role: string;
}

export interface Activity {
  id: string;
  type: string;
  subject: string;
  notes: string | null;
  due_at: Date | null;
  completed_at: Date | null;
  recurrence: string | null;
  owner_id: string | null;
  related_type: string;
  related_id: string;
  created_at: Date;
  updated_at: Date;
  owner: ActivityOwner | null;
}

interface ActivityRow extends Omit<Activity, 'owner'> {
  owner_name: string | null;
  owner_email: string | null;
  owner_role: string | null;
}

interface ParentRow {
  owner_id: string | null;
}

const TYPES = new Set(['call', 'email', 'meeting', 'task']);
const RELATED_TYPES = new Set(['lead', 'opportunity']);
const FILTERS = new Set([
  'all',
  'open',
  'upcoming',
  'overdue',
  'completed',
]);
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SELECT = `
  SELECT a.*, u.name AS owner_name, u.email AS owner_email, u.role AS owner_role
  FROM activities a
  LEFT JOIN users u ON u.id = a.owner_id
`;

@Injectable()
export class ActivitiesService {
  constructor(private readonly db: DatabaseService) {}

  async list(actor: Actor, query: Record<string, unknown>) {
    const fields: ErrorFields = {};
    const relatedType = one(query.related_type)?.trim();
    const relatedId = one(query.related_id)?.trim();
    const filter = one(query.filter)?.trim() ?? 'all';

    if (!relatedType || !RELATED_TYPES.has(relatedType)) {
      fields.related_type = 'Related type must be lead or opportunity';
    }

    if (!relatedId || !UUID.test(relatedId)) {
      fields.related_id = 'Related record must be a valid id';
    }

    if (!FILTERS.has(filter)) {
      fields.filter = 'Filter must be all, open, upcoming, overdue, or completed';
    }

    if (Object.keys(fields).length > 0) {
      throw validation(fields);
    }

    await this.assertParent(
      actor,
      relatedType as string,
      relatedId as string,
    );

    const conditions = ['a.related_type = $1', 'a.related_id = $2'];
    const values: unknown[] = [relatedType, relatedId];

    if (filter === 'open') {
      conditions.push('a.completed_at IS NULL');
    } else if (filter === 'completed') {
      conditions.push('a.completed_at IS NOT NULL');
    } else if (filter === 'upcoming') {
      conditions.push(
        'a.completed_at IS NULL AND a.due_at IS NOT NULL AND a.due_at >= now()',
      );
    } else if (filter === 'overdue') {
      conditions.push('a.completed_at IS NULL AND a.due_at < now()');
    }

    const limit = clamp(Math.trunc(Number(one(query.limit)) || 25), 1, 100);
    const offset = Math.max(0, Math.trunc(Number(one(query.offset)) || 0));
    const where = `WHERE ${conditions.join(' AND ')}`;

    const [rows, total] = await Promise.all([
      this.db.query<ActivityRow>(
        `${SELECT}
         ${where}
         ORDER BY
           CASE WHEN a.completed_at IS NULL THEN 0 ELSE 1 END,
           a.due_at ASC NULLS LAST,
           a.created_at DESC,
           a.id DESC
         LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
        [...values, limit, offset],
      ),
      this.db.query<{ count: number }>(
        `SELECT count(*)::int AS count FROM activities a ${where}`,
        values,
      ),
    ]);

    return {
      items: rows.rows.map(toActivity),
      total: total.rows[0].count,
      limit,
      offset,
    };
  }

  async detail(actor: Actor, id: string) {
    const row = await this.findRow(id);

    if (!row) {
      throw notFound();
    }

    await this.assertParent(actor, row.related_type, row.related_id);

    return { activity: toActivity(row) };
  }

  async create(actor: Actor, body: Record<string, unknown>) {
    const fields: ErrorFields = {};
    const type = enumField(body.type, TYPES, fields, 'type');
    const subject = text(body.subject, 'Subject is required', fields, 'subject');
    const notes = optionalText(body.notes, fields, 'notes', 2000);
    const dueAt = dateTimeField(body.due_at, fields, 'due_at');
    const relatedType = enumField(
      body.related_type,
      RELATED_TYPES,
      fields,
      'related_type',
    );
    const relatedId =
      typeof body.related_id === 'string' ? body.related_id.trim() : '';

    if (!relatedId || !UUID.test(relatedId)) {
      fields.related_id = 'Related record must be a valid id';
    }

    if (Object.keys(fields).length > 0) {
      throw validation(fields);
    }

    const parent = await this.assertParent(actor, relatedType, relatedId);
    const ownerId = parent.owner_id ?? actor.id;

    const result = await this.db.query<{ id: string }>(
      `INSERT INTO activities
         (type, subject, notes, due_at, owner_id, related_type, related_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id`,
      [type, subject, notes, dueAt, ownerId, relatedType, relatedId],
    );

    return this.detail(actor, result.rows[0].id);
  }

  async update(actor: Actor, id: string, body: Record<string, unknown>) {
    const row = await this.findRow(id);

    if (!row) {
      throw notFound();
    }

    await this.assertParent(actor, row.related_type, row.related_id);

    const fields: ErrorFields = {};
    const changes: Record<string, unknown> = {};

    if ('type' in body) {
      changes.type = enumField(body.type, TYPES, fields, 'type');
    }

    if ('subject' in body) {
      changes.subject = text(
        body.subject,
        'Subject is required',
        fields,
        'subject',
      );
    }

    if ('notes' in body) {
      changes.notes = optionalText(body.notes, fields, 'notes', 2000);
    }

    if ('due_at' in body) {
      changes.due_at = dateTimeField(body.due_at, fields, 'due_at');
    }

    if ('related_type' in body || 'related_id' in body) {
      fields.related_type = 'Activities stay attached to their original record';
    }

    if ('completed_at' in body || 'completed' in body) {
      fields.completed_at = 'Use the complete action to finish an activity';
    }

    if (Object.keys(fields).length > 0) {
      throw validation(fields);
    }

    if (Object.keys(changes).length > 0) {
      const sets: string[] = [];
      const values: unknown[] = [];

      for (const [column, value] of Object.entries(changes)) {
        values.push(value);
        sets.push(`${column} = $${values.length}`);
      }

      sets.push('updated_at = now()');
      values.push(id);

      await this.db.query(
        `UPDATE activities SET ${sets.join(', ')} WHERE id = $${values.length}`,
        values,
      );
    }

    return this.detail(actor, id);
  }

  async complete(actor: Actor, id: string) {
    const row = await this.findRow(id);

    if (!row) {
      throw notFound();
    }

    await this.assertParent(actor, row.related_type, row.related_id);

    await this.db.query(
      `UPDATE activities
       SET completed_at = COALESCE(completed_at, now()), updated_at = now()
       WHERE id = $1`,
      [id],
    );

    return this.detail(actor, id);
  }

  private async findRow(id: string): Promise<ActivityRow | null> {
    if (!UUID.test(id)) {
      return null;
    }

    const result = await this.db.query<ActivityRow>(
      `${SELECT} WHERE a.id = $1`,
      [id],
    );

    return result.rows[0] ?? null;
  }

  private async assertParent(
    actor: Actor,
    relatedType: string,
    relatedId: string,
  ): Promise<ParentRow> {
    if (!RELATED_TYPES.has(relatedType) || !UUID.test(relatedId)) {
      throw notFound();
    }

    const table = relatedType === 'lead' ? 'leads' : 'opportunities';
    const result = await this.db.query<ParentRow>(
      `SELECT owner_id FROM ${table} WHERE id = $1`,
      [relatedId],
    );
    const parent = result.rows[0];

    if (
      !parent ||
      !canViewRecord(actor, {
        type: relatedType as 'lead' | 'opportunity',
        ownerId: parent.owner_id,
      })
    ) {
      throw notFound();
    }

    return parent;
  }
}

function toActivity(row: ActivityRow): Activity {
  return {
    id: row.id,
    type: row.type,
    subject: row.subject,
    notes: row.notes,
    due_at: row.due_at,
    completed_at: row.completed_at,
    recurrence: row.recurrence,
    owner_id: row.owner_id,
    related_type: row.related_type,
    related_id: row.related_id,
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
  maxLength: number,
): string | null {
  if (value === undefined || value === null || value === '') {
    return null;
  }

  if (typeof value !== 'string') {
    fields[key] = 'Must be text';
    return null;
  }

  const trimmed = value.trim();

  if (trimmed.length > maxLength) {
    fields[key] = `Must be ${maxLength} characters or fewer`;
    return null;
  }

  return trimmed || null;
}

function enumField(
  value: unknown,
  allowed: Set<string>,
  fields: ErrorFields,
  key: string,
): string {
  if (typeof value !== 'string' || !allowed.has(value)) {
    fields[key] = `Must be one of: ${[...allowed].join(', ')}`;
    return '';
  }

  return value;
}

function dateTimeField(
  value: unknown,
  fields: ErrorFields,
  key: string,
): Date | null {
  if (value === undefined || value === null || value === '') {
    return null;
  }

  if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) {
    fields[key] = 'Due date must be a valid date and time';
    return null;
  }

  return new Date(value);
}

function validation(fields: ErrorFields): ApiError {
  return new ApiError(400, 'validation_error', 'Validation failed', fields);
}

function notFound(): ApiError {
  return new ApiError(
    404,
    'not_found',
    'Activity or related record not found',
  );
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
