import { Injectable } from '@nestjs/common';
import {
  addDaysToDateKey,
  computeAvailability,
  wallTimeToUtc,
} from '../availability/availability';
import { ApiError, ErrorFields } from '../common/api-error';
import { DatabaseService } from '../database/database.service';
import { Actor } from '../policy/policy';
import { SettingsService } from '../settings/settings.service';
import { MEETING_TYPES } from './bookings.service';

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class AvailabilityService {
  constructor(
    private readonly db: DatabaseService,
    private readonly settings: SettingsService,
  ) {}

  async slots(actor: Actor, query: Record<string, unknown>) {
    const fields: ErrorFields = {};
    let ownerId = actor.id;

    if (actor.role !== 'rep') {
      const owner = one(query.owner)?.trim() ?? 'me';

      if (owner === 'me') {
        ownerId = actor.id;
      } else if (UUID.test(owner)) {
        ownerId = owner;
      } else {
        fields.owner = 'Owner must be a user id or me';
      }
    }

    if (Object.keys(fields).length > 0) {
      throw validation(fields);
    }

    if (actor.role !== 'rep' && ownerId !== actor.id) {
      const user = await this.db.query(
        'SELECT 1 FROM users WHERE id = $1 AND is_active = true',
        [ownerId],
      );

      if (!user.rowCount) {
        throw validation({ owner: 'Owner not found' });
      }
    }

    return this.publicSlots(ownerId, query);
  }

  async publicSlots(
    ownerId: string,
    query: Record<string, unknown>,
  ) {
    const fields: ErrorFields = {};
    const meetingType = one(query.meeting_type)?.trim() ?? '';
    const type = MEETING_TYPES.find((entry) => entry.type === meetingType);
    const from = dateKeyField(query.from, fields, 'from');
    const to = dateKeyField(query.to, fields, 'to');

    if (!type) {
      fields.meeting_type = 'Meeting type must be discovery, demo, or follow_up';
    }

    if (from && to && from > to) {
      fields.from = 'From must be on or before to';
    }

    if (Object.keys(fields).length > 0) {
      throw validation(fields);
    }

    if (!type || !from || !to) {
      throw validation({ from: 'A date range is required' });
    }

    const org = await this.settings.get();
    const timezone = org.timezone;
    const rangeStart = wallTimeToUtc(from, '00:00', timezone);
    const rangeEnd = wallTimeToUtc(addDaysToDateKey(to, 1), '00:00', timezone);

    const bookings = await this.db.query<{
      start_at: Date;
      end_at: Date;
      status: string;
    }>(
      `SELECT start_at, end_at, status
       FROM bookings
       WHERE owner_id = $1
         AND status = 'scheduled'
         AND start_at < $3
         AND end_at > $2`,
      [ownerId, rangeStart, rangeEnd],
    );

    const slots = computeAvailability({
      rangeStart,
      rangeEnd,
      durationMinutes: type.duration,
      workingHours: org.working_hours,
      timezone,
      bookings: bookings.rows.map((row) => ({
        start: row.start_at,
        end: row.end_at,
        status: row.status,
      })),
      now: new Date(),
    });

    return {
      timezone,
      meeting_type: type.type,
      duration: type.duration,
      slots: slots.map((slot) => ({
        start_at: slot.start,
        end_at: slot.end,
      })),
    };
  }
}

function one(value: unknown): string | undefined {
  if (Array.isArray(value)) {
    return typeof value[0] === 'string' ? value[0] : undefined;
  }
  return typeof value === 'string' ? value : undefined;
}

function dateKeyField(
  value: unknown,
  fields: ErrorFields,
  key: string,
): string | null {
  const text = one(value)?.trim();

  if (!text || !/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    fields[key] = 'Date must use YYYY-MM-DD';
    return null;
  }

  const parsed = new Date(`${text}T00:00:00.000Z`);

  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== text
  ) {
    fields[key] = 'Date must use YYYY-MM-DD';
    return null;
  }

  return text;
}

function validation(fields: ErrorFields): ApiError {
  return new ApiError(400, 'validation_error', 'Validation failed', fields);
}
