import { Recurrence } from '../activities/recurrence';

export type CronEntity = 'lead' | 'opportunity';

export interface ParsedCronCommand {
  recurrence: Omit<Recurrence, 'timezone'>;
  subject: string;
  recordSearch: string;
  entity?: CronEntity;
}

export class CronParseError extends Error {}

const WEEKDAYS: Record<string, number> = {
  sunday: 0,
  sun: 0,
  monday: 1,
  mon: 1,
  tuesday: 2,
  tue: 2,
  tues: 2,
  wednesday: 3,
  wed: 3,
  thursday: 4,
  thu: 4,
  thur: 4,
  thurs: 4,
  friday: 5,
  fri: 5,
  saturday: 6,
  sat: 6,
};

const WEEKDAY_PATTERN =
  'sunday|sun|monday|mon|tuesday|tue|tues|wednesday|wed|thursday|thu|thur|thurs|friday|fri|saturday|sat';

export function parseCronCommand(raw: string): ParsedCronCommand {
  let text = raw.trim().replace(/\s+/g, ' ');

  if (!text) {
    throw new CronParseError(
      'Add a schedule, for example /cron every Monday at 09:00 review pipeline for "Harborline"',
    );
  }

  let recordSearch = '';
  let entity: CronEntity | undefined;

  const quoted = [...text.matchAll(/"([^"]+)"|'([^']+)'/g)];
  const lastQuote = quoted.at(-1);

  if (lastQuote && lastQuote.index !== undefined) {
    recordSearch = (lastQuote[1] ?? lastQuote[2] ?? '').trim();
    const prefix = text.slice(0, lastQuote.index);
    const target = prefix.match(
      /\b(?:for|with|on)\s+(?:the\s+)?(lead|prospect|deal|opportunity)?\s*$/i,
    );

    if (target) {
      entity = entityFor(target[1]);
      text = `${prefix.slice(0, target.index ?? 0)} ${text.slice(
        lastQuote.index + lastQuote[0].length,
      )}`;
    } else {
      text = `${prefix} ${text.slice(
        lastQuote.index + lastQuote[0].length,
      )}`;
    }
  }

  let cadence: 'daily' | 'weekly';
  let day: number | undefined;
  const daily = text.match(/\b(daily|every\s+day|each\s+day)\b/i);

  if (daily) {
    cadence = 'daily';
    text = removeMatch(text, daily);
  } else {
    const weekly = text.match(
      new RegExp(
        `\\b(?:(?:every|each|weekly\\s+on|weekly)\\s+)(${WEEKDAY_PATTERN})\\b`,
        'i',
      ),
    );

    if (!weekly) {
      throw new CronParseError(
        'Use a daily or weekly cadence, for example “every Monday at 09:00”',
      );
    }

    const weekday = WEEKDAYS[weekly[1].toLowerCase()];

    if (weekday === undefined) {
      throw new CronParseError(
        'Use a weekday name, for example “every Monday”',
      );
    }

    cadence = 'weekly';
    day = weekday;
    text = removeMatch(text, weekly);
  }

  const time = parseTime(text);

  if (time) {
    text = removeMatch(text, time.match);
  }

  if (!recordSearch) {
    const target = text.match(
      /\bfor\s+(?:the\s+)?(lead|prospect|deal|opportunity)?\s*(.+)$/i,
    );

    if (target) {
      entity = entityFor(target[1]);
      recordSearch = target[2].trim();
      text = text.slice(0, target.index ?? 0);
    } else {
      const withTarget = text.match(
        /\bwith\s+(?:the\s+)?(lead|prospect|deal|opportunity)?\s*(.+)$/i,
      );

      if (withTarget) {
        entity = entityFor(withTarget[1]);
        recordSearch = withTarget[2].trim();
        text = text.slice(0, withTarget.index ?? 0);
      }
    }
  }

  const subject =
    text
      .replace(/\b(?:for|with|on)\s*$/i, '')
      .replace(/^[\s,;:–—-]+|[\s,;:–—-]+$/g, '')
      .trim() || 'Recurring check-in';

  if (!recordSearch) {
    throw new CronParseError(
      'Name the lead or deal to attach the schedule to, for example for "Harborline"',
    );
  }

  return {
    recurrence: {
      cadence,
      ...(cadence === 'weekly' ? { day } : {}),
      time: time?.value ?? '09:00',
    },
    subject,
    recordSearch,
    ...(entity ? { entity } : {}),
  };
}

function parseTime(
  text: string,
): { value: string; match: RegExpMatchArray } | null {
  const patterns = [
    /\bat\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i,
    /\b(\d{1,2}):(\d{2})\s*(am|pm)?\b/i,
    /\b(\d{1,2})\s*(am|pm)\b/i,
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);

    if (!match) {
      continue;
    }

    const hourValue = Number(match[1]);
    const minute = Number(match[2] ?? '0');
    const meridiem = match[3]?.toLowerCase();
    let hour = hourValue;

    if (meridiem) {
      if (hourValue < 1 || hourValue > 12) {
        throw new CronParseError('Use a 12-hour time like 9am or 2:30pm');
      }

      hour = hourValue % 12;

      if (meridiem === 'pm') {
        hour += 12;
      }
    }

    if (hour < 0 || hour > 23 || minute < 0 || minute > 59) {
      throw new CronParseError('Use a valid time like 09:00 or 2:30pm');
    }

    return {
      value: `${String(hour).padStart(2, '0')}:${String(minute).padStart(
        2,
        '0',
      )}`,
      match,
    };
  }

  return null;
}

function removeMatch(text: string, match: RegExpMatchArray): string {
  if (match.index === undefined) {
    return text;
  }

  return `${text.slice(0, match.index)} ${text.slice(
    match.index + match[0].length,
  )}`;
}

function entityFor(value: string | undefined): CronEntity | undefined {
  if (!value) {
    return undefined;
  }

  const lower = value.toLowerCase();
  return lower === 'deal' || lower === 'opportunity'
    ? 'opportunity'
    : 'lead';
}
