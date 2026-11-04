'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { responseError } from '@/lib/ui';

interface AgentArtifact {
  kind: 'summary' | 'draft' | 'next_action' | 'score_explanation';
  record_type: 'lead' | 'opportunity';
  record_id: string;
  record_name: string;
  href: string;
  score?: { value: number; band: string; reasons: string[] };
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  error?: boolean;
  artifacts?: AgentArtifact[];
}

interface ToolEvent {
  name: string;
  ok: boolean;
  input?: Record<string, unknown>;
  count?: number | null;
  error?: string;
}

const SUGGESTIONS = [
  'Which leads have had no activity in 14 days?',
  'Show me the open deals in the pipeline',
  'Which leads are unassigned?',
];

const TOOL_LABELS: Record<string, string> = {
  list_leads: 'Lead list',
  get_lead: 'Lead detail',
  list_opportunities: 'Deal list',
  get_opportunity: 'Deal detail',
  summarize_record: 'Record summary',
  draft_followup: 'Draft context',
  next_best_action: 'Deal context',
  explain_lead_score: 'Score factors',
};

export default function AgentPage() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [status, setStatus] = useState('Ready');
  const [toolEvents, setToolEvents] = useState<ToolEvent[]>([]);
  const [interactionId, setInteractionId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const threadRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const thread = threadRef.current;

    if (thread) {
      thread.scrollTop = thread.scrollHeight;
    }
  }, [messages, streaming]);

  async function sendPrompt(value: string) {
    const prompt = value.trim();

    if (!prompt || streaming) {
      return;
    }

    const history = messages
      .filter((message) => !message.error && message.content.trim())
      .map((message) => ({
        role: message.role,
        content: message.content,
      }));
    const assistantId = newId();

    setMessages((current) => [
      ...current,
      { id: newId(), role: 'user', content: prompt },
      { id: assistantId, role: 'assistant', content: '' },
    ]);
    setInput('');
    setStreaming(true);
    setStatus('Reading your CRM…');
    setToolEvents([]);
    setInteractionId(null);
    setError(null);

    let answer = '';
    let completed = false;
    let failed = false;

    const updateAssistant = (
      content: string,
      isError = false,
      artifacts?: AgentArtifact[],
    ) => {
      setMessages((current) =>
        current.map((message) =>
          message.id === assistantId
            ? { ...message, content, error: isError, artifacts }
            : message,
        ),
      );
    };

    try {
      const response = await apiFetch('/agent/chat', {
        method: 'POST',
        body: JSON.stringify({ message: prompt, history }),
      });

      if (!response.ok) {
        throw new Error(await responseError(response));
      }

      if (!response.body) {
        throw new Error('The agent returned no response stream');
      }

      await consumeSse(response, (event, data) => {
        if (event === 'start') {
          setStatus('Thinking…');
          return;
        }

        if (event === 'tool_call') {
          const tool = data as unknown as ToolEvent;
          setToolEvents((current) => [...current, tool]);
          setStatus(
            `Read ${TOOL_LABELS[tool.name] ?? tool.name}${
              tool.ok ? '' : ' — failed'
            }`,
          );
          return;
        }

        if (event === 'delta') {
          answer += typeof data.text === 'string' ? data.text : '';
          updateAssistant(answer);
          return;
        }

        if (event === 'done') {
          completed = true;
          const finalText =
            typeof data.text === 'string' && data.text ? data.text : answer;
          answer = finalText;
          updateAssistant(finalText, false, parseArtifacts(data.artifacts));
          setInteractionId(
            typeof data.interaction_id === 'string'
              ? data.interaction_id
              : null,
          );
          setStatus('Ready');
          return;
        }

        if (event === 'error') {
          failed = true;
          const message =
            typeof data.message === 'string'
              ? data.message
              : 'The agent could not finish this request.';
          const content = answer ? `${answer}\n\n${message}` : message;
          updateAssistant(content, true);
          setInteractionId(
            typeof data.interaction_id === 'string'
              ? data.interaction_id
              : null,
          );
          setError(message);
          setStatus('Needs attention');
        }
      });

      if (!completed && !failed) {
        const message = 'The connection ended before the agent finished.';
        updateAssistant(answer ? `${answer}\n\n${message}` : message, true);
        setError(message);
        setStatus('Needs attention');
      }
    } catch (caught) {
      failed = true;
      const message =
        caught instanceof Error
          ? caught.message
          : 'The agent could not finish this request.';
      updateAssistant(message, true);
      setError(message);
      setStatus('Needs attention');
    } finally {
      setStreaming(false);

      if (completed) {
        setStatus('Ready');
      }

      inputRef.current?.focus();
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendPrompt(input);
  }

  function newChat() {
    if (streaming) {
      return;
    }

    setMessages([]);
    setInput('');
    setStatus('Ready');
    setToolEvents([]);
    setInteractionId(null);
    setError(null);
    inputRef.current?.focus();
  }

  return (
    <section className="agent-module agent-page" aria-label="Conversation with Relay">
      <div className="thread-col">
        <div className="thread" ref={threadRef} aria-live="polite">
          <div className="msg msg--agent agent-intro">
            <p>
              I&apos;m Relay. Ask me to summarize a record, draft a follow-up,
              recommend a next step, or explain a lead score. I read your CRM
              data before answering, and every prompt is logged.
            </p>
          </div>

          {messages.map((message) => {
            const pending =
              streaming &&
              message.role === 'assistant' &&
              !message.content;

            return (
              <div
                key={message.id}
                className={`msg msg--${
                  message.role === 'assistant' ? 'agent' : 'user'
                }${message.error ? ' msg--error' : ''}`}
              >
                {pending ? (
                  <p className="agent-typing">Reading your CRM…</p>
                ) : (
                  <>
                    <p className="agent-message-body">{message.content}</p>
                    {message.artifacts?.map((artifact) => (
                      <AgentArtifactCard
                        key={`${artifact.kind}-${artifact.record_id}`}
                        artifact={artifact}
                        content={message.content}
                      />
                    ))}
                  </>
                )}
              </div>
            );
          })}
        </div>

        <div className="composer-area">
          <div className="chips" aria-label="Suggested prompts">
            {SUGGESTIONS.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                className="chip"
                disabled={streaming}
                onClick={() => void sendPrompt(suggestion)}
              >
                {suggestion}
              </button>
            ))}
          </div>
          <form className="composer" onSubmit={submit}>
            <label className="sr-only" htmlFor="agent-prompt">
              Ask Relay
            </label>
            <input
              id="agent-prompt"
              ref={inputRef}
              name="prompt"
              type="text"
              autoComplete="off"
              placeholder="Ask Relay about your leads, deals, or bookings…"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              disabled={streaming}
            />
            <button
              type="submit"
              className="btn"
              disabled={streaming || !input.trim()}
            >
              {streaming ? 'Reading…' : 'Send'}
            </button>
          </form>
          <p className="composer-note">
            Enter to send · Relay reads before answering · saved actions
            require your confirmation
          </p>
        </div>
      </div>

      <aside className="agent-side" aria-label="Agent activity and status">
        <div>
          <div className="panel-head">
            <h2 className="panel-title">Grounded reads</h2>
            <span className="panel-meta">
              {toolEvents.length} {toolEvents.length === 1 ? 'read' : 'reads'}
            </span>
          </div>

          {toolEvents.length > 0 ? (
            <div className="ilog">
              {toolEvents.map((tool, index) => (
                <div className="ilog-item" key={`${tool.name}-${index}`}>
                  <div className="ilog-text">
                    {TOOL_LABELS[tool.name] ?? tool.name}
                  </div>
                  <div className="ilog-meta">
                    {tool.ok
                      ? `${tool.count ?? 0} ${
                          (tool.count ?? 0) === 1 ? 'record' : 'records'
                        }`
                      : tool.error ?? 'Read failed'}
                    {formatToolInput(tool.input)}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="agent-side-empty">
              Ask a question and Relay&apos;s CRM reads will appear here.
            </p>
          )}
        </div>

        <div>
          <div className="panel-head">
            <h2 className="panel-title">Session</h2>
            <span className="panel-meta">Read-only agent</span>
          </div>
          <div className="agent-session">
            <div>
              <span>Status</span>
              <strong>{status}</strong>
            </div>
            <div>
              <span>Messages</span>
              <strong>{messages.length}</strong>
            </div>
            <div>
              <span>Last interaction</span>
              <strong className="mono">
                {interactionId ? interactionId.slice(0, 8) : '—'}
              </strong>
            </div>
          </div>
          {error && (
            <p className="agent-side-error" role="alert">
              {error}
            </p>
          )}
          <button
            type="button"
            className="btn btn--sm btn--ghost agent-new-chat"
            disabled={streaming || messages.length === 0}
            onClick={newChat}
          >
            New chat
          </button>
          <p className="composer-note agent-side-note">
            Every prompt is written to the AI interaction log.
          </p>
        </div>
      </aside>
    </section>
  );
}

function AgentArtifactCard({
  artifact,
  content,
}: {
  artifact: AgentArtifact;
  content: string;
}) {
  if (artifact.kind === 'draft') {
    return <DraftArtifact artifact={artifact} content={content} />;
  }

  if (artifact.kind === 'next_action') {
    return <NextActionArtifact artifact={artifact} />;
  }

  if (artifact.kind === 'score_explanation') {
    return <ScoreArtifact artifact={artifact} />;
  }

  return (
    <div className="agent-artifact">
      <div className="agent-artifact-head">
        <span className="agent-artifact-kicker">Record summary</span>
        <Link className="agent-artifact-link" href={artifact.href}>
          Open {artifact.record_type} →
        </Link>
      </div>
      <p className="agent-artifact-note">
        Summary grounded in {artifact.record_name}&apos;s record, notes, and
        recent activity.
      </p>
    </div>
  );
}

function DraftArtifact({
  artifact,
  content,
}: {
  artifact: AgentArtifact;
  content: string;
}) {
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function copyDraft() {
    setError(null);

    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
    } catch {
      setError('Copy failed. Select the draft text and copy it manually.');
    }
  }

  async function saveNote() {
    if (!content.trim()) {
      return;
    }

    setSaving(true);
    setError(null);

    const response = await apiFetch('/notes', {
      method: 'POST',
      body: JSON.stringify({
        body: content,
        related_type: artifact.record_type,
        related_id: artifact.record_id,
      }),
    });

    if (!response.ok) {
      setError(await responseError(response));
      setSaving(false);
      return;
    }

    setSaved(true);
    setSaving(false);
  }

  return (
    <div className="agent-artifact">
      <div className="agent-artifact-head">
        <span className="agent-artifact-kicker">Draft · not sent</span>
        <Link className="agent-artifact-link" href={artifact.href}>
          Open {artifact.record_type} →
        </Link>
      </div>
      <p className="agent-artifact-note">
        Review the draft above. Relay never sends it automatically.
      </p>
      <div className="agent-artifact-actions">
        <button
          type="button"
          className="btn btn--sm btn--ghost"
          onClick={() => void copyDraft()}
        >
          {copied ? 'Copied' : 'Copy draft'}
        </button>
        <button
          type="button"
          className="btn btn--sm"
          disabled={saving || saved || !content.trim()}
          onClick={() => void saveNote()}
        >
          {saved ? 'Saved as note' : saving ? 'Saving…' : 'Save as note'}
        </button>
      </div>
      {saved && (
        <p className="agent-artifact-status" role="status">
          Attached to {artifact.record_name}.
        </p>
      )}
      {error && (
        <p className="agent-artifact-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function NextActionArtifact({ artifact }: { artifact: AgentArtifact }) {
  const [open, setOpen] = useState(false);
  const [scheduled, setScheduled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [type, setType] = useState('task');
  const [subject, setSubject] = useState(`Follow up on ${artifact.record_name}`);
  const [dueAt, setDueAt] = useState(defaultFollowUpTime());

  async function schedule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);

    const response = await apiFetch('/activities', {
      method: 'POST',
      body: JSON.stringify({
        type,
        subject,
        due_at: dueAt || null,
        related_type: artifact.record_type,
        related_id: artifact.record_id,
      }),
    });

    if (!response.ok) {
      setError(await responseError(response));
      setBusy(false);
      return;
    }

    setScheduled(true);
    setOpen(false);
    setBusy(false);
  }

  return (
    <div className="agent-artifact">
      <div className="agent-artifact-head">
        <span className="agent-artifact-kicker">Recommended action</span>
        <Link className="agent-artifact-link" href={artifact.href}>
          Open {artifact.record_type} →
        </Link>
      </div>
      <p className="agent-artifact-note">
        Nothing is scheduled until you confirm the activity.
      </p>

      {scheduled ? (
        <p className="agent-artifact-status" role="status">
          Follow-up scheduled for {artifact.record_name}.
        </p>
      ) : open ? (
        <form className="agent-artifact-form" onSubmit={schedule}>
          <div className="artifact-form-row">
            <div className="field">
              <label htmlFor={`schedule-type-${artifact.record_id}`}>Type</label>
              <select
                id={`schedule-type-${artifact.record_id}`}
                value={type}
                onChange={(event) => setType(event.target.value)}
              >
                <option value="task">Task</option>
                <option value="call">Call</option>
                <option value="email">Email</option>
                <option value="meeting">Meeting</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor={`schedule-due-${artifact.record_id}`}>Due</label>
              <input
                id={`schedule-due-${artifact.record_id}`}
                type="datetime-local"
                value={dueAt}
                onChange={(event) => setDueAt(event.target.value)}
              />
            </div>
          </div>
          <div className="field">
            <label htmlFor={`schedule-subject-${artifact.record_id}`}>
              Subject
            </label>
            <input
              id={`schedule-subject-${artifact.record_id}`}
              value={subject}
              onChange={(event) => setSubject(event.target.value)}
              required
            />
          </div>
          <div className="agent-artifact-actions">
            <button type="submit" className="btn btn--sm" disabled={busy}>
              {busy ? 'Scheduling…' : 'Create activity'}
            </button>
            <button
              type="button"
              className="btn btn--sm btn--ghost"
              disabled={busy}
              onClick={() => setOpen(false)}
            >
              Cancel
            </button>
          </div>
          {error && (
            <p className="agent-artifact-error" role="alert">
              {error}
            </p>
          )}
        </form>
      ) : (
        <div className="agent-artifact-actions">
          <button
            type="button"
            className="btn btn--sm"
            onClick={() => setOpen(true)}
          >
            Schedule follow-up
          </button>
        </div>
      )}
    </div>
  );
}

function ScoreArtifact({ artifact }: { artifact: AgentArtifact }) {
  const score = artifact.score;

  if (!score) {
    return null;
  }

  return (
    <div className="agent-artifact">
      <div className="agent-artifact-head">
        <span className="agent-artifact-kicker">Score explanation</span>
        <Link className="agent-artifact-link" href={artifact.href}>
          Open lead →
        </Link>
      </div>
      <div className="artifact-score-line">
        <strong>{score.value}</strong>
        <span className={`artifact-band artifact-band--${score.band}`}>
          {score.band}
        </span>
      </div>
      <ul className="artifact-factors">
        {score.reasons.map((reason) => (
          <li key={reason}>{reason}</li>
        ))}
      </ul>
    </div>
  );
}

async function consumeSse(
  response: Response,
  onEvent: (event: string, data: Record<string, unknown>) => void,
): Promise<void> {
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();

    if (done) {
      break;
    }

    buffer += decoder.decode(value, { stream: true });
    let separator = buffer.match(/\r?\n\r?\n/);

    while (separator?.index !== undefined) {
      const block = buffer.slice(0, separator.index);
      buffer = buffer.slice(separator.index + separator[0].length);
      parseBlock(block, onEvent);
      separator = buffer.match(/\r?\n\r?\n/);
    }
  }

  if (buffer.trim()) {
    parseBlock(buffer, onEvent);
  }
}

function parseBlock(
  block: string,
  onEvent: (event: string, data: Record<string, unknown>) => void,
): void {
  let event = 'message';
  const data: string[] = [];

  for (const line of block.split(/\r?\n/)) {
    if (line.startsWith('event:')) {
      event = line.slice(6).trim();
    } else if (line.startsWith('data:')) {
      data.push(line.slice(5).trim());
    }
  }

  if (data.length === 0) {
    return;
  }

  try {
    onEvent(event, JSON.parse(data.join('\n')) as Record<string, unknown>);
  } catch {
    onEvent('error', {
      message: 'The agent sent an unreadable response.',
    });
  }
}

function newId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function parseArtifacts(value: unknown): AgentArtifact[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.flatMap((entry) => {
    if (typeof entry !== 'object' || entry === null) {
      return [];
    }

    const artifact = entry as Record<string, unknown>;
    const kind = artifact.kind;
    const recordType = artifact.record_type;

    if (
      (kind !== 'summary' &&
        kind !== 'draft' &&
        kind !== 'next_action' &&
        kind !== 'score_explanation') ||
      (recordType !== 'lead' && recordType !== 'opportunity') ||
      typeof artifact.record_id !== 'string' ||
      typeof artifact.record_name !== 'string' ||
      typeof artifact.href !== 'string'
    ) {
      return [];
    }

    const parsed: AgentArtifact = {
      kind,
      record_type: recordType,
      record_id: artifact.record_id,
      record_name: artifact.record_name,
      href: artifact.href,
    };

    if (
      kind === 'score_explanation' &&
      typeof artifact.score === 'object' &&
      artifact.score !== null
    ) {
      const score = artifact.score as Record<string, unknown>;

      if (
        typeof score.value === 'number' &&
        typeof score.band === 'string' &&
        Array.isArray(score.reasons)
      ) {
        parsed.score = {
          value: score.value,
          band: score.band,
          reasons: score.reasons.filter(
            (reason): reason is string => typeof reason === 'string',
          ),
        };
      }
    }

    return [parsed];
  });
}

function defaultFollowUpTime(): string {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  date.setHours(9, 0, 0, 0);
  const pad = (value: number) => String(value).padStart(2, '0');

  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate(),
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatToolInput(input: Record<string, unknown> | undefined): string {
  if (!input) {
    return '';
  }

  if (typeof input.search === 'string' && input.search) {
    return ` · search “${input.search}”`;
  }

  if (typeof input.id === 'string') {
    return ' · one record';
  }

  return '';
}
