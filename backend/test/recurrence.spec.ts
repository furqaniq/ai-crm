import {
  describeRecurrence,
  nextOccurrence,
  normalizeRecurrence,
} from '../src/activities/recurrence';
import { CronParseError, parseCronCommand } from '../src/agent/cron-command';
import { recurrenceLabel } from '../../frontend/lib/recurrence';

describe('activity recurrence', () => {
  it('parses natural daily and weekly cron commands with a record', () => {
    expect(
      parseCronCommand(
        'every Monday at 9:30am review pipeline for lead "Cron Lead 42"',
      ),
    ).toEqual({
      recurrence: { cadence: 'weekly', day: 1, time: '09:30' },
      subject: 'review pipeline',
      recordSearch: 'Cron Lead 42',
      entity: 'lead',
    });

    expect(
      parseCronCommand('daily at 17:00 check pipeline for Acme'),
    ).toEqual({
      recurrence: { cadence: 'daily', time: '17:00' },
      subject: 'check pipeline',
      recordSearch: 'Acme',
    });

    expect(
      parseCronCommand('weekly on Friday 08:15 send report for deal "Acme renewal"'),
    ).toEqual({
      recurrence: { cadence: 'weekly', day: 5, time: '08:15' },
      subject: 'send report',
      recordSearch: 'Acme renewal',
      entity: 'opportunity',
    });
  });

  it('rejects unparseable cadences and missing records with hints', () => {
    expect(() => parseCronCommand('whenever review pipeline for Acme')).toThrow(
      CronParseError,
    );
    expect(() => parseCronCommand('every Monday review pipeline')).toThrow(
      /Name the lead or deal/,
    );
    expect(() => parseCronCommand('every Monday at 25:00 for Acme')).toThrow(
      /valid time/,
    );
  });

  it('computes the next due occurrence in the recurrence timezone', () => {
    expect(
      nextOccurrence(
        {
          cadence: 'daily',
          time: '09:00',
          timezone: 'UTC',
        },
        new Date('2026-11-04T10:00:00.000Z'),
      ).toISOString(),
    ).toBe('2026-11-05T09:00:00.000Z');

    expect(
      nextOccurrence(
        {
          cadence: 'weekly',
          day: 1,
          time: '09:00',
          timezone: 'UTC',
        },
        new Date('2026-11-04T10:00:00.000Z'),
      ).toISOString(),
    ).toBe('2026-11-09T09:00:00.000Z');

    expect(
      nextOccurrence(
        {
          cadence: 'weekly',
          day: 1,
          time: '09:00',
          timezone: 'America/New_York',
        },
        new Date('2026-03-07T14:00:00.000Z'),
      ).toISOString(),
    ).toBe('2026-03-09T13:00:00.000Z');
  });

  it('normalizes recurrence objects and formats them for display', () => {
    expect(
      normalizeRecurrence(
        { cadence: 'weekly', day: 1, time: '09:00' },
        'Europe/London',
      ),
    ).toEqual({
      cadence: 'weekly',
      day: 1,
      time: '09:00',
      timezone: 'Europe/London',
    });
    expect(
      normalizeRecurrence(
        { cadence: 'weekly', time: '09:00', timezone: 'UTC' },
        'UTC',
      ),
    ).toBeNull();
    expect(
      normalizeRecurrence(
        { cadence: 'daily', time: '09:00', timezone: 'Not/AZone' },
        'UTC',
      ),
    ).toBeNull();

    expect(
      describeRecurrence({
        cadence: 'weekly',
        day: 1,
        time: '09:00',
        timezone: 'UTC',
      }),
    ).toBe('Weekly on Monday at 09:00 (UTC)');
    expect(
      recurrenceLabel({
        cadence: 'daily',
        time: '17:30',
        timezone: 'UTC',
      }),
    ).toBe('Daily at 17:30 (UTC)');
  });
});
