'use client';

import { FormEvent, useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth';
import { apiFetch } from '@/lib/api';
import { responseError } from '@/lib/ui';
import { PipelineBoard } from '@/components/pipeline-board';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';

interface Stage {
  id: string;
  pipeline_id: string;
  name: string;
  position: number;
  probability: number;
  created_at: string;
  updated_at: string;
}

interface Pipeline {
  id: string;
  name: string;
  is_default: boolean;
  created_at: string;
  updated_at: string;
  stages: Stage[];
}

interface Notice {
  kind: 'ok' | 'error';
  text: string;
}

function PipelineConfiguration({ onShowBoard }: { onShowBoard: () => void }) {
  const { user } = useAuth();
  const canEdit = user?.role === 'admin' || user?.role === 'manager';
  const canCreate = user?.role === 'admin';

  const [pipelines, setPipelines] = useState<Pipeline[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadReloadKey, setLoadReloadKey] = useState(0);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  const [newName, setNewName] = useState('');
  const [newStageName, setNewStageName] = useState('New stage');
  const [newStageProbability, setNewStageProbability] = useState('10');

  const selected = pipelines.find((pipeline) => pipeline.id === selectedId) ?? null;

  useEffect(() => {
    let cancelled = false;

    apiFetch('/pipelines?limit=100')
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(await responseError(response));
        }
        return response.json();
      })
      .then((data) => {
        if (cancelled) return;
        const items = data.items as Pipeline[];
        setPipelines(items);
        setSelectedId((current) =>
          items.some((pipeline) => pipeline.id === current)
            ? current
            : (items[0]?.id ?? null),
        );
        setLoadError(null);
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setLoadError(
            caught instanceof Error ? caught.message : 'Unable to load pipelines',
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [loadReloadKey]);

  async function refresh(nextId?: string) {
    const response = await apiFetch('/pipelines?limit=100');

    if (!response.ok) {
      throw new Error(await responseError(response));
    }

    const data = await response.json();
    const items = data.items as Pipeline[];
    setPipelines(items);
    setSelectedId((current) => {
      const wanted = nextId ?? current;
      return items.some((pipeline) => pipeline.id === wanted)
        ? wanted
        : (items[0]?.id ?? null);
    });
  }

  function applyPipeline(pipeline: Pipeline) {
    setPipelines((current) =>
      current.map((item) =>
        item.id === pipeline.id ? pipeline : item,
      ),
    );
  }

  async function createPipeline(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy('create');
    setNotice(null);

    const probability = Number(newStageProbability);

    if (!Number.isInteger(probability) || probability < 0 || probability > 100) {
      setNotice({
        kind: 'error',
        text: 'Stage probability must be a whole number from 0 to 100.',
      });
      setBusy(null);
      return;
    }

    const response = await apiFetch('/pipelines', {
      method: 'POST',
      body: JSON.stringify({
        name: newName,
        stages: [{ name: newStageName, probability }],
      }),
    });

    if (!response.ok) {
      setNotice({ kind: 'error', text: await responseError(response) });
      setBusy(null);
      return;
    }

    const data = await response.json();
    await refresh(data.pipeline.id);
    setNewName('');
    setNewStageName('New stage');
    setNewStageProbability('10');
    setShowCreate(false);
    setNotice({ kind: 'ok', text: `${data.pipeline.name} created.` });
    setBusy(null);
  }

  async function deletePipeline() {
    if (!selected) return;

    if (
      !window.confirm(
        `Delete ${selected.name}? Its stages will be removed. This cannot be undone.`,
      )
    ) {
      return;
    }

    setBusy('delete');
    setNotice(null);

    const response = await apiFetch(`/pipelines/${selected.id}`, {
      method: 'DELETE',
    });

    if (!response.ok) {
      setNotice({ kind: 'error', text: await responseError(response) });
      setBusy(null);
      return;
    }

    await refresh();
    setNotice({ kind: 'ok', text: `${selected.name} deleted.` });
    setBusy(null);
  }

  async function makeDefault() {
    if (!selected) return;

    setBusy('default');
    setNotice(null);

    const response = await apiFetch(`/pipelines/${selected.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ is_default: true }),
    });

    if (!response.ok) {
      setNotice({ kind: 'error', text: await responseError(response) });
      setBusy(null);
      return;
    }

    await refresh(selected.id);
    setNotice({
      kind: 'ok',
      text: `${selected.name} is now the default pipeline.`,
    });
    setBusy(null);
  }

  return (
    <section className="sec">
      <div className="sec-head">
        <h2>Pipeline configuration</h2>
        <div className="sec-tools">
          <span className="sec-note">
            {canEdit
              ? 'Stages and probabilities drive the board'
              : 'Read-only — ask a manager to change the structure'}
          </span>
          <button
            type="button"
            className="btn btn--sm btn--ghost"
            onClick={onShowBoard}
          >
            Back to board
          </button>
          {canCreate && (
            <button
              type="button"
              className="btn btn--sm"
              onClick={() => setShowCreate((current) => !current)}
              aria-expanded={showCreate}
            >
              {showCreate ? 'Cancel' : 'New pipeline'}
            </button>
          )}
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

      {showCreate && canCreate && (
        <div className="pipeline-create">
          <form className="settings-form" onSubmit={createPipeline}>
            <div className="form-row">
              <div className="field">
                <label htmlFor="pipeline-name">Pipeline name</label>
                <input
                  id="pipeline-name"
                  value={newName}
                  onChange={(event) => setNewName(event.target.value)}
                  placeholder="e.g. Partnerships"
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="stage-name">First stage</label>
                <input
                  id="stage-name"
                  value={newStageName}
                  onChange={(event) => setNewStageName(event.target.value)}
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="stage-probability">Probability %</label>
                <input
                  id="stage-probability"
                  type="number"
                  min={0}
                  max={100}
                  step={1}
                  value={newStageProbability}
                  onChange={(event) => setNewStageProbability(event.target.value)}
                  required
                />
              </div>
            </div>

            <div className="form-actions">
              <button type="submit" className="btn btn--sm" disabled={busy !== null}>
                Create pipeline
              </button>
              <span className="sec-note">You can add more stages after creating it.</span>
            </div>
          </form>
        </div>
      )}

      {loading ? (
        <LoadingState label="Loading pipelines" variant="list" rows={3} />
      ) : loadError ? (
        <ErrorState
          title="We could not load pipelines."
          message={loadError}
          onRetry={() => setLoadReloadKey((current) => current + 1)}
        />
      ) : pipelines.length === 0 ? (
        <EmptyState
          title="No pipelines yet."
          hint="Create a pipeline to define the stages deals move through."
          action={
            canCreate ? (
              <button
                type="button"
                className="btn btn--sm"
                onClick={() => setShowCreate(true)}
              >
                New pipeline
              </button>
            ) : (
              <button type="button" className="btn btn--sm btn--ghost" onClick={onShowBoard}>
                Back to board
              </button>
            )
          }
        />
      ) : (
        <div className="pipeline-layout">
          <aside className="pipeline-list-wrap" aria-label="Pipelines">
            <div className="pipeline-list">
              {pipelines.map((pipeline) => (
                <button
                  key={pipeline.id}
                  type="button"
                  className="pipeline-item"
                  aria-current={pipeline.id === selectedId ? 'true' : undefined}
                  onClick={() => setSelectedId(pipeline.id)}
                >
                  <span className="pipeline-item-name">
                    {pipeline.name}
                    {pipeline.is_default && (
                      <span className="pipeline-badge">Default</span>
                    )}
                  </span>
                  <span className="pipeline-item-meta">
                    {pipeline.stages.length}{' '}
                    {pipeline.stages.length === 1 ? 'stage' : 'stages'}
                  </span>
                </button>
              ))}
            </div>
          </aside>

          <div className="pipeline-panel">
            {selected && (
              <PipelineEditor
                key={`${selected.id}:${selected.updated_at}`}
                pipeline={selected}
                canEdit={canEdit}
                canDelete={canCreate}
                busy={busy}
                onBusy={setBusy}
                onNotice={setNotice}
                onRefresh={async () => refresh(selected.id)}
                onApply={applyPipeline}
                onDelete={deletePipeline}
                onMakeDefault={makeDefault}
              />
            )}
          </div>
        </div>
      )}
    </section>
  );
}

interface PipelineEditorProps {
  pipeline: Pipeline;
  canEdit: boolean;
  canDelete: boolean;
  busy: string | null;
  onBusy: (value: string | null) => void;
  onNotice: (notice: Notice | null) => void;
  onRefresh: () => Promise<void>;
  onApply: (pipeline: Pipeline) => void;
  onDelete: () => void;
  onMakeDefault: () => void;
}

function PipelineEditor({
  pipeline,
  canEdit,
  canDelete,
  busy,
  onBusy,
  onNotice,
  onRefresh,
  onApply,
  onDelete,
  onMakeDefault,
}: PipelineEditorProps) {
  const [name, setName] = useState(pipeline.name);
  const [stageName, setStageName] = useState('');
  const [stageProbability, setStageProbability] = useState('0');

  async function saveName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (name.trim() === pipeline.name) {
      onNotice(null);
      return;
    }

    onBusy('name');
    onNotice(null);

    const response = await apiFetch(`/pipelines/${pipeline.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    });

    if (!response.ok) {
      onNotice({ kind: 'error', text: await responseError(response) });
      onBusy(null);
      return;
    }

    const data = await response.json();
    onApply(data.pipeline as Pipeline);
    onNotice({ kind: 'ok', text: 'Pipeline name saved.' });
    onBusy(null);
  }

  async function addStage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onBusy('add-stage');
    onNotice(null);

    const probability = Number(stageProbability);

    if (!Number.isInteger(probability) || probability < 0 || probability > 100) {
      onNotice({
        kind: 'error',
        text: 'Stage probability must be a whole number from 0 to 100.',
      });
      onBusy(null);
      return;
    }

    const response = await apiFetch(`/pipelines/${pipeline.id}/stages`, {
      method: 'POST',
      body: JSON.stringify({ name: stageName, probability }),
    });

    if (!response.ok) {
      onNotice({ kind: 'error', text: await responseError(response) });
      onBusy(null);
      return;
    }

    setStageName('');
    setStageProbability('0');
    await onRefresh();
    onNotice({ kind: 'ok', text: 'Stage added.' });
    onBusy(null);
  }

  async function moveStage(index: number, direction: -1 | 1) {
    const target = index + direction;

    if (target < 0 || target >= pipeline.stages.length) {
      return;
    }

    const ids = pipeline.stages.map((stage) => stage.id);
    [ids[index], ids[target]] = [ids[target], ids[index]];

    onBusy('reorder');
    onNotice(null);

    const response = await apiFetch(`/pipelines/${pipeline.id}/stages/order`, {
      method: 'PUT',
      body: JSON.stringify({ stage_ids: ids }),
    });

    if (!response.ok) {
      onNotice({ kind: 'error', text: await responseError(response) });
      onBusy(null);
      return;
    }

    const data = await response.json();
    onApply(data.pipeline as Pipeline);
    onNotice({ kind: 'ok', text: 'Stage order saved.' });
    onBusy(null);
  }

  return (
    <>
      <div className="pipeline-head">
        <form className="pipeline-name-form" onSubmit={saveName}>
          <div className="field">
            <label htmlFor="pipeline-current-name">Pipeline name</label>
            <input
              id="pipeline-current-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              disabled={!canEdit}
              required
            />
          </div>

          <div className="pipeline-head-actions">
            {canEdit && (
              <button
                type="submit"
                className="btn btn--sm btn--ghost"
                disabled={busy !== null || name.trim() === pipeline.name}
              >
                Save name
              </button>
            )}
            {pipeline.is_default ? (
              <span className="status status--flag">Default pipeline</span>
            ) : (
              canEdit && (
                <button
                  type="button"
                  className="btn btn--sm btn--ghost"
                  disabled={busy !== null}
                  onClick={onMakeDefault}
                >
                  Make default
                </button>
              )
            )}
            {canDelete && !pipeline.is_default && (
              <button
                type="button"
                className="btn btn--sm btn--danger"
                disabled={busy !== null}
                onClick={onDelete}
              >
                Delete pipeline
              </button>
            )}
          </div>
        </form>
      </div>

      <div className="stage-config-head">
        <div>
          <h3>Stages</h3>
          <p className="sec-note">
            Ordered left to right on the board. Probability is the default for new
            opportunities.
          </p>
        </div>
        <span className="sec-note">{pipeline.stages.length} configured</span>
      </div>

      <div className="stage-scroll">
        <table className="stage-table">
          <thead>
            <tr>
              <th scope="col">#</th>
              <th scope="col">Stage</th>
              <th scope="col">Probability</th>
              <th scope="col"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {pipeline.stages.map((stage, index) => (
              <StageRow
                key={stage.id}
                pipelineId={pipeline.id}
                stage={stage}
                canEdit={canEdit}
                busy={busy}
                isFirst={index === 0}
                isLast={index === pipeline.stages.length - 1}
                onBusy={onBusy}
                onNotice={onNotice}
                onApply={onApply}
                onMove={(direction) => void moveStage(index, direction)}
              />
            ))}
          </tbody>
        </table>
      </div>

      {canEdit && (
        <form className="add-stage" onSubmit={addStage}>
          <div className="field">
            <label htmlFor="add-stage-name">New stage</label>
            <input
              id="add-stage-name"
              value={stageName}
              onChange={(event) => setStageName(event.target.value)}
              placeholder="e.g. Discovery"
              required
            />
          </div>

          <div className="field field--prob">
            <label htmlFor="add-stage-probability">Probability %</label>
            <input
              id="add-stage-probability"
              type="number"
              min={0}
              max={100}
              step={1}
              value={stageProbability}
              onChange={(event) => setStageProbability(event.target.value)}
              required
            />
          </div>

          <button type="submit" className="btn btn--sm" disabled={busy !== null}>
            Add stage
          </button>
        </form>
      )}
    </>
  );
}

interface StageRowProps {
  pipelineId: string;
  stage: Stage;
  canEdit: boolean;
  busy: string | null;
  isFirst: boolean;
  isLast: boolean;
  onBusy: (value: string | null) => void;
  onNotice: (notice: Notice | null) => void;
  onApply: (pipeline: Pipeline) => void;
  onMove: (direction: -1 | 1) => void;
}

function StageRow({
  pipelineId,
  stage,
  canEdit,
  busy,
  isFirst,
  isLast,
  onBusy,
  onNotice,
  onApply,
  onMove,
}: StageRowProps) {
  const [name, setName] = useState(stage.name);
  const [probability, setProbability] = useState(String(stage.probability));

  useEffect(() => {
    setName(stage.name);
    setProbability(String(stage.probability));
  }, [stage.name, stage.probability]);

  const dirty =
    name.trim() !== stage.name || Number(probability) !== stage.probability;

  async function save() {
    onBusy(stage.id);
    onNotice(null);

    const value = Number(probability);

    if (!Number.isInteger(value) || value < 0 || value > 100) {
      onNotice({
        kind: 'error',
        text: 'Stage probability must be a whole number from 0 to 100.',
      });
      onBusy(null);
      return;
    }

    const response = await apiFetch(
      `/pipelines/${pipelineId}/stages/${stage.id}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ name, probability: value }),
      },
    );

    if (!response.ok) {
      onNotice({ kind: 'error', text: await responseError(response) });
      onBusy(null);
      return;
    }

    const data = await response.json();
    const updated = data.stage as Stage;

    setName(updated.name);
    setProbability(String(updated.probability));

    const listResponse = await apiFetch('/pipelines?limit=100');
    if (listResponse.ok) {
      const list = await listResponse.json();
      const pipeline = (list.items as Pipeline[]).find(
        (item) => item.id === pipelineId,
      );
      if (pipeline) onApply(pipeline);
    }

    onNotice({ kind: 'ok', text: 'Stage saved.' });
    onBusy(null);
  }

  return (
    <tr>
      <td className="stage-pos">{stage.position}</td>
      <td>
        <input
          className="stage-input"
          aria-label={`Stage ${stage.position} name`}
          value={name}
          onChange={(event) => setName(event.target.value)}
          disabled={!canEdit}
          required
        />
      </td>
      <td>
        <input
          className="stage-input stage-prob"
          aria-label={`${name || 'Stage'} probability`}
          type="number"
          min={0}
          max={100}
          step={1}
          value={probability}
          onChange={(event) => setProbability(event.target.value)}
          disabled={!canEdit}
          required
        />
      </td>
      <td>
        <div className="stage-actions">
          {canEdit && (
            <>
              <button
                type="button"
                className="icon-btn"
                aria-label={`Move ${stage.name} up`}
                disabled={busy !== null || isFirst}
                onClick={() => onMove(-1)}
              >
                ↑
              </button>
              <button
                type="button"
                className="icon-btn"
                aria-label={`Move ${stage.name} down`}
                disabled={busy !== null || isLast}
                onClick={() => onMove(1)}
              >
                ↓
              </button>
              <button
                type="button"
                className="btn btn--sm btn--ghost"
                disabled={busy !== null || !dirty}
                onClick={() => void save()}
              >
                Save
              </button>
            </>
          )}
        </div>
      </td>
    </tr>
  );
}


export default function PipelinesPage() {
  const [view, setView] = useState<'board' | 'configuration'>('board');

  if (view === 'configuration') {
    return <PipelineConfiguration onShowBoard={() => setView('board')} />;
  }

  return <PipelineBoard onConfigure={() => setView('configuration')} />;
}
