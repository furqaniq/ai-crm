'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { apiFetch } from '@/lib/api';
import { ActivityPanel } from '@/components/activity-panel';
import { RecordNotes } from '@/components/record-notes';
import { ErrorState, LoadingState } from '@/components/states';
import {
  formatDateOnly,
  formatDateTime,
  formatMoney,
  initials,
  responseError,
} from '@/lib/ui';

interface Stage {
  id: string;
  name: string;
  position: number;
  probability: number;
}

interface Pipeline {
  id: string;
  name: string;
  stages: Stage[];
}

interface Opportunity {
  id: string;
  lead_id: string | null;
  pipeline_id: string;
  stage_id: string;
  title: string;
  value: number;
  currency: string;
  probability: number;
  probability_overridden: boolean;
  expected_close_date: string | null;
  owner_id: string | null;
  status: 'open' | 'won' | 'lost';
  lost_reason: string | null;
  won_at: string | null;
  lost_at: string | null;
  created_at: string;
  updated_at: string;
  pipeline_name: string;
  stage_name: string;
  lead_score: number | null;
  owner: { id: string; name: string; email: string } | null;
  lead: { id: string; first_name: string; last_name: string; company: string | null } | null;
}

interface OwnerOption {
  id: string;
  name: string;
  email: string;
  role: string;
}

interface Notice {
  kind: 'ok' | 'error';
  text: string;
}

