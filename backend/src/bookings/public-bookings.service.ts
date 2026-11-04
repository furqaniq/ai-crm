import { Injectable } from '@nestjs/common';
import { zonedDateKey } from '../availability/availability';
import { ApiError, ErrorFields } from '../common/api-error';
import { DatabaseService } from '../database/database.service';
import { SettingsService } from '../settings/settings.service';
import { AvailabilityService } from './availability.service';
import { MEETING_TYPES } from './bookings.service';

interface PublicOwner {
  id: string;
  name: string;
}

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RATE_WINDOW_MS = 3_600_000;
const RATE_LIMIT = 10;

@Injectable()
export class PublicBookingsService {
  private readonly attempts = new Map<
    string,
    { count: number; resetAt: number }
  >();

  constructor(
    private readonly db: DatabaseService,
    private readonly settings: SettingsService,
    private readonly availability: AvailabilityService,
  ) {}

  async config(token: string) {
    const owner = await this.findOwner(token);
    const org = await this.settings.get();

    return {
      owner: { name: owner.name },
      org_name: org.org_name,
      timezone: org.timezone,
      working_hours: org.working_hours,
      meeting_types: MEETING_TYPES.map((entry) => ({ ...entry })),
    };
  }

  async slots(token: string, query: Record<string, unknown>) {
    const owner = await this.findOwner(token);
    return this.availability.publicSlots(owner.id, query);
  }

  async create(
    token: string,
    body: Record<string, unknown>,
    ip: string,
  ) {
    this.checkRateLimit(ip);
    const owner = await this.findOwner(token);
    const fields: ErrorFields = {};

    const meetingType =
      typeof body.meeting_type === 'string' ? body.meeting_type : '';
    const type = MEETING_TYPES.find((entry) => entry.type === meetingType);
    const startAt = dateTimeField(body.start_at, fields);
    const prospectName = textField(
      body.prospect_name,
      'Name is required',
      fields,
      'prospect_name',
      200,
    );
    const prospectEmail = emailField(body.prospect_email, fields);

    if (!type) {
      fields.meeting_type = 'Meeting type must be discovery, demo, or follow_up';
    }

    if (Object.keys(fields).length > 0) {
      throw validation(fields);
    }

    if (!type || !startAt) {
      throw validation({ start_at: 'Choose an available slot' });
    }

    const org = await this.settings.get();
    const dateKey = zonedDateKey(startAt, org.timezone);
    const available = await this.availability.publicSlots(owner.id, {
      meeting_type: type.type,
      from: dateKey,
      to: dateKey,
    });
    const match = available.slots.find(
      (slot) => slot.start_at.getTime() === startAt.getTime(),
    );

    if (!match) {
      throw new ApiError(
        409,
        'slot_unavailable',
        'That slot is no longer available',
      );
    }

    const duration = type.duration;
    const endAt = new Date(startAt.getTime() + duration * 60_000);

    const bookingId = await this.db.transaction(async (client) => {
      await client.query(
        'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
        [owner.id],
      );

      const conflict = await client.query(
        `SELECT 1 FROM bookings
         WHERE owner_id = $1
           AND status = 'scheduled'
           AND end_at > $2
           AND start_at < $3
         LIMIT 1`,
        [owner.id, startAt, endAt],
      );

      if (conflict.rowCount) {
        throw new ApiError(
          409,
          'slot_unavailable',
          'That slot is no longer available',
        );
      }

      const result = await client.query<{ id: string }>(
        `INSERT INTO bookings (
           owner_id, meeting_type, duration, start_at, end_at,
           source, prospect_name, prospect_email
         )
         VALUES ($1, $2, $3, $4, $5, 'public', $6, $7)
         RETURNING id`,
        [
          owner.id,
          type.type,
          duration,
          startAt,
          endAt,
          prospectName,
          prospectEmail,
        ],
      );

      return result.rows[0].id;
    });

    return {
      booking: {
        id: bookingId,
        meeting_type: type.type,
        duration,
        start_at: startAt,
        end_at: endAt,
        status: 'scheduled',
        source: 'public',
        owner: { name: owner.name },
        prospect_name: prospectName,
        prospect_email: prospectEmail,
      },
    };
  }

  private async findOwner(token: string): Promise<PublicOwner> {
    if (!UUID.test(token)) {
      throw notFound();
    }

    const result = await this.db.query<PublicOwner>(
      `SELECT id, name FROM users
       WHERE booking_token = $1 AND is_active = true`,
      [token],
    );
    const owner = result.rows[0];

    if (!owner) {
      throw notFound();
    }

    return owner;
  }

  private checkRateLimit(ip: string): void {
    const now = Date.now();
    const entry = this.attempts.get(ip);

    if (!entry || entry.resetAt <= now) {
      this.attempts.set(ip, {
        count: 1,
        resetAt: now + RATE_WINDOW_MS,
      });
      return;
    }

    entry.count += 1;

    if (entry.count > RATE_LIMIT) {
      throw new ApiError(429, 'rate_limited', 'Too many booking attempts');
    }
  }
}

function textField(
  value: unknown,
  message: string,
  fields: ErrorFields,
  key: string,
  maxLength: number,
): string {
  if (typeof value !== 'string' || !value.trim()) {
    fields[key] = message;
    return '';
  }

  const trimmed = value.trim();

  if (trimmed.length > maxLength) {
    fields[key] = `Must be ${maxLength} characters or fewer`;
    return '';
  }

  return trimmed;
}

function emailField(value: unknown, fields: ErrorFields): string {
  const email = textField(
    value,
    'Email is required',
    fields,
    'prospect_email',
    320,
  );

  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    fields.prospect_email = 'Enter a valid email';
  }

  return email.toLowerCase();
}

function dateTimeField(value: unknown, fields: ErrorFields): Date | null {
  if (typeof value !== 'string' || !value.trim()) {
    fields.start_at = 'Choose an available slot';
    return null;
  }

  if (Number.isNaN(Date.parse(value))) {
    fields.start_at = 'Choose a valid slot';
    return null;
  }

  return new Date(value);
}

function validation(fields: ErrorFields): ApiError {
  return new ApiError(400, 'validation_error', 'Validation failed', fields);
}

function notFound(): ApiError {
  return new ApiError(404, 'not_found', 'Booking link not found');
}
