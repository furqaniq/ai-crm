import { Injectable } from '@nestjs/common';
import { ActivitiesService } from '../activities/activities.service';
import { ApiError } from '../common/api-error';
import { DatabaseService } from '../database/database.service';
import { InsightsService } from '../insights/insights.service';
import {
  addDaysToDateKey,
  wallTimeToUtc,
  zonedDateKey,
} from '../availability/availability';
import { Actor } from '../policy/policy';
import { SettingsService } from '../settings/settings.service';

interface RangeOption {
  label: string;
  days?: number;
}

interface RangePeriod {
  key: string;
  label: string;
  from: Date;
  to: Date;
}

interface KpiRow {
  total_leads: number;
  new_leads: number;
  created_opportunities: number;
  won_opportunities: number;
  pipeline_value: string;
  bookings: number;
}

interface PipelineRow {
  id: string;
  name: string;
}

interface FunnelRow {
  stage_id: string;
  name: string;
  position: number;
  count: number;
  value: string;
}

interface LeadFeedRow {
  id: string;
  first_name: string;
  last_name: string;
  company: string | null;
  status: string;
  archived_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

interface OpportunityFeedRow {
  id: string;
  title: string;
  value: string;
  currency: string;
  status: string;
  stage_name: string;
  created_at: Date;
  updated_at: Date;
}

interface BookingFeedRow {
  id: string;
  meeting_type: string;
  status: string;
  prospect_name: string | null;
  lead_first_name: string | null;
  lead_last_name: string | null;
  opportunity_title: string | null;
  created_at: Date;
  updated_at: Date;
}

interface ActivityFeedRow {
  id: string;
  type: string;
  subject: string;
  completed_at: Date | null;
  related_type: string;
  related_id: string;
  lead_first_name: string | null;
  lead_last_name: string | null;
  opportunity_title: string | null;
  created_at: Date;
  updated_at: Date;
}

interface FeedItem {
  id: string;
  type: 'lead' | 'opportunity' | 'booking' | 'activity';
  action: string;
  title: string;
  detail: string | null;
  at: Date;
  related_id: string;
  related_type: string;
}

const RANGES: Record<string, RangeOption> = {
  '7d': { label: 'Last 7 days', days: 7 },
  '30d': { label: 'Last 30 days', days: 30 },
  quarter: { label: 'This quarter' },
  year: { label: 'This year' },
};
const FEED_LIMIT = 8;
const ACTIVITY_LABELS: Record<string, string> = {
  call: 'Call',
  email: 'Email',
  meeting: 'Meeting',
  task: 'Task',
};
const MEETING_LABELS: Record<string, string> = {
  discovery: 'Discovery call',
  demo: 'Demo',
  follow_up: 'Follow-up',
};
const CREATED_WINDOW_MS = 1_000;

@Injectable()
export class DashboardService {
  constructor(
    private readonly db: DatabaseService,
    private readonly settings: SettingsService,
    private readonly insights: InsightsService,
    private readonly activities: ActivitiesService,
  ) {}

  async summary(actor: Actor, rangeInput: unknown) {
    const org = await this.settings.get();
    const range = this.period(rangeInput, org.timezone);
    const scope = actor.role === 'rep' ? actor.id : null;
    const values = [range.from, range.to, scope];

    const [kpis, funnel, feed, insightResult, reminderResult] =
      await Promise.all([
        this.kpis(values),
        this.funnel(scope),
        this.recentActivity(values),
        this.insights.list(actor),
        this.activities.reminders(actor),
      ]);

    const createdAt = kpis.created_opportunities;
    const conversionRate =
      createdAt > 0
        ? Math.round((kpis.won_opportunities / createdAt) * 1000) / 10
        : 0;

    return {
      range: {
        key: range.key,
        label: range.label,
        from: range.from.toISOString(),
        to: range.to.toISOString(),
      },
      currency: org.currency,
      timezone: org.timezone,
      kpis: {
        total_leads: kpis.total_leads,
        new_leads: kpis.new_leads,
        conversion_rate: conversionRate,
        pipeline_value: Number(kpis.pipeline_value),
        bookings: kpis.bookings,
      },
      funnel,
      recent_activity: feed,
      reminders: reminderResult.items,
      insights: insightResult.items,
    };
  }

  private period(input: unknown, timezone: string): RangePeriod {
    const key =
      typeof input === 'string' && input.trim() ? input.trim() : '30d';
    const option = RANGES[key];

    if (!option) {
      throw new ApiError(400, 'validation_error', 'Validation failed', {
        range: 'Range must be 7d, 30d, quarter, or year',
      });
    }

    const now = new Date();
    let from: Date;

    if (option.days) {
      const startKey = addDaysToDateKey(
        zonedDateKey(now, timezone),
        -(option.days - 1),
      );
      from = wallTimeToUtc(startKey, '00:00', timezone);
    } else {
      const today = zonedDateKey(now, timezone);
      const [year, month] = today.split('-').map(Number);
      const start =
        key === 'quarter'
          ? `${year}-${String(Math.floor((month - 1) / 3) * 3 + 1).padStart(
              2,
              '0',
            )}-01`
          : `${year}-01-01`;
      from = wallTimeToUtc(start, '00:00', timezone);
    }

    return { key, label: option.label, from, to: now };
  }


