import { Injectable } from '@nestjs/common';
import { ApiError, ErrorFields } from '../common/api-error';
import { DatabaseService } from '../database/database.service';
import { Actor, canViewRecord } from '../policy/policy';
import { SettingsService } from '../settings/settings.service';
import { nextOccurrence, normalizeRecurrence, Recurrence } from './recurrence';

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
  recurrence: Recurrence | null;
  owner_id: string | null;
  related_type: string;
  related_id: string;
  created_at: Date;
  updated_at: Date;
  owner: ActivityOwner | null;
}

type ActivityRow = Omit<Activity, 'owner' | 'recurrence'> & {
  recurrence: unknown;
  owner_name: string | null;
  owner_email: string | null;
  owner_role: string | null;
};

export interface ActivityReminder extends Activity {
  related_name: string;
  href: string;
}

type ReminderRow = ActivityRow & {
  related_name: string | null;
};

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
  constructor(
    private readonly db: DatabaseService,
    private readonly settings: SettingsService,
  ) {}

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
    const org = body.recurrence ? await this.settings.get() : null;
    const recurrence =
      body.recurrence === undefined || body.recurrence === null
        ? null
        : normalizeRecurrence(body.recurrence, org?.timezone ?? 'UTC');

    if (!relatedId || !UUID.test(relatedId)) {
      fields.related_id = 'Related record must be a valid id';
    }

    if (
      body.recurrence !== undefined &&
      body.recurrence !== null &&
      !recurrence
    ) {
      fields.recurrence =
        'Recurrence needs cadence daily or weekly, a valid time, and a weekday for weekly schedules';
    }

    if (Object.keys(fields).length > 0) {
      throw validation(fields);
    }

    const parent = await this.assertParent(actor, relatedType, relatedId);
    const ownerId = parent.owner_id ?? actor.id;
    const startsAt =
      dueAt ?? (recurrence ? nextOccurrence(recurrence, new Date()) : null);

    const result = await this.db.query<{ id: string }>(
      `INSERT INTO activities
         (type, subject, notes, due_at, owner_id, related_type, related_id, recurrence)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id`,
      [
        type,
        subject,
        notes,
        startsAt,
        ownerId,
        relatedType,
        relatedId,
        recurrence ? JSON.stringify(recurrence) : null,
      ],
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

    const nextId = await this.db.transaction(async (client) => {
      const locked = await client.query<{
        id: string;
        type: string;
        subject: string;
        notes: string | null;
        due_at: Date | null;
        completed_at: Date | null;
        recurrence: unknown;
        owner_id: string | null;
        related_type: string;
        related_id: string;
      }>(
        `SELECT id, type, subject, notes, due_at, completed_at, recurrence,
                owner_id, related_type, related_id
         FROM activities
         WHERE id = $1
         FOR UPDATE`,
        [id],
      );
      const current = locked.rows[0];

      if (!current || current.completed_at) {
        return null;
      }

      const completedAt = new Date();

      await client.query(
        `UPDATE activities
         SET completed_at = $2, updated_at = now()
         WHERE id = $1`,
        [id, completedAt],
      );

      if (!current.recurrence) {
        return null;
      }

      const recurrence = normalizeRecurrence(current.recurrence, 'UTC');

      if (!recurrence) {
        return null;
      }

      const after =
        current.due_at && current.due_at.getTime() > completedAt.getTime()
          ? current.due_at
          : completedAt;
      const next = nextOccurrence(recurrence, after);
      const created = await client.query<{ id: string }>(
        `INSERT INTO activities
           (type, subject, notes, due_at, owner_id, related_type, related_id, recurrence)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id`,
        [
          current.type,
          current.subject,
          current.notes,
          next,
          current.owner_id,
          current.related_type,
          current.related_id,
          JSON.stringify(recurrence),
        ],
      );

      return created.rows[0].id;
    });

    const completed = await this.detail(actor, id);
    const nextActivity = nextId ? await this.detail(actor, nextId) : null;

    return {
      activity: completed.activity,
      next_activity: nextActivity?.activity ?? null,
    };
  }

  async reminders(actor: Actor) {
    const scope = actor.role === 'rep' ? actor.id : null;
    const result = await this.db.query<ReminderRow>(
      `SELECT a.*, u.name AS owner_name, u.email AS owner_email, u.role AS owner_role,
              CASE WHEN a.related_type = 'lead'
                   THEN l.first_name || ' ' || l.last_name
                   ELSE o.title
              END AS related_name
       FROM activities a
       LEFT JOIN users u ON u.id = a.owner_id
       LEFT JOIN leads l
         ON a.related_type = 'lead' AND l.id = a.related_id
       LEFT JOIN opportunities o
         ON a.related_type = 'opportunity' AND o.id = a.related_id
       WHERE a.completed_at IS NULL
         AND a.due_at IS NOT NULL
         AND a.due_at >= now()
         AND (
           $1::uuid IS NULL
           OR (a.related_type = 'lead' AND l.owner_id = $1)
           OR (a.related_type = 'opportunity' AND o.owner_id = $1)
         )
       ORDER BY a.due_at ASC, a.id ASC
       LIMIT 10`,
      [scope],
    );

    return {
      items: result.rows.map((row): ActivityReminder => {
        const activity = toActivity(row);

        return {
          ...activity,
          related_name: row.related_name ?? activity.related_type,
          href:
            activity.related_type === 'lead'
              ? `/leads/${activity.related_id}`
              : `/pipelines/opportunities/${activity.related_id}`,
        };
      }),
    };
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
    recurrence: normalizeRecurrence(row.recurrence, 'UTC'),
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
