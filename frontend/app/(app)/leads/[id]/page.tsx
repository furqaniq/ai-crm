'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth';
import { apiFetch } from '@/lib/api';
import { ActivityPanel } from '@/components/activity-panel';
import { RecordNotes } from '@/components/record-notes';
import {
  EmptyState,
  ErrorState,
  InlineError,
  LoadingState,
} from '@/components/states';
import {
  formatDate,
  formatDateTime,
  initials,
  responseError,
  SOURCE_LABELS,
} from '@/lib/ui';
import {
  LeadForm,
  leadToValues,
  LeadValues,
  OwnerOption,
  valuesToPayload,
} from '@/components/lead-form';

interface LeadDetail {
  id: string;
  first_name: string;
  last_name: string;
  company: string | null;
  email: string | null;
  phone: string | null;
  company_domain: string | null;
  industry: string | null;
  company_size: string | null;
  source: string;
  status: string;
  owner_id: string | null;
  owner: { id: string; name: string; email: string } | null;
  tags: string[];
  notes: string | null;
  score: number | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

interface TimelineEvent {
  id: string;
  type: string;
  title: string;
  at: string;
}

interface ScoreResult {
  value: number;
  band: string;
  reasons: string[];
}

interface EnrichmentSuggestion {
  field: string;
  label: string;
  current: string | null;
  value: string;
  confidence: 'low' | 'medium' | 'high';
  reason: string;
}

export default function LeadDetailPage() {
  const { user } = useAuth();
  const router = useRouter();
  const params = useParams();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;

  const [lead, setLead] = useState<LeadDetail | null>(null);
  const [timeline, setTimeline] = useState<TimelineEvent[]>([]);
  const [owners, setOwners] = useState<OwnerOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [scoreInfo, setScoreInfo] = useState<ScoreResult | null>(null);
  const [scoring, setScoring] = useState(false);
  const [suggestions, setSuggestions] = useState<EnrichmentSuggestion[] | null>(
    null,
  );
  const [enriching, setEnriching] = useState(false);
  const [enrichError, setEnrichError] = useState<string | null>(null);
  const [accepting, setAccepting] = useState<string | null>(null);
  const [convertOpen, setConvertOpen] = useState(false);
  const [converting, setConverting] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!id) {
      return;
    }

    let cancelled = false;

