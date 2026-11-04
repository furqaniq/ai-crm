import {
  addDaysToDateKey,
  wallTimeToUtc,
  zonedDateKey,
} from '../availability/availability';

export type RecurrenceCadence = 'daily' | 'weekly';

export interface Recurrence {
  cadence: RecurrenceCadence;
  day?: number;
  time: string;
  timezone: string;
}

export const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function normalizeRecurrence(
  value: unknown,
  defaultTimezone: string,
): Recurrence | null {
  if (typeof value === 'string') {
    try {
      return normalizeRecurrence(JSON.parse(value), defaultTimezone);
    } catch {
      return null;
    }
  }

  if (typeof value !== 'object' || value === null) {
    return null;
  }

  const candidate = value as Record<string, unknown>;
  const cadence = candidate.cadence;
  const time = candidate.time;
  const timezone =
    typeof candidate.timezone === 'string' && candidate.timezone.trim()
      ? candidate.timezone.trim()
      : defaultTimezone;

  if (cadence !== 'daily' && cadence !== 'weekly') {
    return null;
  }

  if (typeof time !== 'string' || !TIME.test(time)) {
    return null;
  }

  if (!validTimezone(timezone)) {
    return null;
  }

  if (cadence === 'daily') {
    return { cadence, time, timezone };
  }

  const day = candidate.day;

  if (!Number.isInteger(day) || (day as number) < 0 || (day as number) > 6) {
    return null;
  }

  return { cadence, day: day as number, time, timezone };
}

export function nextOccurrence(recurrence: Recurrence, after: Date): Date {
  let dateKey = zonedDateKey(after, recurrence.timezone);

  for (let offset = 0; offset <= 14; offset += 1) {
    const occurrence = wallTimeToUtc(
      dateKey,
      recurrence.time,
      recurrence.timezone,
    );
    const matchesDay =
      recurrence.cadence === 'daily' ||
      weekdayForDateKey(dateKey) === recurrence.day;

    if (matchesDay && occurrence.getTime() > after.getTime()) {
      return occurrence;
    }

    dateKey = addDaysToDateKey(dateKey, 1);
  }

  return wallTimeToUtc(
    addDaysToDateKey(zonedDateKey(after, recurrence.timezone), 1),
    recurrence.time,
    recurrence.timezone,
  );
}

export function describeRecurrence(recurrence: Recurrence): string {
  if (recurrence.cadence === 'daily') {
    return `Daily at ${recurrence.time} (${recurrence.timezone})`;
  }

  return `Weekly on ${WEEKDAY_NAMES[recurrence.day ?? 0]} at ${
    recurrence.time
  } (${recurrence.timezone})`;
}

export function weekdayForDateKey(dateKey: string): number {
  const [year, month, day] = dateKey.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day, 12)).getUTCDay();
}

function validTimezone(timezone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone }).format();
    return true;
  } catch {
    return false;
  }
}
