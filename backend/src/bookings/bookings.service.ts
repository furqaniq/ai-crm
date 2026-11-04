import { Injectable } from '@nestjs/common';
import { ApiError, ErrorFields } from '../common/api-error';
import { DatabaseService } from '../database/database.service';
import { Actor, authorize, canViewRecord } from '../policy/policy';

export const MEETING_TYPES = [
  { type: 'discovery', label: 'Discovery call', duration: 30 },
  { type: 'demo', label: 'Demo', duration: 45 },
  { type: 'follow_up', label: 'Follow-up', duration: 15 },
] as const;

export interface BookingOwner {
  id: string;
  name: string;
  email: string;
  role: string;
}

export interface BookingLead {
  id: string;
  first_name: string;
  last_name: string;
  company: string | null;
  score: number | null;
}

export interface BookingOpportunity {
  id: string;
  title: string;
  status: string;
  stage_name: string;
}

export interface Booking {
  id: string;
  owner_id: string;
  meeting_type: string;
  duration: number;
  start_at: Date;
  end_at: Date;
  status: string;
  source: string;
  lead_id: string | null;
  opportunity_id: string | null;
  prospect_name: string | null;
  prospect_email: string | null;
  created_at: Date;
  updated_at: Date;
  owner: BookingOwner | null;
  lead: BookingLead | null;
  opportunity: BookingOpportunity | null;
}

interface BookingRow extends Omit<Booking, 'owner' | 'lead' | 'opportunity'> {
  owner_name: string | null;
  owner_email: string | null;
  owner_role: string | null;
  lead_first_name: string | null;
  lead_last_name: string | null;
  lead_company: string | null;
  lead_score: number | null;
  opportunity_title: string | null;
  opportunity_status: string | null;
  opportunity_stage_name: string | null;
}

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATUSES = new Set(['scheduled', 'completed', 'cancelled', 'no_show']);
const MUTABLE_FIELDS = [
  'meeting_type',
  'start_at',
  'lead_id',
  'opportunity_id',
] as const;

const SELECT = `
  SELECT b.id, b.owner_id, b.meeting_type, b.duration,
         b.start_at, b.end_at, b.status, b.source,
         b.lead_id, b.opportunity_id, b.prospect_name, b.prospect_email,
         b.created_at, b.updated_at,
         u.name AS owner_name, u.email AS owner_email, u.role AS owner_role,
         l.first_name AS lead_first_name, l.last_name AS lead_last_name,
         l.company AS lead_company, l.score AS lead_score,
         o.title AS opportunity_title, o.status AS opportunity_status,
         s.name AS opportunity_stage_name
  FROM bookings b
  JOIN users u ON u.id = b.owner_id
  LEFT JOIN leads l ON l.id = b.lead_id
  LEFT JOIN opportunities o ON o.id = b.opportunity_id
  LEFT JOIN stages s ON s.id = o.stage_id
`;

@Injectable()
export class BookingsService {
  constructor(private readonly db: DatabaseService) {}

  types() {
    return {
      items: MEETING_TYPES.map((entry) => ({ ...entry })),
    };
  }

  async publicLink(actor: Actor) {
    const result = await this.db.query<{ booking_token: string }>(
      'SELECT booking_token FROM users WHERE id = $1',
      [actor.id],
    );

    if (!result.rows[0]) {
      throw new ApiError(404, 'not_found', 'User not found');
    }

    return { token: result.rows[0].booking_token };
  }

