import {
  bandFor,
  LeadScoreInput,
  scoreLead,
} from '../src/scoring/lead-scoring';

const NOW = new Date('2026-11-04T12:00:00.000Z');

function input(overrides: Partial<LeadScoreInput['lead']> = {}, activity: LeadScoreInput['activity'] = { count: 0, last_at: null }): LeadScoreInput {
  return {
    lead: {
      company: null,
      email: null,
      phone: null,
      source: 'import',
      status: 'new',
      tags: [],
      notes: null,
      ...overrides,
    },
    activity,
    now: NOW,
  };
}

describe('lead scoring', () => {
  it('scores a complete referral lead with recent activity and value signals at 100', () => {
    const result = scoreLead(
      input(
        {
          company: 'Analytical Engines',
          email: 'ada@example.com',
          phone: '+1 555 0100',
          source: 'referral',
          status: 'qualified',
          tags: ['enterprise', 'vip', 'high-value', 'priority'],
          notes: 'Budget approved.',
        },
        { count: 3, last_at: new Date('2026-11-03T12:00:00.000Z') },
      ),
    );

    expect(result.value).toBe(100);
    expect(result.band).toBe('hot');
    expect(result.reasons).toHaveLength(4);
    expect(result.reasons[0]).toMatch(/^Firmographic fit/);
    expect(result.reasons[1]).toMatch(/^Engagement/);
    expect(result.reasons[2]).toMatch(/^Source quality/);
    expect(result.reasons[3]).toMatch(/^Value signal/);
  });

  it('scores an empty manual lead low and inactive', () => {
    const result = scoreLead(input({ source: 'manual' }));

    expect(result.value).toBe(10);
    expect(result.band).toBe('inactive');
    expect(result.reasons).toHaveLength(4);
  });

  it('produces a warm score for a moderately complete web lead', () => {
    const result = scoreLead(
      input(
        {
          company: 'Northwind',
          email: 'northwind@example.com',
          phone: '+1 555 0101',
          notes: 'Asked for pricing.',
          source: 'web',
          status: 'contacted',
          tags: ['priority'],
        },
        { count: 1, last_at: new Date('2026-10-25T12:00:00.000Z') },
      ),
    );

    expect(result.value).toBe(69);
    expect(result.band).toBe('warm');
  });

  it('produces a cold score for a stale outbound lead', () => {
    const result = scoreLead(
      input(
        {
          company: 'Old Co',
          email: 'old@example.com',
          phone: '+1 555 0102',
          tags: ['legacy'],
          source: 'outbound',
          status: 'contacted',
        },
        { count: 1, last_at: new Date('2026-08-01T12:00:00.000Z') },
      ),
    );

    expect(result.value).toBe(41);
    expect(result.band).toBe('cold');
  });

  it('maps scores to bands at each boundary', () => {
    expect(bandFor(100)).toBe('hot');
    expect(bandFor(80)).toBe('hot');
    expect(bandFor(79)).toBe('warm');
    expect(bandFor(60)).toBe('warm');
    expect(bandFor(59)).toBe('cold');
    expect(bandFor(40)).toBe('cold');
    expect(bandFor(39)).toBe('inactive');
    expect(bandFor(0)).toBe('inactive');
  });

  it('rewards recent activity more than older activity', () => {
    const scoreAt = (daysAgo: number) =>
      scoreLead(
        input(
          {},
          {
            count: 1,
            last_at: new Date(
              NOW.getTime() - daysAgo * 24 * 60 * 60 * 1000,
            ),
          },
        ),
      ).value;

    expect(scoreAt(2)).toBe(36);
    expect(scoreAt(5)).toBe(30);
    expect(scoreAt(10)).toBe(22);
    expect(scoreAt(20)).toBe(14);
    expect(scoreAt(60)).toBe(6);
  });

  it('orders sources by quality', () => {
    const scoreFor = (source: string) =>
      scoreLead(input({ source })).value;

    expect(scoreFor('referral')).toBe(20);
    expect(scoreFor('web')).toBe(16);
    expect(scoreFor('outbound')).toBe(12);
    expect(scoreFor('manual')).toBe(10);
    expect(scoreFor('api')).toBe(8);
    expect(scoreFor('import')).toBe(6);
    expect(scoreFor('other')).toBe(4);
  });

  it('caps value signals at 20 points', () => {
    const result = scoreLead(
      input({
        source: 'import',
        status: 'qualified',
        tags: ['enterprise', 'vip', 'high-value', 'priority'],
      }),
    );

    expect(result.value).toBe(29);
    expect(result.reasons[3]).toContain('(+20)');
  });

  it('is deterministic and does not mutate its input', () => {
    const first = input(
      { company: 'Acme', email: 'acme@example.com' },
      { count: 2, last_at: new Date('2026-11-01T12:00:00.000Z') },
    );
    const snapshot = JSON.stringify(first);
    const a = scoreLead(first);
    const b = scoreLead(first);

    expect(a).toEqual(b);
    expect(JSON.stringify(first)).toBe(snapshot);
  });
});
