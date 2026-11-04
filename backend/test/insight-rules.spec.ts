import {
  deriveInsights,
  InsightLead,
  InsightOpportunity,
} from '../src/insights/rules';

const NOW = new Date('2026-11-04T12:00:00.000Z');

function daysAgo(days: number): Date {
  return new Date(NOW.getTime() - days * 86_400_000);
}

function lead(overrides: Partial<InsightLead> = {}): InsightLead {
  return {
    id: 'lead-1',
    first_name: 'Nora',
    last_name: 'Unassigned',
    owner_id: null,
    status: 'new',
    created_at: daysAgo(3),
    ...overrides,
  };
}

function opportunity(
  overrides: Partial<InsightOpportunity> = {},
): InsightOpportunity {
  return {
    id: 'opp-1',
    title: 'Test deal',
    value: 1000,
    stage_id: 'stage-1',
    stage_name: 'New',
    created_at: daysAgo(20),
    updated_at: daysAgo(2),
    last_activity_at: daysAgo(1),
    ...overrides,
  };
}

describe('insight derivation rules', () => {
  it('derives unassigned leads, stale deals, stuck deals, and high-value no-touch deals', () => {
    const leads: InsightLead[] = [
      lead(),
      lead({
        id: 'lead-2',
        first_name: 'Owned',
        last_name: 'Lead',
        owner_id: 'rep-1',
      }),
    ];
    const opportunities: InsightOpportunity[] = [
      opportunity({
        id: 'stale',
        title: 'Low value stale',
        value: 1000,
        stage_id: 'stage-1',
        stage_name: 'New',
        created_at: daysAgo(30),
        updated_at: daysAgo(30),
        last_activity_at: daysAgo(20),
      }),
      opportunity({
        id: 'high',
        title: 'High value quiet',
        value: 10000,
        stage_id: 'stage-2',
        stage_name: 'Proposal',
        created_at: daysAgo(20),
        updated_at: daysAgo(15),
        last_activity_at: daysAgo(10),
      }),
      opportunity({
        id: 'stuck',
        title: 'Slow negotiation',
        value: 3000,
        stage_id: 'stage-3',
        stage_name: 'Negotiation',
        created_at: daysAgo(40),
        updated_at: daysAgo(20),
        last_activity_at: daysAgo(1),
      }),
      opportunity({
        id: 'fresh',
        title: 'Moving negotiation',
        value: 3000,
        stage_id: 'stage-3',
        stage_name: 'Negotiation',
        created_at: daysAgo(20),
        updated_at: daysAgo(2),
        last_activity_at: daysAgo(1),
      }),
    ];

    const insights = deriveInsights({
      now: NOW,
      leads,
      opportunities,
      currency: 'USD',
    });

    expect(insights).toHaveLength(4);

    const unassigned = insights.find(
      (insight) => insight.type === 'unassigned_lead',
    );
    expect(unassigned).toMatchObject({
      severity: 'info',
      related_type: 'lead',
      related_id: 'lead-1',
      related_at: daysAgo(3),
    });
    expect(unassigned?.message).toContain('Nora Unassigned');

    const stale = insights.find((insight) => insight.type === 'stale_deal');
    expect(stale).toMatchObject({
      severity: 'warning',
      related_type: 'opportunity',
      related_id: 'stale',
      related_at: daysAgo(20),
    });
    expect(stale?.message).toContain('Low value stale');
    expect(stale?.message).toContain('20 days');

    const highValue = insights.find(
      (insight) => insight.type === 'high_value_no_touch',
    );
    expect(highValue).toMatchObject({
      severity: 'critical',
      related_id: 'high',
    });
    expect(highValue?.message).toContain('$10,000');
    expect(highValue?.message).toContain('10 days');

    const stuck = insights.find((insight) => insight.type === 'deal_stuck');
    expect(stuck).toMatchObject({
      severity: 'warning',
      related_id: 'stuck',
    });
    expect(stuck?.message).toContain('20 days');
    expect(stuck?.message).toContain('11-day average');

    expect(
      insights.some((insight) => insight.related_id === 'fresh'),
    ).toBe(false);
    expect(
      insights.some((insight) => insight.related_id === 'lead-2'),
    ).toBe(false);
  });

  it('keeps the strongest alert per related record', () => {
    const insights = deriveInsights({
      now: NOW,
      leads: [],
      opportunities: [
        opportunity({
          id: 'both',
          title: 'High value and stale',
          value: 20000,
          stage_id: 'stage-1',
          stage_name: 'Proposal',
          created_at: daysAgo(40),
          updated_at: daysAgo(25),
          last_activity_at: daysAgo(25),
        }),
        opportunity({
          id: 'reference',
          title: 'Fresh reference',
          value: 1000,
          stage_id: 'stage-1',
          stage_name: 'Proposal',
          created_at: daysAgo(5),
          updated_at: daysAgo(1),
          last_activity_at: daysAgo(1),
        }),
      ],
      currency: 'USD',
    });

    expect(insights).toHaveLength(1);
    expect(insights[0]).toMatchObject({
      type: 'high_value_no_touch',
      related_id: 'both',
    });
  });

  it('treats a deal with no recorded activity as untouched since creation', () => {
    const insights = deriveInsights({
      now: NOW,
      leads: [],
      opportunities: [
        opportunity({
          id: 'no-activity',
          title: 'Never touched',
          created_at: daysAgo(22),
          updated_at: daysAgo(22),
          last_activity_at: null,
        }),
        opportunity({
          id: 'reference',
          title: 'Recently touched',
          value: 5000,
          stage_id: 'stage-2',
          stage_name: 'Qualified',
          created_at: daysAgo(5),
          updated_at: daysAgo(5),
          last_activity_at: daysAgo(1),
        }),
      ],
      currency: 'USD',
    });

    expect(insights).toEqual([
      expect.objectContaining({
        type: 'stale_deal',
        related_id: 'no-activity',
        related_at: daysAgo(22),
      }),
    ]);
  });
});
