export interface WorkingHours {
  days: number[];
  start: string;
  end: string;
}

export interface TimeInterval {
  start: Date;
  end: Date;
  status?: string;
}

export interface AvailabilityInput {
  rangeStart: Date;
  rangeEnd: Date;
  durationMinutes: number;
  workingHours: WorkingHours;
  timezone: string;
  bookings: TimeInterval[];
  now?: Date;
  intervalMinutes?: number;
}

export interface Slot {
  start: Date;
  end: Date;
}

const NON_BLOCKING = new Set(['cancelled', 'completed', 'no_show']);

export function computeAvailability(input: AvailabilityInput): Slot[] {
  const {
    rangeStart,
    rangeEnd,
    durationMinutes,
    workingHours,
    timezone,
    bookings,
  } = input;
  const intervalMinutes = input.intervalMinutes ?? 15;
  const now = input.now;
  const durationMs = durationMinutes * 60_000;
  const intervalMs = intervalMinutes * 60_000;

  if (
    durationMs <= 0 ||
    intervalMs <= 0 ||
    rangeStart.getTime() >= rangeEnd.getTime() ||
    !validTime(workingHours.start) ||
    !validTime(workingHours.end) ||
    workingHours.start >= workingHours.end
  ) {
    return [];
  }

  const blocking = bookings.filter(isBlocking);
  const slots: Slot[] = [];
  let dateKey = zonedDateKey(rangeStart, timezone);
  const lastKey = zonedDateKey(rangeEnd, timezone);

  while (dateKey <= lastKey) {
    if (workingHours.days.includes(isoWeekday(dateKey))) {
      const dayStart = wallTimeToUtc(dateKey, workingHours.start, timezone);
      const dayEnd = wallTimeToUtc(dateKey, workingHours.end, timezone);

      for (
        let start = dayStart.getTime();
        start + durationMs <= dayEnd.getTime();
        start += intervalMs
      ) {
        const slotStart = new Date(start);
        const slotEnd = new Date(start + durationMs);

        if (
          slotStart.getTime() < rangeStart.getTime() ||
          slotEnd.getTime() > rangeEnd.getTime()
        ) {
          continue;
        }

        if (now && slotStart.getTime() < now.getTime()) {
          continue;
        }

        if (hasConflict(slotStart, slotEnd, blocking)) {
          continue;
        }

        slots.push({ start: slotStart, end: slotEnd });
      }
    }

    dateKey = addDaysToDateKey(dateKey, 1);
  }

  return slots;
}

export function hasConflict(
  start: Date,
  end: Date,
  bookings: TimeInterval[],
): boolean {
  if (start.getTime() >= end.getTime()) {
    return false;
  }

  return bookings.some(
    (booking) =>
      isBlocking(booking) &&
      start.getTime() < booking.end.getTime() &&
      end.getTime() > booking.start.getTime(),
  );
}

export function zonedDateKey(value: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(value);
  const year = parts.find((part) => part.type === 'year')?.value ?? '1970';
  const month = parts.find((part) => part.type === 'month')?.value ?? '01';
  const day = parts.find((part) => part.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function wallTimeToUtc(
  dateKey: string,
  time: string,
  timeZone: string,
): Date {
  const [year, month, day] = dateKey.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  const desired = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  let utc = desired;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date(utc));
    const value = (type: string) =>
      Number(parts.find((part) => part.type === type)?.value ?? 0);
    const represented = Date.UTC(
      value('year'),
      value('month') - 1,
      value('day'),
      value('hour'),
      value('minute'),
      value('second'),
    );
    const difference = represented - desired;

    if (difference === 0) {
      break;
    }

    utc -= difference;
  }

  return new Date(utc);
}

export function addDaysToDateKey(dateKey: string, days: number): string {
  const [year, month, day] = dateKey.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days, 12));
  return date.toISOString().slice(0, 10);
}

function isoWeekday(dateKey: string): number {
  const [year, month, day] = dateKey.split('-').map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return weekday === 0 ? 7 : weekday;
}

function isBlocking(booking: TimeInterval): boolean {
  return !booking.status || !NON_BLOCKING.has(booking.status);
}

function validTime(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}
