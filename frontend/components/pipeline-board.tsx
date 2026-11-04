'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/lib/auth';
import { apiFetch } from '@/lib/api';
import { formatDateOnly, formatMoney, initials, responseError } from '@/lib/ui';
import {
  EmptyState,
  ErrorState,
  InlineError,
  LoadingState,
} from '@/components/states';

interface Stage {
  id: string;
  pipeline_id: string;
  name: string;
  position: number;
  probability: number;
}

interface Pipeline {
  id: string;
  name: string;
  is_default: boolean;
  stages: Stage[];
}

interface Opportunity {
  id: string;
  title: string;
  value: number;
  currency: string;
  probability: number;
  probability_overridden: boolean;
  expected_close_date: string | null;
  status: 'open' | 'won' | 'lost';
  owner_id: string | null;
  stage_id: string;
  pipeline_id: string;
  lead_score: number | null;
  owner: { id: string; name: string } | null;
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

interface PipelineBoardProps {
  onConfigure: () => void;
}

export function PipelineBoard({ onConfigure }: PipelineBoardProps) {
  const { user } = useAuth();
  const [pipelines, setPipelines] = useState<Pipeline[]>([]);
  const [pipelineId, setPipelineId] = useState('');
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [owners, setOwners] = useState<OwnerOption[]>([]);
  const [currency, setCurrency] = useState('USD');
  const [statusFilter, setStatusFilter] = useState('open');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [initialReloadKey, setInitialReloadKey] = useState(0);

  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [value, setValue] = useState('0');
  const [stageId, setStageId] = useState('');
  const [probability, setProbability] = useState('');
  const [closeDate, setCloseDate] = useState('');
  const [ownerId, setOwnerId] = useState('');
  const [creating, setCreating] = useState(false);

  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<string | null>(null);
  const [movingId, setMovingId] = useState<string | null>(null);

  const selectedPipeline =
    pipelines.find((pipeline) => pipeline.id === pipelineId) ?? null;
  const stages = useMemo(
    () =>
      [...(selectedPipeline?.stages ?? [])].sort(
        (a, b) => a.position - b.position,
      ),
    [selectedPipeline],
  );
  const today = new Date().toISOString().slice(0, 10);

  useEffect(() => {
    let cancelled = false;

    Promise.all([
      apiFetch('/pipelines?limit=100'),
      apiFetch('/opportunities/owners'),
      apiFetch('/settings'),
    ])
      .then(async ([pipelineResponse, ownerResponse, settingsResponse]) => {
        if (!pipelineResponse.ok) {
          throw new Error(await responseError(pipelineResponse));
        }

        const pipelineData = await pipelineResponse.json();
        const ownerData = ownerResponse.ok
          ? await ownerResponse.json()
          : { items: [] };
        const settingsData = settingsResponse.ok
          ? await settingsResponse.json()
          : null;

        if (cancelled) return;

        const items = pipelineData.items as Pipeline[];
        setPipelines(items);
        setOwners(ownerData.items as OwnerOption[]);
        if (settingsData) {
          setCurrency(settingsData.settings.currency as string);
        }

        const preferred =
          items.find((pipeline) => pipeline.is_default) ?? items[0] ?? null;
        setPipelineId(preferred?.id ?? '');
        setStageId(
          [...(preferred?.stages ?? [])].sort(
            (a, b) => a.position - b.position,
          )[0]?.id ?? '',
        );
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setError(caught instanceof Error ? caught.message : 'Unable to load board');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [initialReloadKey]);

  useEffect(() => {
    if (!pipelineId) return;

    let cancelled = false;
    const params = new URLSearchParams();
    params.set('pipeline_id', pipelineId);
    params.set('limit', '100');
    if (statusFilter !== 'all') {
      params.set('status', statusFilter);
    }

    setLoading(true);

    apiFetch(`/opportunities?${params.toString()}`)
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(await responseError(response));
        }
        return response.json();
      })
      .then((data) => {
        if (!cancelled) {
          setOpportunities(data.items as Opportunity[]);
          setError(null);
        }
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setError(caught instanceof Error ? caught.message : 'Unable to load deals');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [pipelineId, statusFilter, reloadKey]);

  useEffect(() => {
    setOwnerId(user?.id ?? '');
  }, [user?.id]);

  useEffect(() => {
    setStageId(stages[0]?.id ?? '');
  }, [stages]);

  function refresh() {
    setReloadKey((key) => key + 1);
  }

  async function createOpportunity(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreating(true);
    setError(null);
    setNotice(null);

    const numericValue = Number(value);

    if (!Number.isFinite(numericValue) || numericValue < 0) {
      setError('Value must be a number of zero or more.');
      setCreating(false);
      return;
    }

    const body: Record<string, unknown> = {
      title,
      value: numericValue,
      pipeline_id: pipelineId,
      stage_id: stageId,
    };

    if (probability.trim() !== '') {
      const numericProbability = Number(probability);

      if (
        !Number.isInteger(numericProbability) ||
        numericProbability < 0 ||
        numericProbability > 100
      ) {
        setError('Probability must be a whole number from 0 to 100.');
        setCreating(false);
        return;
      }

      body.probability = numericProbability;
    }

    if (closeDate) body.expected_close_date = closeDate;
    if (ownerId) body.owner_id = ownerId;

    const response = await apiFetch('/opportunities', {
      method: 'POST',
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      setError(await responseError(response));
      setCreating(false);
      return;
    }

    const data = await response.json();
    setTitle('');
    setValue('0');
    setProbability('');
    setCloseDate('');
    setShowCreate(false);
    refresh();
    setNotice({
      kind: 'ok',
      text: `${data.opportunity.title} added to ${data.opportunity.stage_name}.`,
    });
    setCreating(false);
  }

  async function moveOpportunity(opportunityId: string, nextStageId: string) {
    const opportunity = opportunities.find((item) => item.id === opportunityId);
    const nextStage = stages.find((stage) => stage.id === nextStageId);

    if (
      !opportunity ||
      !nextStage ||
      opportunity.stage_id === nextStageId ||
      opportunity.status !== 'open'
    ) {
      return;
    }

    setMovingId(opportunityId);
    setError(null);
    setNotice(null);

    const response = await apiFetch(`/opportunities/${opportunityId}/stage`, {
      method: 'PATCH',
      body: JSON.stringify({ stage_id: nextStageId }),
    });

    if (!response.ok) {
      setError(await responseError(response));
      setMovingId(null);
      return;
    }

    refresh();
    setNotice({
      kind: 'ok',
      text: `${opportunity.title} moved to ${nextStage.name}.`,
    });
    setMovingId(null);
  }

  if (loading && pipelines.length === 0) {
    return (
      <section className="sec">
        <div className="sec-head">
          <h2>Pipeline board</h2>
        </div>
        <LoadingState label="Loading pipeline" variant="board" rows={4} />
      </section>
    );
  }

  if (error && pipelines.length === 0) {
    return (
      <section className="sec">
        <div className="sec-head">
          <h2>Pipeline board</h2>
        </div>
        <ErrorState
          title="We could not load the pipeline board."
          message={error}
          onRetry={() => setInitialReloadKey((current) => current + 1)}
        />
      </section>
    );
  }

  if (pipelines.length === 0) {
    return (
      <section className="sec">
        <div className="sec-head">
          <h2>Pipeline board</h2>
        </div>
        <EmptyState
          title="No pipelines yet."
          hint="Create a pipeline and stages before adding opportunities."
          action={
            <button type="button" className="btn btn--sm" onClick={onConfigure}>
              Configure pipelines
            </button>
          }
        />
      </section>
    );
  }

  const totalValue = opportunities.reduce(
    (sum, opportunity) => sum + opportunity.value,
    0,
  );
  const canManage = user?.role !== 'rep';

  return (
    <section className="sec">
      <div className="sec-head">
        <h2>{selectedPipeline?.name ?? 'Pipeline board'}</h2>
        <div className="sec-tools">
          <select
            className="select"
            aria-label="Select pipeline"
            value={pipelineId}
            onChange={(event) => setPipelineId(event.target.value)}
          >
            {pipelines.map((pipeline) => (
              <option key={pipeline.id} value={pipeline.id}>
                {pipeline.name}
                {pipeline.is_default ? ' (default)' : ''}
              </option>
            ))}
          </select>

          <select
            className="select"
            aria-label="Filter by deal status"
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
          >
            <option value="open">Open deals</option>
            <option value="all">All statuses</option>
            <option value="won">Won</option>
            <option value="lost">Lost</option>
          </select>

          <span className="sec-note">
            {opportunities.length}{' '}
            {opportunities.length === 1 ? 'deal' : 'deals'} ·{' '}
            {formatMoney(totalValue, currency)}
          </span>

          <button
            type="button"
            className="btn btn--sm btn--ghost"
            onClick={onConfigure}
          >
            Configure
          </button>
          <button
            type="button"
            className="btn btn--sm"
            onClick={() => setShowCreate((current) => !current)}
            aria-expanded={showCreate}
          >
            {showCreate ? 'Cancel' : 'New opportunity'}
          </button>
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
      {error && (
        <InlineError message={error} onRetry={refresh} />
      )}

      {showCreate && (
        <div className="opp-create">
          <form className="settings-form" onSubmit={createOpportunity}>
            <div className="form-row">
              <div className="field">
                <label htmlFor="opp-title">Deal title</label>
                <input
                  id="opp-title"
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="e.g. Harborline renewal"
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="opp-value">Value ({currency})</label>
                <input
                  id="opp-value"
                  type="number"
                  min={0}
                  step="0.01"
                  value={value}
                  onChange={(event) => setValue(event.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="opp-stage">Stage</label>
                <select
                  id="opp-stage"
                  value={stageId}
                  onChange={(event) => setStageId(event.target.value)}
                  required
                >
                  {stages.map((stage) => (
                    <option key={stage.id} value={stage.id}>
                      {stage.name} · {stage.probability}%
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="form-row">
              <div className="field">
                <label htmlFor="opp-probability">Probability % (optional)</label>
                <input
                  id="opp-probability"
                  type="number"
                  min={0}
                  max={100}
                  step={1}
                  value={probability}
                  onChange={(event) => setProbability(event.target.value)}
                  placeholder="Stage default"
                />
              </div>
              <div className="field">
                <label htmlFor="opp-close">Expected close (optional)</label>
                <input
                  id="opp-close"
                  type="date"
                  min={today}
                  value={closeDate}
                  onChange={(event) => setCloseDate(event.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="opp-owner">Owner</label>
                <select
                  id="opp-owner"
                  value={ownerId}
                  onChange={(event) => setOwnerId(event.target.value)}
                  disabled={!canManage}
                >
                  {canManage && <option value="">Me (default)</option>}
                  {owners.map((owner) => (
                    <option key={owner.id} value={owner.id}>
                      {owner.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="form-actions">
              <button
                type="submit"
                className="btn btn--sm"
                disabled={creating || !stageId}
              >
                Add opportunity
              </button>
              <span className="sec-note">
                Leave probability blank to follow the stage default.
              </span>
            </div>
          </form>
        </div>
      )}

      {loading ? (
        <LoadingState label="Loading deals" variant="board" rows={Math.max(stages.length, 1)} />
      ) : (
        <div className="board-scroll">
          <div
            className="board"
            style={{
              gridTemplateColumns: `repeat(${Math.max(stages.length, 1)}, minmax(196px, 1fr))`,
              minWidth: `${Math.max(stages.length, 1) * 196}px`,
            }}
          >
            {stages.map((stage) => {
              const stageDeals = opportunities.filter(
                (opportunity) => opportunity.stage_id === stage.id,
              );
              const stageValue = stageDeals.reduce(
                (sum, opportunity) => sum + opportunity.value,
                0,
              );

              return (
                <div
                  key={stage.id}
                  className={`stage ${dragOverStage === stage.id ? 'stage--over' : ''}`}
                  onDragOver={(event) => {
                    if (!draggingId) return;
                    event.preventDefault();
                    event.dataTransfer.dropEffect = 'move';
                    setDragOverStage(stage.id);
                  }}
                  onDragLeave={() => setDragOverStage(null)}
                  onDrop={(event) => {
                    event.preventDefault();
                    const opportunityId =
                      event.dataTransfer.getData('text/plain') || draggingId;
                    setDragOverStage(null);
                    setDraggingId(null);
                    if (opportunityId) {
                      void moveOpportunity(opportunityId, stage.id);
                    }
                  }}
                >
                  <div className="stage-head">
                    <div className="stage-name">
                      {stage.name}
                      <span className="stage-probability">{stage.probability}%</span>
                    </div>
                    <div className="stage-meta">
                      {stageDeals.length}{' '}
                      {stageDeals.length === 1 ? 'deal' : 'deals'} ·{' '}
                      {formatMoney(stageValue, currency)}
                    </div>
                  </div>

                  <div className="stage-list">
                    {stageDeals.map((opportunity) => {
                      const canMove =
                        opportunity.status === 'open' &&
                        (canManage || opportunity.owner_id === user?.id);

                      return (
                        <Link
                          key={opportunity.id}
                          href={`/pipelines/opportunities/${opportunity.id}`}
                          className={`ticket ${
                            opportunity.lead_score !== null &&
                            opportunity.lead_score >= 80
                              ? 'ticket--hot'
                              : ''
                          } ${opportunity.status === 'lost' ? 'ticket--lost' : ''} ${
                            draggingId === opportunity.id ? 'ticket--dragging' : ''
                          } ${movingId === opportunity.id ? 'ticket--busy' : ''}`}
                          draggable={canMove}
                          onDragStart={(event) => {
                            if (!canMove) {
                              event.preventDefault();
                              return;
                            }
                            event.dataTransfer.setData(
                              'text/plain',
                              opportunity.id,
                            );
                            event.dataTransfer.effectAllowed = 'move';
                            setDraggingId(opportunity.id);
                          }}
                          onDragEnd={() => setDraggingId(null)}
                        >
                          <span className="ticket-name">{opportunity.title}</span>
                          <span className="ticket-row">
                            <span className="ticket-value">
                              {formatMoney(opportunity.value, opportunity.currency)}
                            </span>
                            <span className="ticket-owner">
                              {opportunity.owner ? (
                                <>
                                  <span className="owner" aria-hidden="true">
                                    {initials(opportunity.owner.name)}
                                  </span>
                                  <span className="sr-only">
                                    Owner {opportunity.owner.name}
                                  </span>
                                </>
                              ) : (
                                <span className="ticket-unassigned">Unassigned</span>
                              )}
                            </span>
                          </span>
                          <span className="ticket-row">
                            <span className="ticket-prob">
                              {opportunity.probability}% ·{' '}
                              {formatDateOnly(opportunity.expected_close_date)}
                            </span>
                            <ScoreTicks score={opportunity.lead_score} />
                          </span>
                          {opportunity.status !== 'open' && (
                            <span className={`ticket-status status status--${opportunity.status}`}>
                              {opportunity.status}
                            </span>
                          )}
                        </Link>
                      );
                    })}

                    {stageDeals.length === 0 && (
                      <p className="stage-empty">
                        {statusFilter === 'open'
                          ? 'Drop a deal here'
                          : 'Nothing in this stage'}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}

function ScoreTicks({ score }: { score: number | null }) {
  if (score === null) {
    return null;
  }

  const filled = Math.ceil(score / 20);

  return (
    <span className="ticks" aria-label={`Lead score ${score}`}>
      {[0, 1, 2, 3, 4].map((index) => (
        <i
          key={index}
          className={`${index < filled ? 'on' : ''} ${score >= 80 ? 'hot' : ''}`}
        />
      ))}
    </span>
  );
}
