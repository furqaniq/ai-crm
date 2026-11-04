'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { ErrorState, InlineError, LoadingState } from '@/components/states';
import { ActivityRecurrence, recurrenceLabel } from '@/lib/recurrence';
import {
  formatMoney,
  formatZonedDateTime,
  responseError,
} from '@/lib/ui';

interface DashboardStage {
  stage_id: string;
  name: string;
  position: number;
  count: number;
  value: number;
}

interface Insight {
  id: string;
  type: string;
  message: string;
  severity: 'info' | 'warning' | 'critical';
  related_type: string;
  related_id: string;
  related_at: string;
  generated_at: string;
}

interface Reminder {
  id: string;
  type: string;
  subject: string;
  due_at: string;
  recurrence: ActivityRecurrence | null;
  related_type: string;
  related_id: string;
  related_name: string;
  href: string;
}

interface FeedItem {
  id: string;
  type: 'lead' | 'opportunity' | 'booking' | 'activity';
  action: string;
  title: string;
  detail: string | null;
  at: string;
  related_id: string;
  related_type: string;
}

interface DashboardSummary {
  range: { key: string; label: string; from: string; to: string };
  currency: string;
  timezone: string;
  kpis: {
    total_leads: number;
    new_leads: number;
    conversion_rate: number;
    pipeline_value: number;
    bookings: number;
  };
  funnel: {
    pipeline: { id: string; name: string } | null;
    stages: DashboardStage[];
  };
  recent_activity: FeedItem[];
  reminders: Reminder[];
  insights: Insight[];
}

const RANGES = [
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: 'quarter', label: 'This quarter' },
  { value: 'year', label: 'This year' },
];

const TYPE_LABELS: Record<string, string> = {
  lead: 'Lead',
  opportunity: 'Deal',
  booking: 'Booking',
  activity: 'Activity',
};

const SEVERITY_LABELS: Record<string, string> = {
  critical: 'Critical',
  warning: 'Warning',
  info: 'Info',
};

const ACTION_LABELS: Record<string, string> = {
  created: 'created',
  updated: 'updated',
  archived: 'archived',
  won: 'won',
  lost: 'lost',
  cancelled: 'cancelled',
  completed: 'completed',
  no_show: 'no-show',
};

