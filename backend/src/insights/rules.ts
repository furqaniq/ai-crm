export type InsightSeverity = 'info' | 'warning' | 'critical';

export type InsightType =
  | 'unassigned_lead'
  | 'stale_deal'
  | 'deal_stuck'
  | 'high_value_no_touch';

export interface InsightLead {
  id: string;
  first_name: string;
  last_name: string;
  owner_id: string | null;
  status: string;
  created_at: Date;
}

export interface InsightOpportunity {
  id: string;
  title: string;
  value: number;
  stage_id: string;
  stage_name: string;
  created_at: Date;
  updated_at: Date;
  last_activity_at: Date | null;
}

export interface DerivedInsight {
  type: InsightType;
  message: string;
  severity: InsightSeverity;
  related_type: 'lead' | 'opportunity';
  related_id: string;
  related_at: Date;
}

export interface DeriveInsightsInput {
  now: Date;
  leads: InsightLead[];
  opportunities: InsightOpportunity[];
  currency: string;
}

const DAY_MS = 86_400_000;
const STALE_DAYS = 14;
const STALE_CRITICAL_DAYS = 30;
const HIGH_VALUE_DAYS = 7;
const STUCK_MIN_DAYS = 2;

export function deriveInsights({
  now,
  leads,
  opportunities,
  currency,
}: DeriveInsightsInput): DerivedInsight[] {
  const insights: DerivedInsight[] = [];
  const highValueIds = new Set<string>();
  const median = medianValue(opportunities);

  for (const opportunity of opportunities) {
    const touchedAt = lastTouchedAt(opportunity);
    const noTouchAge = age(now, touchedAt);

    if (
      opportunity.value >= median &&
      noTouchAge > HIGH_VALUE_DAYS * DAY_MS
    ) {
      highValueIds.add(opportunity.id);
      insights.push({
        type: 'high_value_no_touch',
        message: `High-value deal ${opportunity.title} (${money(
          opportunity.value,
          currency,
        )}) has had no activity for ${days(noTouchAge)}.`,
        severity: 'critical',
        related_type: 'opportunity',
        related_id: opportunity.id,
        related_at: touchedAt,
      });
    }
  }

  for (const opportunity of opportunities) {
    if (highValueIds.has(opportunity.id)) {
      continue;
    }

    const touchedAt = lastTouchedAt(opportunity);
    const noTouchAge = age(now, touchedAt);

    if (noTouchAge > STALE_DAYS * DAY_MS) {
      insights.push({
        type: 'stale_deal',
        message: `${opportunity.title} has had no activity for ${days(
          noTouchAge,
        )} while still open.`,
        severity:
          noTouchAge > STALE_CRITICAL_DAYS * DAY_MS ? 'critical' : 'warning',
        related_type: 'opportunity',
        related_id: opportunity.id,
        related_at: touchedAt,
      });
    }
  }

  const byStage = new Map<string, InsightOpportunity[]>();

  for (const opportunity of opportunities) {
    const list = byStage.get(opportunity.stage_id) ?? [];
    list.push(opportunity);
    byStage.set(opportunity.stage_id, list);
  }

  for (const list of byStage.values()) {
    const average =
      list.reduce(
        (sum, opportunity) => sum + age(now, opportunity.updated_at),
        0,
      ) / list.length;

    for (const opportunity of list) {
      const tenure = age(now, opportunity.updated_at);

      if (
        tenure > STUCK_MIN_DAYS * DAY_MS &&
        tenure > average
      ) {
        insights.push({
          type: 'deal_stuck',
          message: `${opportunity.title} has been in ${
            opportunity.stage_name
          } for ${days(tenure)}, above the ${Math.max(
            1,
            Math.round(average / DAY_MS),
          )}-day average for this stage.`,
          severity: 'warning',
          related_type: 'opportunity',
          related_id: opportunity.id,
          related_at: opportunity.updated_at,
        });
      }
    }
  }

  for (const lead of leads) {
    if (lead.owner_id !== null) {
      continue;
    }

    insights.push({
      type: 'unassigned_lead',
      message: `${lead.first_name} ${lead.last_name} has no owner.`,
      severity: 'info',
      related_type: 'lead',
      related_id: lead.id,
      related_at: lead.created_at,
    });
  }

  return dedupeByRelatedRecord(insights);
}

function dedupeByRelatedRecord(insights: DerivedInsight[]): DerivedInsight[] {
  const best = new Map<string, DerivedInsight>();
  const severityRank: Record<InsightSeverity, number> = {
    critical: 0,
    warning: 1,
    info: 2,
  };
  const typeRank: Record<InsightType, number> = {
    high_value_no_touch: 0,
    stale_deal: 1,
    deal_stuck: 2,
    unassigned_lead: 3,
  };

  for (const insight of insights) {
    const key = `${insight.related_type}:${insight.related_id}`;
    const current = best.get(key);

    if (
      !current ||
      severityRank[insight.severity] < severityRank[current.severity] ||
      (insight.severity === current.severity &&
        typeRank[insight.type] < typeRank[current.type])
    ) {
      best.set(key, insight);
    }
  }

  return Array.from(best.values());
}

function lastTouchedAt(opportunity: InsightOpportunity): Date {
  if (!opportunity.last_activity_at) {
    return opportunity.created_at;
  }

  return new Date(
    Math.max(
      new Date(opportunity.created_at).getTime(),
      new Date(opportunity.last_activity_at).getTime(),
    ),
  );
}

function medianValue(opportunities: InsightOpportunity[]): number {
  if (opportunities.length === 0) {
    return 0;
  }

  const values = opportunities
    .map((opportunity) => opportunity.value)
    .sort((left, right) => left - right);
  const middle = Math.floor(values.length / 2);

  return values.length % 2 === 1
    ? values[middle]
    : (values[middle - 1] + values[middle]) / 2;
}

function age(now: Date, at: Date): number {
  return Math.max(0, new Date(now).getTime() - new Date(at).getTime());
}

function days(value: number): string {
  const count = Math.max(1, Math.floor(value / DAY_MS));
  return `${count} ${count === 1 ? 'day' : 'days'}`;
}

function money(value: number, currency: string): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    maximumFractionDigits: value % 1 === 0 ? 0 : 2,
  }).format(value);
}