export default function OpportunityDetailPage() {
  const { user } = useAuth();
  const params = useParams();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;

  const [opportunity, setOpportunity] = useState<Opportunity | null>(null);
  const [pipelines, setPipelines] = useState<Pipeline[]>([]);
  const [owners, setOwners] = useState<OwnerOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [value, setValue] = useState('0');
  const [probability, setProbability] = useState('0');
  const [closeDate, setCloseDate] = useState('');
  const [ownerId, setOwnerId] = useState('');
  const [stageId, setStageId] = useState('');
  const [showLose, setShowLose] = useState(false);
  const [lostReason, setLostReason] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const canManage = user?.role !== 'rep';
  const canEdit = Boolean(
    opportunity &&
      opportunity.status === 'open' &&
      (canManage || opportunity.owner_id === user?.id),
  );

  const pipeline = useMemo(
    () => pipelines.find((item) => item.id === opportunity?.pipeline_id) ?? null,
    [pipelines, opportunity?.pipeline_id],
  );
  const stages = useMemo(
    () => [...(pipeline?.stages ?? [])].sort((a, b) => a.position - b.position),
    [pipeline],
  );
  const currentStage = stages.find((stage) => stage.id === opportunity?.stage_id);
  const today = new Date().toISOString().slice(0, 10);

  useEffect(() => {
    if (!id) return;

    let cancelled = false;

    Promise.all([
      apiFetch(`/opportunities/${id}`),
      apiFetch('/pipelines?limit=100'),
      apiFetch('/opportunities/owners'),
    ])
      .then(async ([opportunityResponse, pipelineResponse, ownerResponse]) => {
        if (!opportunityResponse.ok) {
          throw new Error(await responseError(opportunityResponse));
        }

        const data = await opportunityResponse.json();
        const pipelineData = pipelineResponse.ok
          ? await pipelineResponse.json()
          : { items: [] };
        const ownerData = ownerResponse.ok
          ? await ownerResponse.json()
          : { items: [] };

        if (cancelled) return;

        const opportunityData = data.opportunity as Opportunity;
        setOpportunity(opportunityData);
        setPipelines(pipelineData.items as Pipeline[]);
        setOwners(ownerData.items as OwnerOption[]);
        applyDraft(opportunityData);
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setError(
            caught instanceof Error ? caught.message : 'Unable to load opportunity',
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [id, reloadKey]);

  function applyDraft(next: Opportunity) {
    setTitle(next.title);
    setValue(String(next.value));
    setProbability(String(next.probability));
    setCloseDate(next.expected_close_date ?? '');
    setOwnerId(next.owner_id ?? '');
    setStageId(next.stage_id);
    setLostReason('');
    setShowLose(false);
  }

  async function saveDetails(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!opportunity) return;

    const numericValue = Number(value);
    const numericProbability = Number(probability);

    if (!Number.isFinite(numericValue) || numericValue < 0) {
      setNotice({ kind: 'error', text: 'Value must be zero or more.' });
      return;
    }

    if (
      !Number.isInteger(numericProbability) ||
      numericProbability < 0 ||
      numericProbability > 100
    ) {
      setNotice({
        kind: 'error',
        text: 'Probability must be a whole number from 0 to 100.',
      });
      return;
    }

    const body: Record<string, unknown> = {
      title,
      value: numericValue,
      expected_close_date: closeDate || null,
    };

    if (numericProbability !== opportunity.probability) {
      body.probability = numericProbability;
    }

    if (canManage && ownerId !== (opportunity.owner_id ?? '')) {
      body.owner_id = ownerId || null;
    }

    setBusy('save');
    setNotice(null);

    const response = await apiFetch(`/opportunities/${opportunity.id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      setNotice({ kind: 'error', text: await responseError(response) });
      setBusy(null);
      return;
    }

    const data = await response.json();
    setOpportunity(data.opportunity as Opportunity);
    applyDraft(data.opportunity as Opportunity);
    setNotice({ kind: 'ok', text: 'Deal details saved.' });
    setBusy(null);
  }

  async function changeStage(nextStageId: string) {
    if (!opportunity || nextStageId === opportunity.stage_id) return;

    const nextStage = stages.find((stage) => stage.id === nextStageId);

    setStageId(nextStageId);
    setBusy('stage');
    setNotice(null);

    const response = await apiFetch(
      `/opportunities/${opportunity.id}/stage`,
      {
        method: 'PATCH',
        body: JSON.stringify({ stage_id: nextStageId }),
      },
    );

    if (!response.ok) {
      setStageId(opportunity.stage_id);
      setNotice({ kind: 'error', text: await responseError(response) });
      setBusy(null);
      return;
    }

    const data = await response.json();
    setOpportunity(data.opportunity as Opportunity);
    applyDraft(data.opportunity as Opportunity);
    setNotice({
      kind: 'ok',
      text: `Moved to ${nextStage?.name ?? 'the new stage'}.`,
    });
    setBusy(null);
  }

  async function markWon() {
    if (!opportunity) return;

    if (!window.confirm(`Mark “${opportunity.title}” as won?`)) {
      return;
    }

    setBusy('win');
    setNotice(null);

    const response = await apiFetch(`/opportunities/${opportunity.id}/win`, {
      method: 'POST',
    });

    if (!response.ok) {
      setNotice({ kind: 'error', text: await responseError(response) });
      setBusy(null);
      return;
    }

    const data = await response.json();
    setOpportunity(data.opportunity as Opportunity);
    setNotice({ kind: 'ok', text: 'Opportunity marked won.' });
    setBusy(null);
  }

  async function markLost(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!opportunity) return;

    setBusy('lose');
    setNotice(null);

    const response = await apiFetch(`/opportunities/${opportunity.id}/lose`, {
      method: 'POST',
      body: JSON.stringify({ lost_reason: lostReason }),
    });

    if (!response.ok) {
      setNotice({ kind: 'error', text: await responseError(response) });
      setBusy(null);
      return;
    }

    const data = await response.json();
    setOpportunity(data.opportunity as Opportunity);
    setNotice({ kind: 'ok', text: 'Opportunity marked lost.' });
    setBusy(null);
  }

  if (loading) {
    return (
      <section className="sec">
        <div className="sec-head">
          <h2>Opportunity</h2>
        </div>
        <LoadingState label="Loading opportunity" variant="detail" />
      </section>
    );
  }

  if (!opportunity) {
    return (
      <section className="sec">
        <div className="sec-head">
          <h2>Opportunity</h2>
        </div>
        <ErrorState
          title="This opportunity is not available."
          message={error ?? 'It may have been removed or you may not have access.'}
          hint="Retry, or return to the board to choose another deal."
          onRetry={() => setReloadKey((current) => current + 1)}
          action={
            <Link href="/pipelines" className="btn btn--sm btn--ghost">
              Back to board
            </Link>
          }
        />
      </section>
    );
  }

  return (
    <>
      <section className="sec">
        <div className="sec-head">
          <div>
            <h2>{opportunity.title}</h2>
            <span className="sec-note">
              {opportunity.pipeline_name} · {opportunity.stage_name}
            </span>
          </div>
          <div className="sec-tools">
            <span className={`status status--${opportunity.status}`}>
              {opportunity.status}
            </span>
            <Link href="/pipelines" className="btn btn--sm btn--ghost">
              Back to board
            </Link>
          </div>
        </div>

        {notice && (
          <p
            className={`notice notice--${notice.kind}`}
            role="status"
            aria-live="polite"
          >
            {notice.text}
          </p>
        )}
        {error && <p className="notice notice--error">{error}</p>}

        <dl className="meta-grid">
          <div>
            <dt className="meta-label">Value</dt>
            <dd className="meta-value mono">
              {formatMoney(opportunity.value, opportunity.currency)}
            </dd>
          </div>
          <div>
            <dt className="meta-label">Stage</dt>
            <dd className="meta-value">
              {opportunity.stage_name}{' '}
              <span className="sec-note">
                {opportunity.probability}% probability
              </span>
            </dd>
          </div>
          <div>
            <dt className="meta-label">Expected close</dt>
            <dd className="meta-value">
              {formatDateOnly(opportunity.expected_close_date)}
            </dd>
          </div>
          <div>
            <dt className="meta-label">Owner</dt>
            <dd className="meta-value">
              {opportunity.owner ? (
                <span className="lead-owner">
                  <span className="owner" aria-hidden="true">
                    {initials(opportunity.owner.name)}
                  </span>
                  {opportunity.owner.name}
                </span>
              ) : (
                <span className="lead-unassigned">Unassigned</span>
              )}
            </dd>
          </div>
          <div>
            <dt className="meta-label">Lead score</dt>
            <dd className="meta-value">
              {opportunity.lead_score === null ? (
                '—'
              ) : (
                <span className="ticket-score">
                  <span className="mono">{opportunity.lead_score}</span>
                  <span className="ticks" aria-hidden="true">
                    {[0, 1, 2, 3, 4].map((index) => (
                      <i
                        key={index}
                        className={`${
                          index < Math.ceil((opportunity.lead_score ?? 0) / 20)
                            ? 'on'
                            : ''
                        } ${(opportunity.lead_score ?? 0) >= 80 ? 'hot' : ''}`}
                      />
                    ))}
                  </span>
                </span>
              )}
            </dd>
          </div>
          <div>
            <dt className="meta-label">Source lead</dt>
            <dd className="meta-value">
              {opportunity.lead ? (
                <Link href={`/leads/${opportunity.lead.id}`}>
                  {opportunity.lead.first_name} {opportunity.lead.last_name}
                  {opportunity.lead.company
                    ? ` · ${opportunity.lead.company}`
                    : ''}
                </Link>
              ) : (
                '—'
              )}
            </dd>
          </div>
          <div>
            <dt className="meta-label">Created</dt>
            <dd className="meta-value mono">
              {formatDateTime(opportunity.created_at)}
            </dd>
          </div>
        </dl>
      </section>

      {canEdit && (
        <section className="sec">
          <div className="sec-head">
            <h2>Deal details</h2>
            <span className="sec-note">
              Probability follows the stage unless you override it
            </span>
          </div>

          <div className="settings-panel">
            <div className="field opp-stage-field">
              <label htmlFor="opp-current-stage">Stage</label>
              <select
                id="opp-current-stage"
                className="select"
                value={stageId}
                onChange={(event) => void changeStage(event.target.value)}
                disabled={busy !== null || stages.length === 0}
              >
                {stages.map((stage) => (
                  <option key={stage.id} value={stage.id}>
                    {stage.name} · {stage.probability}%
                  </option>
                ))}
              </select>
            </div>

            <form className="settings-form" onSubmit={saveDetails}>
              <div className="form-row">
                <div className="field">
                  <label htmlFor="opp-detail-title">Title</label>
                  <input
                    id="opp-detail-title"
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                    required
                  />
                </div>
                <div className="field">
                  <label htmlFor="opp-detail-value">
                    Value ({opportunity.currency})
                  </label>
                  <input
                    id="opp-detail-value"
                    type="number"
                    min={0}
                    step="0.01"
                    value={value}
                    onChange={(event) => setValue(event.target.value)}
                    required
                  />
                </div>
                <div className="field">
                  <label htmlFor="opp-detail-close">Expected close</label>
                  <input
                    id="opp-detail-close"
                    type="date"
                    min={today}
                    value={closeDate}
                    onChange={(event) => setCloseDate(event.target.value)}
                  />
                </div>
              </div>

              <div className="form-row">
                <div className="field">
                  <label htmlFor="opp-detail-probability">Probability %</label>
                  <input
                    id="opp-detail-probability"
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    value={probability}
                    onChange={(event) => setProbability(event.target.value)}
                    required
                  />
                  <span className="field-note">
                    {opportunity.probability_overridden
                      ? 'Manual override — stage moves will not change it.'
                      : `Following the stage default${
                          currentStage ? ` (${currentStage.probability}%)` : ''
                        }.`}
                  </span>
                </div>

                {canManage && (
                  <div className="field">
                    <label htmlFor="opp-detail-owner">Owner</label>
                    <select
                      id="opp-detail-owner"
                      value={ownerId}
                      onChange={(event) => setOwnerId(event.target.value)}
                    >
                      <option value="">Unassigned</option>
                      {owners.map((owner) => (
                        <option key={owner.id} value={owner.id}>
                          {owner.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div className="form-actions">
                <button
                  type="submit"
                  className="btn btn--sm"
                  disabled={busy !== null}
                >
                  Save details
                </button>
              </div>
            </form>
          </div>
        </section>
      )}

      <RecordNotes
        relatedType="opportunity"
        relatedId={opportunity.id}
      />

      <ActivityPanel
        relatedType="opportunity"
        relatedId={opportunity.id}
      />

      <section className="sec">
        <div className="sec-head">
          <h2>Outcome</h2>
          <span className="sec-note">
            {opportunity.status === 'open'
              ? 'Close the deal when it is won or lost'
              : 'Closed deals keep their final value and close date'}
          </span>
        </div>

        <div className="settings-panel opp-outcome">
          {opportunity.status === 'open' && canEdit && (
            <>
              <div className="form-actions">
                <button
                  type="button"
                  className="btn btn--sm"
                  disabled={busy !== null}
                  onClick={() => void markWon()}
                >
                  Mark won
                </button>
                <button
                  type="button"
                  className="btn btn--sm btn--danger"
                  disabled={busy !== null}
                  onClick={() => setShowLose((current) => !current)}
                >
                  Mark lost
                </button>
              </div>

              {showLose && (
                <form className="lost-form" onSubmit={markLost}>
                  <div className="field">
                    <label htmlFor="lost-reason">Lost reason</label>
                    <input
                      id="lost-reason"
                      value={lostReason}
                      onChange={(event) => setLostReason(event.target.value)}
                      maxLength={500}
                      placeholder="Why did this deal not close?"
                      required
                    />
                  </div>
                  <button
                    type="submit"
                    className="btn btn--sm btn--danger"
                    disabled={busy !== null}
                  >
                    Confirm lost
                  </button>
                </form>
              )}
            </>
          )}

          {opportunity.status === 'won' && (
            <div>
              <p className="opp-outcome-line">
                <strong>Won</strong>{' '}
                {opportunity.won_at
                  ? `on ${formatDateTime(opportunity.won_at)}`
                  : ''}
              </p>
              <p className="sec-note">
                Value and expected close date are frozen for reporting.
              </p>
            </div>
          )}

          {opportunity.status === 'lost' && (
            <div>
              <p className="opp-outcome-line">
                <strong>Lost</strong>{' '}
                {opportunity.lost_at
                  ? `on ${formatDateTime(opportunity.lost_at)}`
                  : ''}
              </p>
              <p className="opp-lost-reason">
                {opportunity.lost_reason ?? 'No reason recorded.'}
              </p>
            </div>
          )}

          {opportunity.status === 'open' && !canEdit && (
            <p className="sec-note">
              You can view this deal but not change it.
            </p>
          )}
        </div>
      </section>
    </>
  );
}