export default function DashboardPage() {
  const [range, setRange] = useState('30d');
  const [reloadKey, setReloadKey] = useState(0);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    setLoading(true);

    apiFetch(`/dashboard?range=${encodeURIComponent(range)}`, {
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(await responseError(response));
        }
        return response.json();
      })
      .then((data) => {
        setSummary(data as DashboardSummary);
        setError(null);
      })
      .catch((caught: unknown) => {
        if ((caught as Error)?.name !== 'AbortError') {
          setError(
            caught instanceof Error ? caught.message : 'Unable to load dashboard',
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [range, reloadKey]);

  const stages = summary?.funnel.stages ?? [];
  const maxStageValue = Math.max(0, ...stages.map((stage) => stage.value));
  const funnelValue = stages.reduce((sum, stage) => sum + stage.value, 0);
  const rate = summary?.kpis.conversion_rate ?? 0;

  return (
    <section className="dashboard" aria-busy={loading}>
      <div className="dash-toolbar">
        <div>
          <span className="dash-eyebrow">Team overview</span>
          <p className="dash-lede">
            {summary
              ? `${summary.range.label} · values update from live records`
              : 'Loading live CRM activity'}
          </p>
        </div>
        <div className="sec-tools">
          <label className="sr-only" htmlFor="dashboard-range">
            Dashboard date range
          </label>
          <select
            id="dashboard-range"
            className="select"
            value={range}
            onChange={(event) => setRange(event.target.value)}
          >
            {RANGES.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn btn--sm btn--ghost"
            disabled={loading}
            onClick={() => setReloadKey((current) => current + 1)}
          >
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      </div>

      {error && summary && (
        <div className="dash-error-wrap">
          <InlineError
            message={error}
            onRetry={() => setReloadKey((current) => current + 1)}
          />
        </div>
      )}

      {summary ? (
        <>
          <section className="kpis kpis--5" aria-label="Key numbers">
            <div className="kpi">
              <div className="kpi-label">Total leads</div>
              <p className="kpi-value">
                {summary.kpis.total_leads.toLocaleString()}
              </p>
              <div className="kpi-note">Active records, all time</div>
            </div>
            <div className="kpi">
              <div className="kpi-label">New leads</div>
              <p className="kpi-value">
                {summary.kpis.new_leads.toLocaleString()}
              </p>
              <div className="kpi-note">Captured in {summary.range.label.toLowerCase()}</div>
            </div>
            <div className="kpi">
              <div className="kpi-label">Conversion rate</div>
              <p className="kpi-value">{formatRate(rate)}</p>
              <div className="kpi-note">Won ÷ deals created in period</div>
            </div>
            <div className="kpi">
              <div className="kpi-label">Open pipeline</div>
              <p className="kpi-value">
                {formatMoney(summary.kpis.pipeline_value, summary.currency)}
              </p>
              <div className="kpi-note">Open opportunities, raw value</div>
            </div>
            <div className="kpi">
              <div className="kpi-label">Bookings</div>
              <p className="kpi-value">
                {summary.kpis.bookings.toLocaleString()}
              </p>
              <div className="kpi-note">Booked in period, not cancelled</div>
            </div>
          </section>

          <div className="dash-band">
            <section className="panel" aria-labelledby="funnel-title">
              <div className="panel-head">
                <h2 className="panel-title" id="funnel-title">
                  Value by stage
                </h2>
                <span className="panel-meta">
                  {summary.funnel.pipeline
                    ? summary.funnel.pipeline.name
                    : 'No default pipeline'}
                </span>
              </div>

              {stages.length > 0 ? (
                <>
                  <div className="funnel">
                    {stages.map((stage) => (
                      <div className="funnel-row" key={stage.stage_id}>
                        <span className="funnel-label">
                          <span>{stage.name}</span>
                          <span className="funnel-count">
                            {stage.count} {stage.count === 1 ? 'deal' : 'deals'}
                          </span>
                        </span>
                        <span
                          className="funnel-bar"
                          aria-label={`${stage.name}: ${formatMoney(
                            stage.value,
                            summary.currency,
                          )}`}
                        >
                          <span
                            style={{
                              width:
                                maxStageValue > 0
                                  ? `${(stage.value / maxStageValue) * 100}%`
                                  : '0%',
                            }}
                          />
                        </span>
                        <span className="funnel-val mono">
                          {formatMoney(stage.value, summary.currency)}
                        </span>
                      </div>
                    ))}
                  </div>
                  <p className="funnel-total">
                    <span>Open value</span>
                    <span className="mono">
                      {formatMoney(funnelValue, summary.currency)}
                    </span>
                  </p>
                </>
              ) : (
                <div className="dash-empty">
                  <strong>No pipeline stages yet.</strong>
                  <span>Create a default pipeline to see the funnel.</span>
                </div>
              )}
            </section>

            <section className="panel" aria-labelledby="insights-title">
              <div className="panel-head">
                <h2 className="panel-title" id="insights-title">
                  What the agent found
                </h2>
                <span className="panel-meta">
                  {summary.insights.length} priorities
                </span>
              </div>

              {summary.insights.length > 0 ? (
                <div className="insights">
                  {summary.insights.map((insight) => (
                    <div className="insight" key={insight.id}>
                      <span
                        className={`insight-mark insight-mark--${insight.severity}`}
                        aria-hidden="true"
                      />
                      <div>
                        <span className={`insight-severity insight-severity--${insight.severity}`}>
                          {SEVERITY_LABELS[insight.severity] ?? insight.severity}
                        </span>
                        <p className="insight-text">{insight.message}</p>
                        <Link
                          href={insightHref(insight)}
                          className="insight-action"
                        >
                          {insight.related_type === 'lead'
                            ? 'Open lead'
                            : 'Open deal'}
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="dash-empty">
                  <strong>Nothing needs attention.</strong>
                  <span>New risks will appear here as records age.</span>
                </div>
              )}
            </section>

            <section className="panel" aria-labelledby="activity-title">
              <div className="panel-head">
                <h2 className="panel-title" id="activity-title">
                  Recent activity
                </h2>
                <span className="panel-meta">
                  {summary.recent_activity.length} changes
                </span>
              </div>

              {summary.recent_activity.length > 0 ? (
                <ol className="feed">
                  {summary.recent_activity.map((item) => (
                    <li className={`feed-item feed-item--${item.type}`} key={item.id}>
                      <span className={`feed-tag feed-tag--${item.type}`}>
                        {TYPE_LABELS[item.type] ?? item.type}{' '}
                        {ACTION_LABELS[item.action] ?? item.action}
                      </span>
                      <div className="feed-main">
                        <div className="feed-head">
                          <Link href={feedHref(item)} className="feed-title">
                            {item.title}
                          </Link>
                          <time dateTime={item.at}>
                            {summary.timezone
                              ? formatZonedDateTime(item.at, summary.timezone)
                              : item.at}
                          </time>
                        </div>
                        {item.detail && (
                          <p className="feed-detail">{item.detail}</p>
                        )}
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <div className="dash-empty">
                  <strong>No changes in this period.</strong>
                  <span>New leads, deals, bookings, and activities appear here.</span>
                </div>
              )}
            </section>
          </div>

          <section className="dash-reminders" aria-labelledby="reminders-title">
            <div className="panel-head">
              <h2 className="panel-title" id="reminders-title">
                Upcoming reminders
              </h2>
              <span className="panel-meta">
                {summary.reminders.length} scheduled
              </span>
            </div>

            {summary.reminders.length > 0 ? (
              <ul className="dash-reminder-list">
                {summary.reminders.map((reminder) => (
                  <li key={reminder.id}>
                    <span className="feed-tag feed-tag--activity">
                      {TYPE_LABELS[reminder.type] ?? reminder.type}
                    </span>
                    <div>
                      <div className="feed-head">
                        <Link href={reminder.href} className="feed-title">
                          {reminder.subject}
                        </Link>
                        <time dateTime={reminder.due_at}>
                          {formatZonedDateTime(
                            reminder.due_at,
                            summary.timezone,
                          )}
                        </time>
                      </div>
                      <p className="feed-detail">
                        {reminder.related_name}
                        {reminder.recurrence
                          ? ` · ${recurrenceLabel(reminder.recurrence)}`
                          : ''}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="dash-empty">
                <strong>No upcoming reminders.</strong>
                <span>Activities with a future due date appear here.</span>
              </div>
            )}
          </section>
        </>
      ) : error ? (
        <ErrorState
          title="We could not load the dashboard."
          message={error}
          onRetry={() => setReloadKey((current) => current + 1)}
        />
      ) : (
        <LoadingState
          label="Loading dashboard"
          variant="dashboard"
        />
      )}
    </section>
  );
}

function formatRate(value: number): string {
  return `${Number.isInteger(value) ? value.toFixed(0) : value.toFixed(1)}%`;
}

function insightHref(insight: Insight): string {
  if (insight.related_type === 'opportunity') {
    return `/pipelines/opportunities/${insight.related_id}`;
  }

  return `/leads/${insight.related_id}`;
}

function feedHref(item: FeedItem): string {
  if (item.type === 'opportunity') {
    return `/pipelines/opportunities/${item.related_id}`;
  }

  if (item.type === 'booking') {
    return '/bookings';
  }

  if (item.related_type === 'opportunity') {
    return `/pipelines/opportunities/${item.related_id}`;
  }

  return `/leads/${item.related_id}`;
}