  private async kpis(values: unknown[]): Promise<KpiRow> {
    const result = await this.db.query<KpiRow>(
      `SELECT
         (SELECT count(*)::int FROM leads l
          WHERE l.archived_at IS NULL
            AND ($3::uuid IS NULL OR l.owner_id = $3)) AS total_leads,
         (SELECT count(*)::int FROM leads l
          WHERE l.archived_at IS NULL
            AND l.created_at >= $1 AND l.created_at < $2
            AND ($3::uuid IS NULL OR l.owner_id = $3)) AS new_leads,
         (SELECT count(*)::int FROM opportunities o
          WHERE o.created_at >= $1 AND o.created_at < $2
            AND ($3::uuid IS NULL OR o.owner_id = $3)) AS created_opportunities,
         (SELECT count(*)::int FROM opportunities o
          WHERE o.won_at >= $1 AND o.won_at < $2
            AND ($3::uuid IS NULL OR o.owner_id = $3)) AS won_opportunities,
         (SELECT coalesce(sum(o.value), 0)::text FROM opportunities o
          WHERE o.status = 'open'
            AND ($3::uuid IS NULL OR o.owner_id = $3)) AS pipeline_value,
         (SELECT count(*)::int FROM bookings b
          WHERE b.created_at >= $1 AND b.created_at < $2
            AND b.status <> 'cancelled'
            AND ($3::uuid IS NULL OR b.owner_id = $3)) AS bookings`,
      values,
    );

    return result.rows[0];
  }

  private async funnel(scope: string | null) {
    const pipeline = await this.db.query<PipelineRow>(
      'SELECT id, name FROM pipelines WHERE is_default = true LIMIT 1',
    );
    const row = pipeline.rows[0];

    if (!row) {
      return { pipeline: null, stages: [] };
    }

    const stages = await this.db.query<FunnelRow>(
      `SELECT s.id AS stage_id, s.name, s.position,
              count(o.id)::int AS count,
              coalesce(sum(o.value), 0)::text AS value
       FROM stages s
       LEFT JOIN opportunities o
         ON o.stage_id = s.id
        AND o.status = 'open'
        AND ($2::uuid IS NULL OR o.owner_id = $2)
       WHERE s.pipeline_id = $1
       GROUP BY s.id, s.name, s.position
       ORDER BY s.position ASC`,
      [row.id, scope],
    );

    return {
      pipeline: { id: row.id, name: row.name },
      stages: stages.rows.map((stage) => ({
        stage_id: stage.stage_id,
        name: stage.name,
        position: stage.position,
        count: stage.count,
        value: Number(stage.value),
      })),
    };
  }

  private async recentActivity(values: unknown[]): Promise<FeedItem[]> {
    const [leads, opportunities, bookings, activities] = await Promise.all([
      this.leadFeed(values),
      this.opportunityFeed(values),
      this.bookingFeed(values),
      this.activityFeed(values),
    ]);

    return [...leads, ...opportunities, ...bookings, ...activities]
      .sort((left, right) => {
        const difference = right.at.getTime() - left.at.getTime();
        return difference !== 0 ? difference : left.id.localeCompare(right.id);
      })
      .slice(0, FEED_LIMIT);
  }

  private async leadFeed(values: unknown[]): Promise<FeedItem[]> {
    const result = await this.db.query<LeadFeedRow>(
      `SELECT l.id, l.first_name, l.last_name, l.company, l.status,
              l.archived_at, l.created_at, l.updated_at
       FROM leads l
       WHERE GREATEST(l.created_at, l.updated_at) >= $1
         AND GREATEST(l.created_at, l.updated_at) < $2
         AND ($3::uuid IS NULL OR l.owner_id = $3)
       ORDER BY GREATEST(l.created_at, l.updated_at) DESC, l.id ASC
       LIMIT $4`,
      [...values, FEED_LIMIT],
    );

    return result.rows.map((row) => {
      const action = row.archived_at
        ? 'archived'
        : changed(row)
          ? 'updated'
          : 'created';

      return {
        id: `lead:${row.id}`,
        type: 'lead',
        action,
        title: `${row.first_name} ${row.last_name}`,
        detail: [row.company, row.status]
          .filter((value) => Boolean(value))
          .join(' · '),
        at: latest(row),
        related_id: row.id,
        related_type: 'lead',
      };
    });
  }