  async list(actor: Actor, query: Record<string, unknown>) {
    const fields: ErrorFields = {};
    const conditions: string[] = [];
    const values: unknown[] = [];

    const from = queryDate(query.from, fields, 'from');
    const to = queryDate(query.to, fields, 'to');

    if (from && to && from > to) {
      fields.from = 'From must be before to';
    }

    if (from) {
      values.push(from);
      conditions.push(`b.end_at > $${values.length}`);
    }

    if (to) {
      values.push(to);
      conditions.push(`b.start_at < $${values.length}`);
    }

    const status = one(query.status)?.trim();
    if (status) {
      if (!STATUSES.has(status)) {
        fields.status = 'Unknown booking status';
      } else {
        values.push(status);
        conditions.push(`b.status = $${values.length}`);
      }
    }

    if (actor.role === 'rep') {
      values.push(actor.id);
      conditions.push(`b.owner_id = $${values.length}`);
    } else {
      const owner = one(query.owner)?.trim() ?? 'me';

      if (owner === 'me') {
        values.push(actor.id);
        conditions.push(`b.owner_id = $${values.length}`);
      } else if (UUID.test(owner)) {
        values.push(owner);
        conditions.push(`b.owner_id = $${values.length}`);
      } else {
        fields.owner = 'Owner must be a user id or me';
      }
    }

    if (Object.keys(fields).length > 0) {
      throw validation(fields);
    }

    const limit = clamp(Math.trunc(Number(one(query.limit)) || 25), 1, 100);
    const offset = Math.max(0, Math.trunc(Number(one(query.offset)) || 0));
    const where = conditions.length
      ? `WHERE ${conditions.join(' AND ')}`
      : '';

    const [rows, total] = await Promise.all([
      this.db.query<BookingRow>(
        `${SELECT}
         ${where}
         ORDER BY b.start_at ASC, b.id ASC
         LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
        [...values, limit, offset],
      ),
      this.db.query<{ count: number }>(
        `SELECT count(*)::int AS count FROM bookings b ${where}`,
        values,
      ),
    ]);

    return {
      items: rows.rows.map(toBooking),
      total: total.rows[0].count,
      limit,
      offset,
    };
  }

  async detail(actor: Actor, id: string) {
    const row = await this.findRow(id);

    if (!row || !canViewBooking(actor, row)) {
      throw notFound();
    }

    return { booking: toBooking(row) };
  }

  async create(actor: Actor, body: Record<string, unknown>) {
    const fields: ErrorFields = {};
    const meetingType = enumField(body.meeting_type, fields);
    const startAt = requiredDateTime(body.start_at, fields, 'start_at');

    if ('end_at' in body) {
      fields.end_at = 'End time is derived from the meeting type and start';
    }

    if ('duration' in body) {
      fields.duration = 'Duration is derived from the meeting type';
    }

    if ('status' in body && body.status !== 'scheduled') {
      fields.status = 'New bookings start scheduled';
    }

    if ('source' in body) {
      fields.source = 'Booking source is set by the system';
    }

    if (Object.keys(fields).length > 0) {
      throw validation(fields);
    }

    const duration = durationFor(meetingType);
    const endAt = new Date(startAt.getTime() + duration * 60_000);
    const leadId = await this.linkField(actor, body.lead_id, fields, 'lead_id');
    const opportunityId = await this.linkField(
      actor,
      body.opportunity_id,
      fields,
      'opportunity_id',
    );

    if (Object.keys(fields).length > 0) {
      throw validation(fields);
    }

    const bookingId = await this.db.transaction(async (client) => {
      await client.query(
        'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
        [actor.id],
      );

      const conflict = await client.query(
        `SELECT 1 FROM bookings
         WHERE owner_id = $1
           AND status = 'scheduled'
           AND end_at > $2
           AND start_at < $3
         LIMIT 1`,
        [actor.id, startAt, endAt],
      );

      if (conflict.rowCount) {
        throw bookingConflict();
      }

      const result = await client.query<{ id: string }>(
        `INSERT INTO bookings (
           owner_id, meeting_type, duration, start_at, end_at,
           lead_id, opportunity_id
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id`,
        [
          actor.id,
          meetingType,
          duration,
          startAt,
          endAt,
          leadId,
          opportunityId,
        ],
      );

      return result.rows[0].id;
    });

    return this.detail(actor, bookingId);
  }

  async update(actor: Actor, id: string, body: Record<string, unknown>) {
    const row = await this.findRow(id);

    if (!row || !canViewBooking(actor, row) || !canChangeBooking(actor, row)) {
      throw notFound();
    }

    if (row.status !== 'scheduled' && Object.keys(body).length > 0) {
      throw invalidStatus('Only scheduled bookings can be edited');
    }

    const fields: ErrorFields = {};
    const meetingType =
      'meeting_type' in body
        ? enumField(body.meeting_type, fields)
        : row.meeting_type;
    const startAt =
      'start_at' in body
        ? requiredDateTime(body.start_at, fields, 'start_at')
        : row.start_at;

    if ('end_at' in body) {
      fields.end_at = 'End time is derived from the meeting type and start';
    }

    if ('duration' in body) {
      fields.duration = 'Duration is derived from the meeting type';
    }

    if ('status' in body) {
      fields.status = 'Use the complete, cancel, or no-show action';
    }

    if ('source' in body) {
      fields.source = 'Booking source is set by the system';
    }

    if ('owner_id' in body) {
      fields.owner_id = 'Bookings stay with their owner';
    }

    if (Object.keys(fields).length > 0) {
      throw validation(fields);
    }

    const duration = durationFor(meetingType);
    const endAt = new Date(startAt.getTime() + duration * 60_000);
    const leadId =
      'lead_id' in body
        ? await this.linkField(actor, body.lead_id, fields, 'lead_id')
        : row.lead_id;
    const opportunityId =
      'opportunity_id' in body
        ? await this.linkField(
            actor,
            body.opportunity_id,
            fields,
            'opportunity_id',
          )
        : row.opportunity_id;

    if (Object.keys(fields).length > 0) {
      throw validation(fields);
    }

    if (!MUTABLE_FIELDS.some((field) => field in body)) {
      return this.detail(actor, id);
    }

    await this.db.transaction(async (client) => {
      await client.query(
        'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
        [row.owner_id],
      );

      const current = await client.query<{ status: string }>(
        'SELECT status FROM bookings WHERE id = $1 FOR UPDATE',
        [id],
      );

      if (!current.rows[0] || current.rows[0].status !== 'scheduled') {
        throw invalidStatus('Only scheduled bookings can be edited');
      }

      const conflict = await client.query(
        `SELECT 1 FROM bookings
         WHERE owner_id = $1
           AND status = 'scheduled'
           AND end_at > $2
           AND start_at < $3
           AND id <> $4
         LIMIT 1`,
        [row.owner_id, startAt, endAt, id],
      );

      if (conflict.rowCount) {
        throw bookingConflict();
      }

      await client.query(
        `UPDATE bookings
         SET meeting_type = $2, duration = $3, start_at = $4, end_at = $5,
             lead_id = $6, opportunity_id = $7, updated_at = now()
         WHERE id = $1`,
        [
          id,
          meetingType,
          duration,
          startAt,
          endAt,
          leadId,
          opportunityId,
        ],
      );
    });

    return this.detail(actor, id);
  }

  async cancel(actor: Actor, id: string) {
    return this.transition(actor, id, 'cancelled');
  }

  async complete(actor: Actor, id: string) {
    return this.transition(actor, id, 'completed');
  }

  async noShow(actor: Actor, id: string) {
    return this.transition(actor, id, 'no_show');
  }

  async reminders(actor: Actor) {
    const result = await this.db.query<BookingRow>(
      `${SELECT}
       WHERE b.owner_id = $1
         AND b.status = 'scheduled'
         AND b.start_at >= now()
         AND b.start_at <= now() + interval '24 hours'
       ORDER BY b.start_at ASC, b.id ASC`,
      [actor.id],
    );

    return {
      items: result.rows.map((row) => ({
        ...toBooking(row),
        reminder:
          row.start_at.getTime() - Date.now() <= 60 * 60_000 ? '1h' : '24h',
      })),
    };
  }

  private async transition(actor: Actor, id: string, status: string) {
    const row = await this.findRow(id);

    if (!row || !canViewBooking(actor, row) || !canChangeBooking(actor, row)) {
      throw notFound();
    }

    if (row.status !== 'scheduled') {
      throw invalidStatus('Only scheduled bookings can change status');
    }

    await this.db.query(
      `UPDATE bookings
       SET status = $2, updated_at = now()
       WHERE id = $1`,
      [id, status],
    );

    return this.detail(actor, id);
  }

  private async findRow(id: string): Promise<BookingRow | null> {
    if (!UUID.test(id)) {
      return null;
    }

    const result = await this.db.query<BookingRow>(
      `${SELECT} WHERE b.id = $1`,
      [id],
    );

    return result.rows[0] ?? null;
  }

  private async linkField(
    actor: Actor,
    value: unknown,
    fields: ErrorFields,
    key: 'lead_id' | 'opportunity_id',
  ): Promise<string | null> {
    if (value === undefined || value === null || value === '') {
      return null;
    }

    if (typeof value !== 'string' || !UUID.test(value)) {
      fields[key] = 'Must be a valid record id';
      return null;
    }

    const isLead = key === 'lead_id';
    const table = isLead ? 'leads' : 'opportunities';
    const type = isLead ? 'lead' : 'opportunity';
    const result = await this.db.query<{ owner_id: string | null }>(
      `SELECT owner_id FROM ${table} WHERE id = $1`,
      [value],
    );
    const record = result.rows[0];

    if (
      !record ||
      !canViewRecord(actor, {
        type,
        ownerId: record.owner_id,
      })
    ) {
      fields[key] = 'Record not found or not visible';
      return null;
    }

    return value;
  }
}

function toBooking(row: BookingRow): Booking {
  return {
    id: row.id,
    owner_id: row.owner_id,
    meeting_type: row.meeting_type,
    duration: row.duration,
    start_at: row.start_at,
    end_at: row.end_at,
    status: row.status,
    source: row.source,
    lead_id: row.lead_id,
    opportunity_id: row.opportunity_id,
    prospect_name: row.prospect_name,
    prospect_email: row.prospect_email,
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
    opportunity:
      row.opportunity_id && row.opportunity_title
        ? {
            id: row.opportunity_id,
            title: row.opportunity_title,
            status: row.opportunity_status ?? '',
            stage_name: row.opportunity_stage_name ?? '',
          }
        : null,
  };
}

function canViewBooking(actor: Actor, row: BookingRow): boolean {
  return canViewRecord(actor, {
    type: 'booking',
    ownerId: row.owner_id,
  });
}

function canChangeBooking(actor: Actor, row: BookingRow): boolean {
  return authorize(actor, 'update', {
    type: 'booking',
    ownerId: row.owner_id,
  });
}

function durationFor(meetingType: string): number {
  return (
    MEETING_TYPES.find((entry) => entry.type === meetingType)?.duration ?? 0
  );
}

function one(value: unknown): string | undefined {
  if (Array.isArray(value)) {
    return typeof value[0] === 'string' ? value[0] : undefined;
  }
  return typeof value === 'string' ? value : undefined;
}

function queryDate(
  value: unknown,
  fields: ErrorFields,
  key: string,
): Date | null {
  const text = one(value);

  if (!text) {
    return null;
  }

  if (Number.isNaN(Date.parse(text))) {
    fields[key] = 'Must be a valid date and time';
    return null;
  }

  return new Date(text);
}

function requiredDateTime(
  value: unknown,
  fields: ErrorFields,
  key: string,
): Date {
  if (typeof value !== 'string' || !value.trim()) {
    fields[key] = 'Start time is required';
    return new Date(0);
  }

  if (Number.isNaN(Date.parse(value))) {
    fields[key] = 'Start time must be a valid date and time';
    return new Date(0);
  }

  return new Date(value);
}

function enumField(value: unknown, fields: ErrorFields): string {
  if (typeof value !== 'string' || !durationFor(value)) {
    fields.meeting_type = 'Meeting type must be discovery, demo, or follow_up';
    return '';
  }

  return value;
}

function validation(fields: ErrorFields): ApiError {
  return new ApiError(400, 'validation_error', 'Validation failed', fields);
}

function invalidStatus(message: string): ApiError {
  return new ApiError(409, 'invalid_status', message);
}

function bookingConflict(): ApiError {
  return new ApiError(
    409,
    'booking_conflict',
    'This time is no longer available',
  );
}

function notFound(): ApiError {
  return new ApiError(404, 'not_found', 'Booking not found');
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
