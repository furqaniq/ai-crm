import { Injectable } from '@nestjs/common';
import { ApiError, ErrorFields } from '../common/api-error';
import { DatabaseService } from '../database/database.service';

export interface WorkingHours {
  days: number[];
  start: string;
  end: string;
}

export interface OrgSettings {
  org_name: string;
  timezone: string;
  currency: string;
  working_hours: WorkingHours;
}

const DEFAULTS: OrgSettings = {
  org_name: 'Relay',
  timezone: 'UTC',
  currency: 'USD',
  working_hours: { days: [1, 2, 3, 4, 5], start: '09:00', end: '17:00' },
};

const KEYS = Object.keys(DEFAULTS) as (keyof OrgSettings)[];

@Injectable()
export class SettingsService {
  constructor(private readonly db: DatabaseService) {}

  async get(): Promise<OrgSettings> {
    const result = await this.db.query<{ key: string; value: unknown }>(
      'SELECT key, value FROM settings',
    );
    const settings: Record<string, unknown> = { ...DEFAULTS };

    for (const row of result.rows) {
      if (KEYS.includes(row.key as keyof OrgSettings)) {
        settings[row.key] = row.value;
      }
    }

    return settings as unknown as OrgSettings;
  }

  async update(body: Record<string, unknown>): Promise<OrgSettings> {
    const fields: ErrorFields = {};
    const updates: Partial<OrgSettings> = {};

    if ('org_name' in body) {
      const orgName = typeof body.org_name === 'string' ? body.org_name.trim() : '';
      if (!orgName) {
        fields.org_name = 'Organization name is required';
      } else {
        updates.org_name = orgName;
      }
    }

    if ('timezone' in body) {
      const timezone = typeof body.timezone === 'string' ? body.timezone.trim() : '';
      if (!timezone) {
        fields.timezone = 'Timezone is required';
      } else {
        updates.timezone = timezone;
      }
    }

    if ('currency' in body) {
      const currency = typeof body.currency === 'string' ? body.currency.trim() : '';
      if (!/^[A-Z]{3}$/.test(currency)) {
        fields.currency = 'Currency must be a 3-letter code';
      } else {
        updates.currency = currency;
      }
    }

    if ('working_hours' in body) {
      const hours = parseWorkingHours(body.working_hours);
      if (!hours) {
        fields.working_hours =
          'Working hours need days (1-7), start and end in HH:MM';
      } else {
        updates.working_hours = hours;
      }
    }

    if (Object.keys(fields).length > 0) {
      throw new ApiError(400, 'validation_error', 'Validation failed', fields);
    }

    for (const [key, value] of Object.entries(updates)) {
      await this.db.query(
        `INSERT INTO settings (key, value)
         VALUES ($1, $2::jsonb)
         ON CONFLICT (key)
         DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
        [key, JSON.stringify(value)],
      );
    }

    return this.get();
  }
}

function parseWorkingHours(value: unknown): WorkingHours | null {
  if (typeof value !== 'object' || value === null) {
    return null;
  }

  const candidate = value as Record<string, unknown>;
  const days = candidate.days;
  const start = candidate.start;
  const end = candidate.end;

  if (
    !Array.isArray(days) ||
    days.length === 0 ||
    !days.every(
      (day) => Number.isInteger(day) && (day as number) >= 1 && (day as number) <= 7,
    )
  ) {
    return null;
  }

  if (
    typeof start !== 'string' ||
    typeof end !== 'string' ||
    !isTime(start) ||
    !isTime(end) ||
    start >= end
  ) {
    return null;
  }

  return { days: days as number[], start, end };
}

function isTime(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}