  private async opportunityFeed(values: unknown[]): Promise<FeedItem[]> {
    const result = await this.db.query<OpportunityFeedRow>(
      `SELECT o.id, o.title, o.value, o.currency, o.status,
              s.name AS stage_name, o.created_at, o.updated_at
       FROM opportunities o
       JOIN stages s ON s.id = o.stage_id
       WHERE GREATEST(o.created_at, o.updated_at) >= $1
         AND GREATEST(o.created_at, o.updated_at) < $2
         AND ($3::uuid IS NULL OR o.owner_id = $3)
       ORDER BY GREATEST(o.created_at, o.updated_at) DESC, o.id ASC
       LIMIT $4`,
      [...values, FEED_LIMIT],
    );

    return result.rows.map((row) => {
      const action =
        row.status === 'won'
          ? 'won'
          : row.status === 'lost'
            ? 'lost'
            : changed(row)
              ? 'updated'
              : 'created';

      return {
        id: `opportunity:${row.id}`,
        type: 'opportunity',
        action,
        title: row.title,
        detail: `${row.stage_name} · ${row.value} ${row.currency}`,
        at: latest(row),
        related_id: row.id,
        related_type: 'opportunity',
      };
    });
  }

  private async bookingFeed(values: unknown[]): Promise<FeedItem[]> {
    const result = await this.db.query<BookingFeedRow>(
      `SELECT b.id, b.meeting_type, b.status, b.prospect_name,
              l.first_name AS lead_first_name,
              l.last_name AS lead_last_name,
              o.title AS opportunity_title,
              b.created_at, b.updated_at
       FROM bookings b
       LEFT JOIN leads l ON l.id = b.lead_id
       LEFT JOIN opportunities o ON o.id = b.opportunity_id
       WHERE GREATEST(b.created_at, b.updated_at) >= $1
         AND GREATEST(b.created_at, b.updated_at) < $2
         AND ($3::uuid IS NULL OR b.owner_id = $3)
       ORDER BY GREATEST(b.created_at, b.updated_at) DESC, b.id ASC
       LIMIT $4`,
      [...values, FEED_LIMIT],
    );

    return result.rows.map((row) => {
      const action =
        row.status === 'cancelled'
          ? 'cancelled'
          : row.status === 'completed'
            ? 'completed'
            : row.status === 'no_show'
              ? 'no_show'
              : changed(row)
                ? 'updated'
                : 'created';
      const contact =
        row.prospect_name ??
        (row.lead_first_name
          ? `${row.lead_first_name} ${row.lead_last_name ?? ''}`.trim()
          : row.opportunity_title ?? 'No linked record');

      return {
        id: `booking:${row.id}`,
        type: 'booking',
        action,
        title: MEETING_LABELS[row.meeting_type] ?? row.meeting_type,
        detail: `${contact} · ${row.status}`,
        at: latest(row),
        related_id: row.id,
        related_type: 'booking',
      };
    });
  }

  private async activityFeed(values: unknown[]): Promise<FeedItem[]> {
    const result = await this.db.query<ActivityFeedRow>(
      `SELECT a.id, a.type, a.subject, a.completed_at,
              a.related_type, a.related_id,
              l.first_name AS lead_first_name,
              l.last_name AS lead_last_name,
              o.title AS opportunity_title,
              a.created_at, a.updated_at
       FROM activities a
       LEFT JOIN leads l
         ON a.related_type = 'lead' AND l.id = a.related_id
       LEFT JOIN opportunities o
         ON a.related_type = 'opportunity' AND o.id = a.related_id
       WHERE GREATEST(a.created_at, a.updated_at) >= $1
         AND GREATEST(a.created_at, a.updated_at) < $2
         AND ($3::uuid IS NULL OR a.owner_id = $3)
       ORDER BY GREATEST(a.created_at, a.updated_at) DESC, a.id ASC
       LIMIT $4`,
      [...values, FEED_LIMIT],
    );

    return result.rows.map((row) => {
      const action = row.completed_at
        ? 'completed'
        : changed(row)
          ? 'updated'
          : 'created';
      const related =
        row.lead_first_name
          ? `${row.lead_first_name} ${row.lead_last_name ?? ''}`.trim()
          : row.opportunity_title ?? row.related_type;

      return {
        id: `activity:${row.id}`,
        type: 'activity',
        action,
        title: row.subject,
        detail: `${ACTIVITY_LABELS[row.type] ?? row.type} · ${related}`,
        at: latest(row),
        related_id: row.related_id,
        related_type: row.related_type,
      };
    });
  }
}

function changed(row: { created_at: Date; updated_at: Date }): boolean {
  return (
    new Date(row.updated_at).getTime() - new Date(row.created_at).getTime() >
    CREATED_WINDOW_MS
  );
}

function latest(row: { created_at: Date; updated_at: Date }): Date {
  return new Date(
    Math.max(
      new Date(row.created_at).getTime(),
      new Date(row.updated_at).getTime(),
    ),
  );
}