    async function load() {
      try {
        const detail = await apiFetch(`/leads/${id}`);

        if (!detail.ok) {
          throw new Error(await responseError(detail));
        }

        const data = await detail.json();
        const [ownerList, scoreResponse] = await Promise.all([
          apiFetch('/leads/owners'),
          apiFetch(`/leads/${id}/score`, { method: 'POST' }),
        ]);
        const ownerData = ownerList.ok ? await ownerList.json() : { items: [] };
        const scoreData = scoreResponse.ok ? await scoreResponse.json() : null;

        if (!cancelled) {
          setLead(data.lead as LeadDetail);
          setTimeline(data.timeline as TimelineEvent[]);
          setOwners(ownerData.items as OwnerOption[]);
          if (scoreData) {
            setScoreInfo(scoreData.score as ScoreResult);
            setLead(scoreData.lead as LeadDetail);
          }
        }
      } catch (caught) {
        if (!cancelled) {
          setError(caught instanceof Error ? caught.message : 'Unable to load lead');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void load();

    return () => {
      cancelled = true;
    };
  }, [id, reloadKey]);

  async function save(values: LeadValues) {
    if (!id) return;
    setBusy(true);
    setError(null);
    setNotice(null);

    const response = await apiFetch(`/leads/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(valuesToPayload(values)),
    });

    if (!response.ok) {
      setError(await responseError(response));
    } else {
      const data = await response.json();
      setLead(data.lead as LeadDetail);
      setTimeline(data.timeline as TimelineEvent[]);
      setNotice('Lead saved.');
      const scoreResponse = await apiFetch(`/leads/${id}/score`, {
        method: 'POST',
      });
      if (scoreResponse.ok) {
        const scoreData = await scoreResponse.json();
        setScoreInfo(scoreData.score as ScoreResult);
        setLead(scoreData.lead as LeadDetail);
      }
    }

    setBusy(false);
  }

  async function recomputeScore() {
    if (!id) return;
    setScoring(true);

    const response = await apiFetch(`/leads/${id}/score`, { method: 'POST' });

    if (response.ok) {
      const data = await response.json();
      setScoreInfo(data.score as ScoreResult);
      setLead(data.lead as LeadDetail);
    }

    setScoring(false);
  }

  async function findSuggestions() {
    if (!id) return;
    setEnriching(true);
    setEnrichError(null);
    setNotice(null);

    const response = await apiFetch(`/leads/${id}/enrich`, { method: 'POST' });

    if (!response.ok) {
      setEnrichError(await responseError(response));
    } else {
      const data = await response.json();
      setSuggestions(data.suggestions as EnrichmentSuggestion[]);
    }

    setEnriching(false);
  }

  async function acceptSuggestion(suggestion: EnrichmentSuggestion) {
    if (!id) return;
    setAccepting(suggestion.field);
    setEnrichError(null);
    setNotice(null);

    const response = await apiFetch(`/leads/${id}/enrich/accept`, {
      method: 'POST',
      body: JSON.stringify({
        field: suggestion.field,
        value: suggestion.value,
      }),
    });

    if (!response.ok) {
      setEnrichError(await responseError(response));
      setAccepting(null);
      return;
    }

    const data = await response.json();
    setLead(data.lead as LeadDetail);
    setTimeline(data.timeline as TimelineEvent[]);
    setSuggestions(
      (current) =>
        current?.filter((item) => item.field !== suggestion.field) ?? null,
    );
    setNotice(`${suggestion.label} updated from the AI suggestion.`);

    const scoreResponse = await apiFetch(`/leads/${id}/score`, {
      method: 'POST',
    });
    if (scoreResponse.ok) {
      const scoreData = await scoreResponse.json();
      setScoreInfo(scoreData.score as ScoreResult);
      setLead(scoreData.lead as LeadDetail);
    }

    setAccepting(null);
  }

  function dismissSuggestion(suggestion: EnrichmentSuggestion) {
    setSuggestions(
      (current) =>
        current?.filter((item) => item.field !== suggestion.field) ?? null,
    );
  }

  async function convert() {
    if (!id) return;
    setConverting(true);
    setError(null);
    setNotice(null);

    const response = await apiFetch(`/leads/${id}/convert`, {
      method: 'POST',
    });

    if (!response.ok) {
      setError(await responseError(response));
      setConverting(false);
      return;
    }

    const data = await response.json();
    router.push(`/pipelines/opportunities/${data.opportunity.id}`);
  }

  async function archive() {
    if (!id) return;
    setBusy(true);
    setError(null);
    setNotice(null);

    const response = await apiFetch(`/leads/${id}/archive`, { method: 'POST' });

    if (!response.ok) {
      setError(await responseError(response));
    } else {
      const data = await response.json();
      setLead(data.lead as LeadDetail);
      setTimeline(data.timeline as TimelineEvent[]);
      setNotice('Lead archived.');
    }

    setBusy(false);
  }

  async function remove() {
    if (!id) return;
    if (!window.confirm('Delete this lead permanently? This cannot be undone.')) {
      return;
    }

    setBusy(true);
    setError(null);

    const response = await apiFetch(`/leads/${id}`, { method: 'DELETE' });

    if (!response.ok) {
      setError(await responseError(response));
      setBusy(false);
      return;
    }

    router.push('/leads');
  }

  if (loading) {
    return (
      <section className="sec">
        <div className="sec-head">
          <h2>Lead</h2>
        </div>
        <LoadingState label="Loading lead" variant="detail" />
      </section>
    );
  }

  if (!lead) {
    return (
      <section className="sec">
        <div className="sec-head">
          <h2>Lead</h2>
        </div>
        <ErrorState
          title="This lead is not available."
          message={error ?? 'It may have been removed or you may not have access.'}
          hint="Retry, or go back to the lead list to choose another record."
          onRetry={() => setReloadKey((current) => current + 1)}
          action={
            <Link href="/leads" className="btn btn--sm btn--ghost">
              Back to leads
            </Link>
          }
        />
      </section>
    );
  }

  const fullName = `${lead.first_name} ${lead.last_name}`;

  return (
    <>
      <section className="sec">
        <div className="sec-head">
          <h2>{fullName}</h2>
          <div className="sec-tools">
            <Link href="/leads" className="sec-link">
              Back to leads
            </Link>
            {!lead.archived_at && lead.status !== 'converted' && (
              <button
                type="button"
                className="btn btn--sm"
                disabled={busy || converting}
                onClick={() => setConvertOpen(true)}
              >
                Convert to opportunity
              </button>
            )}
            {!lead.archived_at && (
              <button
                type="button"
                className="btn btn--sm btn--ghost"
                disabled={busy}
                onClick={() => void archive()}
              >
                Archive
              </button>
            )}
            {user?.role === 'admin' && (
              <button
                type="button"
                className="btn btn--sm btn--ghost"
                disabled={busy}
                onClick={() => void remove()}
              >
                Delete permanently
              </button>
            )}
          </div>
        </div>

        {notice && (
          <p className="notice notice--ok" role="status">
            {notice}
          </p>
        )}
        {error && (
          <p className="form-error section-error" role="status">
            {error}
          </p>
        )}
        {lead.archived_at && (
          <p className="notice" role="status">
            Archived on {formatDate(lead.archived_at)}.
          </p>
        )}

        {convertOpen && !lead.archived_at && lead.status !== 'converted' && (
          <div className="convert-panel">
            <div>
              <div className="meta-label">Convert to opportunity</div>
              <p>
                Creates an open deal in the default pipeline’s first stage with
                this lead attached. The owner and history carry over; set the
                deal value next.
              </p>
            </div>
            <div className="convert-actions">
              <button
                type="button"
                className="btn btn--sm"
                disabled={converting}
                onClick={() => void convert()}
              >
                {converting ? 'Converting…' : 'Convert lead'}
              </button>
              <button
                type="button"
                className="btn btn--sm btn--ghost"
                disabled={converting}
                onClick={() => setConvertOpen(false)}
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        <dl className="meta-grid">
          <div>
            <dt className="meta-label">Company</dt>
            <dd className="meta-value">{lead.company ?? '—'}</dd>
          </div>
          <div>
            <dt className="meta-label">Company domain</dt>
            <dd className="meta-value">{lead.company_domain ?? '—'}</dd>
          </div>
          <div>
            <dt className="meta-label">Industry</dt>
            <dd className="meta-value">{lead.industry ?? '—'}</dd>
          </div>
          <div>
            <dt className="meta-label">Company size</dt>
            <dd className="meta-value">{lead.company_size ?? '—'}</dd>
          </div>
          <div>
            <dt className="meta-label">Email</dt>
            <dd className="meta-value">{lead.email ?? '—'}</dd>
          </div>
          <div>
            <dt className="meta-label">Phone</dt>
            <dd className="meta-value">{lead.phone ?? '—'}</dd>
          </div>
          <div>
            <dt className="meta-label">Source</dt>
            <dd className="meta-value">
              {SOURCE_LABELS[lead.source] ?? lead.source}
            </dd>
          </div>
          <div>
            <dt className="meta-label">Status</dt>
            <dd className="meta-value">
              <span className="status">{lead.status}</span>
            </dd>
          </div>
          <div>
            <dt className="meta-label">Owner</dt>
            <dd className="meta-value">
              {lead.owner ? (
                <span className="lead-owner">
                  <span className="owner" aria-hidden="true">
                    {initials(lead.owner.name)}
                  </span>
                  {lead.owner.name}
                </span>
              ) : (
                <span className="lead-unassigned">Unassigned</span>
              )}
            </dd>
          </div>
          <div>
            <dt className="meta-label">Score</dt>
            <dd className="meta-value">
              <span className="mono">{scoreInfo?.value ?? lead.score ?? '—'}</span>
              {scoreInfo && (
                <span className={`score-band score-band--${scoreInfo.band}`}>
                  {scoreInfo.band}
                </span>
              )}
            </dd>
          </div>
          <div>
            <dt className="meta-label">Created</dt>
            <dd className="meta-value mono">{formatDate(lead.created_at)}</dd>
          </div>
          <div>
            <dt className="meta-label">Tags</dt>
            <dd className="meta-value">
              {lead.tags.length === 0 ? (
                '—'
              ) : (
                <span className="tag-list">
                  {lead.tags.map((tag) => (
                    <span key={tag} className="tag">
                      {tag}
                    </span>
                  ))}
                </span>
              )}
            </dd>
          </div>
        </dl>

        {lead.notes && (
          <div className="detail-notes">
            <div className="meta-label">Notes</div>
            <p>{lead.notes}</p>
          </div>
        )}
      </section>

      <section className="sec">
        <div className="sec-head">
          <h2>Lead score</h2>
          <div className="sec-tools">
            <span className="sec-note">Deterministic rubric</span>
            <button
              type="button"
              className="btn btn--sm btn--ghost"
              disabled={scoring}
              onClick={() => void recomputeScore()}
            >
              {scoring ? 'Scoring…' : 'Recompute'}
            </button>
          </div>
        </div>

        {scoreInfo ? (
          <div className="score-panel">
            <div className="score-head">
              <span className="score-big mono">{scoreInfo.value}</span>
              <div className="score-meta">
                <span className={`status score-band--${scoreInfo.band}`}>
                  {scoreInfo.band}
                </span>
                <span className="ticks" aria-hidden="true">
                  {[0, 1, 2, 3, 4].map((index) => (
                    <i
                      key={index}
                      className={`${index < Math.ceil(scoreInfo.value / 20) ? 'on' : ''} ${
                        scoreInfo.band === 'hot' ? 'hot' : ''
                      }`}
                    />
                  ))}
                </span>
              </div>
            </div>
            <ol className="score-reasons">
              {scoreInfo.reasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ol>
          </div>
        ) : (
          <div className="empty">Score is unavailable for this lead.</div>
        )}
      </section>

      {!lead.archived_at && (
        <section className="sec">
          <div className="sec-head">
            <h2>AI enrichment</h2>
            <div className="sec-tools">
              <span className="sec-note">Never applied automatically</span>
              <button
                type="button"
                className="btn btn--sm btn--ghost"
                disabled={enriching || accepting !== null}
                onClick={() => void findSuggestions()}
              >
                {enriching
                  ? 'Thinking…'
                  : suggestions === null
                    ? 'Find suggestions'
                    : 'Refresh'}
              </button>
            </div>
          </div>

          {enrichError && (
            <InlineError message={enrichError} onRetry={() => void findSuggestions()} />
          )}

          {enriching && suggestions === null ? (
            <LoadingState
              label="Finding enrichment suggestions"
              variant="list"
              rows={2}
            />
          ) : suggestions === null ? (
            <div className="enrich-empty">
              Ask the AI to fill missing details and normalize fields. Nothing
              changes until you accept a suggestion.
            </div>
          ) : suggestions.length === 0 ? (
            <div className="enrich-empty">
              No enrichment suggestions for this lead.
            </div>
          ) : (
            <ul className="enrich-list">
              {suggestions.map((suggestion) => (
                <li key={suggestion.field} className="enrich-item">
                  <div className="enrich-head">
                    <span className="enrich-field">{suggestion.label}</span>
                    <span
                      className={`confidence confidence--${suggestion.confidence}`}
                    >
                      {suggestion.confidence}
                    </span>
                  </div>
                  <div className="enrich-diff">
                    <span className="enrich-current mono">
                      {suggestion.current ?? 'empty'}
                    </span>
                    <span className="enrich-arrow" aria-hidden="true">
                      →
                    </span>
                    <span className="enrich-next mono">{suggestion.value}</span>
                  </div>
                  <p className="enrich-reason">{suggestion.reason}</p>
                  <div className="enrich-actions">
                    <button
                      type="button"
                      className="btn btn--sm"
                      disabled={accepting !== null}
                      onClick={() => void acceptSuggestion(suggestion)}
                    >
                      {accepting === suggestion.field ? 'Applying…' : 'Accept'}
                    </button>
                    <button
                      type="button"
                      className="btn btn--sm btn--ghost"
                      disabled={accepting !== null}
                      onClick={() => dismissSuggestion(suggestion)}
                    >
                      Dismiss
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section className="sec">
        <div className="sec-head">
          <h2>Record history</h2>
          <span className="sec-note">Created and updated events</span>
        </div>

        {timeline.length === 0 ? (
          <EmptyState
            title="No history yet."
            hint="Created and updated events will appear here as the record changes."
          />
        ) : (
          <ol className="lead-timeline">
            {timeline.map((event) => (
              <li key={event.id} className="lead-timeline-item">
                <span className="lead-timeline-dot" aria-hidden="true" />
                <div>
                  <div className="lead-timeline-title">{event.title}</div>
                  <div className="lead-timeline-when">{formatDateTime(event.at)}</div>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

      <RecordNotes relatedType="lead" relatedId={lead.id} />

      <ActivityPanel relatedType="lead" relatedId={lead.id} />

      {!lead.archived_at && (
      <section className="sec">
        <div className="sec-head">
          <h2>Edit lead</h2>
          <span className="sec-note">Updates save to the CRM immediately</span>
        </div>

        <div className="settings-panel">
          <LeadForm
            key={`${lead.id}:${lead.updated_at}`}
            initial={leadToValues(lead)}
            owners={owners}
            allowUnassigned={user?.role !== 'rep'}
            submitLabel="Save changes"
            busy={busy}
            error={error}
            onSubmit={save}
          />
        </div>
      </section>
      )}
    </>
  );
}
