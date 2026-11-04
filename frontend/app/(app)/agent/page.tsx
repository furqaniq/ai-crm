'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import {
  AiCommand,
  commandExamples,
  cronHint,
  filterCommands,
  hasEnoughArguments,
  helpText,
  parseInputCommand,
  fallbackCommands,
} from '@/lib/slash';
import { ActivityRecurrence, recurrenceLabel } from '@/lib/recurrence';
import { formatDateTime, responseError } from '@/lib/ui';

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
  local?: boolean;
  artifacts?: AgentArtifact[];
}

interface ToolEvent {
  name: string;
  ok: boolean;
  input?: Record<string, unknown>;
  count?: number | null;
  error?: string;
}

interface LlmProvider {
  id: string;
  label: string;
  model: string;
}

interface AgentProposal {
  id: string;
  op: 'create' | 'update' | 'move_stage';
  entity: 'lead' | 'opportunity' | 'activity' | 'booking';
  record_id: string | null;
  record_name: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown>;
  created_at: string;
  expires_at: string;
  expected_updated_at?: string | null;
  status?: string;
}

let commandCache: { role: string; commands: AiCommand[] } | null = null;

const TOOL_LABELS: Record<string, string> = {
  list_leads: 'Lead list',
  get_lead: 'Lead detail',
  list_opportunities: 'Deal list',
  get_opportunity: 'Deal detail',
  summarize_record: 'Record summary',
  draft_followup: 'Draft context',
  next_best_action: 'Deal context',
  explain_lead_score: 'Score factors',
  create_lead: 'Create lead proposal',
  update_lead: 'Update lead proposal',
  update_opportunity: 'Update deal proposal',
  move_opportunity_stage: 'Stage move proposal',
  create_activity: 'Activity proposal',
  create_booking: 'Booking proposal',
};

export default function AgentPage() {
  const { user } = useAuth();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [commands, setCommands] = useState<AiCommand[]>(
    fallbackCommands(user?.role),
  );
  const [slashDismissed, setSlashDismissed] = useState(false);
  const [slashIndex, setSlashIndex] = useState(0);
  const [slashHint, setSlashHint] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [status, setStatus] = useState('Ready');
  const [toolEvents, setToolEvents] = useState<ToolEvent[]>([]);
  const [interactionId, setInteractionId] = useState<string | null>(null);
  const [proposal, setProposal] = useState<AgentProposal | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastPrompt, setLastPrompt] = useState<string | null>(null);
  const [providers, setProviders] = useState<LlmProvider[]>([]);
  const [selectedProvider, setSelectedProvider] = useState<string | null>(null);
  const [modelPickerOpen, setModelPickerOpen] = useState(false);
  const [modelBusy, setModelBusy] = useState<string | null>(null);
  const [modelLoading, setModelLoading] = useState(false);
  const [modelError, setModelError] = useState<string | null>(null);
  const [modelCommand, setModelCommand] = useState('/model');
  const threadRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const role = user?.role ?? 'rep';
    const fallback = fallbackCommands(role);

    if (commandCache?.role === role) {
      setCommands(commandCache.commands);
      return;
    }

    let cancelled = false;
    setCommands(fallback);

    apiFetch('/ai/commands')
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(await responseError(response));
        }
        return response.json();
      })
      .then((data) => {
        const parsed = parseCommands(data);

        if (!cancelled && parsed.length > 0) {
          commandCache = { role, commands: parsed };
          setCommands(parsed);
        }
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [user?.role]);

  useEffect(() => {
    if (user?.role !== 'admin') {
      return;
    }

    let cancelled = false;

    apiFetch('/ai/model')
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(await responseError(response));
        }
        return response.json();
      })
      .then((data) => {
        if (!cancelled) {
          setProviders(parseProviders(data.providers));
          setSelectedProvider(
            typeof data.selected === 'string' ? data.selected : null,
          );
        }
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [user?.role]);

  useEffect(() => {
    const thread = threadRef.current;

    if (thread) {
      thread.scrollTop = thread.scrollHeight;
    }
  }, [messages, streaming]);

  const slashQuery =
    input.startsWith('/') && !input.startsWith('//') && !slashDismissed
      ? input.slice(1)
      : null;
  const menuOpen = slashQuery !== null && !slashQuery.includes(' ');
  const filteredCommands = menuOpen
    ? filterCommands(commands, slashQuery ?? '')
    : [];
  const activeIndex = filteredCommands.length
    ? Math.min(slashIndex, filteredCommands.length - 1)
    : 0;
  const examples = commandExamples(commands);

  useEffect(() => {
    setSlashIndex(0);
  }, [slashQuery]);

  async function sendPrompt(value: string, options?: { display?: string }) {
    const prompt = value.trim();

    if (!prompt || streaming) {
      return;
    }

    const display = options?.display ?? prompt;
    setLastPrompt(prompt);

    const history = messages
      .filter(
        (message) => !message.local && !message.error && message.content.trim(),
      )
      .map((message) => ({
        role: message.role,
        content: message.content,
      }));
    const assistantId = newId();

    setMessages((current) => [
      ...current,
      { id: newId(), role: 'user', content: display },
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
    let proposed = false;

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

        if (event === 'proposal') {
          const next = parseProposal(data);
          if (next) {
            proposed = true;
            setProposal(next);
            setStatus('Waiting on your confirmation');
          }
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
          const doneProposal = parseProposal(data.proposal);
          if (doneProposal) {
            proposed = true;
            setProposal(doneProposal);
            setStatus('Waiting on your confirmation');
          } else {
            setStatus('Ready');
          }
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

      if (completed && !proposed) {
        setStatus('Ready');
      }

      inputRef.current?.focus();
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (streaming) {
      return;
    }

    const parsed = parseInputCommand(input, commands);

    if (parsed?.kind === 'literal') {
      setSlashHint(null);
      void sendPrompt(input, { display: parsed.message });
      return;
    }

    if (parsed?.kind === 'unknown') {
      setSlashHint('Unknown command — try /help');
      return;
    }

    if (parsed?.kind === 'command') {
      if (!hasEnoughArguments(parsed.command, parsed.args)) {
        setSlashHint(`Usage: ${parsed.usage}`);
        return;
      }

      if (parsed.command.name === 'cron') {
        const hint = cronHint(input);

        if (hint) {
          setSlashHint(hint);
          return;
        }
      }

      executeCommand(parsed.command, input.trim());
      return;
    }

    void sendPrompt(input);
  }

  function executeCommand(command: AiCommand, raw: string) {
    setSlashHint(null);

    if (command.name === 'help') {
      addLocalExchange(raw, helpText(commands));
      return;
    }

    if (command.name === 'clear') {
      newChat();
      return;
    }

    if (command.name === 'model') {
      void openModelPicker(raw);
      return;
    }

    void sendPrompt(raw);
  }

  function selectCommand(command: AiCommand) {
    if (command.kind === 'ui' || command.args.length === 0) {
      executeCommand(command, `/${command.name}`);
      setInput('');
      return;
    }

    setInput(`/${command.name} `);
    setSlashDismissed(true);
    setSlashHint(null);
    requestAnimationFrame(() => inputRef.current?.focus());
  }

  async function openModelPicker(raw: string) {
    setModelCommand(raw);
    setModelPickerOpen(true);
    setModelError(null);
    setModelLoading(true);
    setInput('');
    setSlashHint(null);

    try {
      const response = await apiFetch('/ai/model');

      if (!response.ok) {
        throw new Error(await responseError(response));
      }

      const data = await response.json();
      setProviders(parseProviders(data.providers));
      setSelectedProvider(
        typeof data.selected === 'string' ? data.selected : null,
      );
    } catch (caught) {
      setModelError(
        caught instanceof Error ? caught.message : 'Unable to load models',
      );
    } finally {
      setModelLoading(false);
    }
  }

  async function selectProvider(provider: LlmProvider) {
    setModelBusy(provider.id);
    setModelError(null);

    const response = await apiFetch('/ai/model', {
      method: 'PUT',
      body: JSON.stringify({ provider_id: provider.id }),
    });

    if (!response.ok) {
      setModelError(await responseError(response));
      setModelBusy(null);
      return;
    }

    const data = await response.json();
    setProviders(parseProviders(data.providers));
    setSelectedProvider(provider.id);
    setModelPickerOpen(false);
    setModelBusy(null);
    addLocalExchange(
      modelCommand,
      `Model set to ${provider.label} (${provider.model}).`,
    );
  }

  function addLocalExchange(userText: string, assistantText: string) {
    setMessages((current) => [
      ...current,
      { id: newId(), role: 'user', content: userText, local: true },
      { id: newId(), role: 'assistant', content: assistantText, local: true },
    ]);
    setInput('');
    setSlashHint(null);
    inputRef.current?.focus();
  }

  function openSlash() {
    if (streaming) {
      return;
    }

    if (!input.startsWith('/')) {
      setInput('/');
    }

    setSlashDismissed(false);
    setSlashHint(null);
    requestAnimationFrame(() => inputRef.current?.focus());
  }

  function handleComposerKeyDown(
    event: React.KeyboardEvent<HTMLInputElement>,
  ) {
    if (!menuOpen) {
      return;
    }

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();

      if (filteredCommands.length === 0) {
        return;
      }

      const direction = event.key === 'ArrowDown' ? 1 : -1;
      setSlashIndex(
        (current) =>
          (current + direction + filteredCommands.length) %
          filteredCommands.length,
      );
      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      setSlashDismissed(true);
      return;
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      const command = filteredCommands[activeIndex];

      if (!command) {
        setSlashHint('Unknown command — try /help');
        return;
      }

      selectCommand(command);
    }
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
    setProposal(null);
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
              recommend a next step, or explain a lead score. I can prepare
              changes too, but nothing changes until you confirm the proposal.
              Every prompt is logged.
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
          {examples.length > 0 && (
            <div className="chips" aria-label="Suggested commands">
              {examples.map((example) => (
                <button
                  key={example}
                  type="button"
                  className="chip"
                  disabled={streaming}
                  onClick={() => void sendPrompt(example)}
                >
                  {example}
                </button>
              ))}
            </div>
          )}

          {menuOpen && (
            <div className="slash-menu-wrap">
              <div className="slash-menu-head">
                <span>Commands</span>
                <span>↑↓ choose · Enter select · Esc close</span>
              </div>
              <ul
                id="slash-command-menu"
                className="slash-menu"
                role="listbox"
                aria-label="Slash commands"
              >
                {filteredCommands.length === 0 ? (
                  <li className="slash-menu-empty" role="status">
                    Unknown command — try /help
                  </li>
                ) : (
                  filteredCommands.map((command, index) => (
                    <li
                      key={command.name}
                      id={`slash-command-${command.name}`}
                      className={`slash-menu-item${
                        index === activeIndex ? ' slash-menu-item--active' : ''
                      }`}
                      role="option"
                      aria-selected={index === activeIndex}
                      onMouseDown={(event) => {
                        event.preventDefault();
                        selectCommand(command);
                      }}
                    >
                      <span className="slash-menu-name">/{command.name}</span>
                      <span className="slash-menu-description">
                        {command.description}
                      </span>
                      <span className={`slash-kind slash-kind--${command.kind}`}>
                        {command.kind}
                      </span>
                    </li>
                  ))
                )}
              </ul>
            </div>
          )}

          <form className="composer" onSubmit={submit} aria-label="Message Relay">
            <button
              type="button"
              className="composer-slash"
              aria-label="Open slash commands"
              aria-haspopup="listbox"
              aria-expanded={menuOpen}
              aria-controls="slash-command-menu"
              title="Slash commands"
              disabled={streaming}
              onClick={openSlash}
            >
              /
            </button>
            <label className="sr-only" htmlFor="agent-prompt">
              Ask Relay
            </label>
            <input
              id="agent-prompt"
              ref={inputRef}
              name="prompt"
              type="text"
              autoComplete="off"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={menuOpen}
              aria-controls="slash-command-menu"
              aria-describedby="agent-composer-note"
              aria-activedescendant={
                menuOpen && filteredCommands[activeIndex]
                  ? `slash-command-${filteredCommands[activeIndex].name}`
                  : undefined
              }
              placeholder="Ask Relay, or type / for commands…"
              value={input}
              onChange={(event) => {
                setInput(event.target.value);
                setSlashDismissed(false);
                setSlashHint(null);
              }}
              onKeyDown={handleComposerKeyDown}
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
          {modelPickerOpen && (
            <div
              className="model-picker"
              role="dialog"
              aria-label="Choose an AI model"
            >
              <div className="model-picker-head">
                <span>AI model</span>
                <button
                  type="button"
                  className="btn btn--sm btn--ghost"
                  onClick={() => setModelPickerOpen(false)}
                >
                  Close
                </button>
              </div>
              {modelError && (
                <div className="model-picker-error" role="alert">
                  <p>{modelError}</p>
                  <button
                    type="button"
                    className="btn btn--sm btn--ghost"
                    onClick={() => void openModelPicker(modelCommand)}
                  >
                    Retry
                  </button>
                </div>
              )}
              {modelLoading ? (
                <p className="model-picker-empty" role="status">
                  Loading models…
                </p>
              ) : providers.length === 0 ? (
                <p className="model-picker-empty">
                  No providers are configured in LLM_PROVIDERS.
                </p>
              ) : (
                providers.map((provider) => (
                  <button
                    key={provider.id}
                    type="button"
                    aria-pressed={selectedProvider === provider.id}
                    className={`model-option${
                      selectedProvider === provider.id
                        ? ' model-option--active'
                        : ''
                    }`}
                    disabled={modelBusy !== null}
                    onClick={() => void selectProvider(provider)}
                  >
                    <span>{provider.label}</span>
                    <span className="mono">{provider.model}</span>
                  </button>
                ))
              )}
            </div>
          )}
          {slashHint && (
            <p className="slash-hint" role="status">
              {slashHint}
            </p>
          )}
          <p className="composer-note" id="agent-composer-note">
            Type / for commands · reads stream · writes wait for your
            confirmation
          </p>
        </div>
      </div>

      <aside className="agent-side" aria-label="Agent activity and status">
        {proposal && (
          <div>
            <div className="panel-head">
              <h2 className="panel-title">Waiting on you</h2>
              <span className="panel-meta">1 proposal</span>
            </div>
            <ProposalPanel
              key={proposal.id}
              proposal={proposal}
              onResolved={(state) => {
                setStatus(
                  state === 'applied'
                    ? 'Change applied'
                    : state === 'dismissed'
                      ? 'Proposal dismissed'
                      : 'Proposal expired',
                );
              }}
            />
          </div>
        )}

        <div>
          <div className="panel-head">
            <h2 className="panel-title">Agent activity</h2>
            <span className="panel-meta">
              {toolEvents.length} {toolEvents.length === 1 ? 'step' : 'steps'}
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
              Ask a question or request a change; Relay&apos;s reads and
              proposals will appear here.
            </p>
          )}
        </div>

        <div>
          <div className="panel-head">
            <h2 className="panel-title">Session</h2>
            <span className="panel-meta">Confirmation required</span>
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
            {user?.role === 'admin' && (
              <div>
                <span>Model</span>
                <strong>
                  {selectedProvider
                    ? providers.find(
                        (provider) => provider.id === selectedProvider,
                      )?.label ?? selectedProvider
                    : 'Env default'}
                </strong>
              </div>
            )}
          </div>
          {error && (
            <div className="agent-side-error" role="alert">
              <p>{error}</p>
              {lastPrompt && (
                <button
                  type="button"
                  className="btn btn--sm btn--ghost"
                  disabled={streaming}
                  onClick={() => void sendPrompt(lastPrompt)}
                >
                  Try again
                </button>
              )}
            </div>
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

function ProposalPanel({
  proposal,
  onResolved,
}: {
  proposal: AgentProposal;
  onResolved: (state: 'applied' | 'dismissed' | 'expired') => void;
}) {
  const [state, setState] = useState<
    'pending' | 'applying' | 'dismissing' | 'applied' | 'dismissed' | 'expired'
  >(
    new Date(proposal.expires_at).getTime() <= Date.now()
      ? 'expired'
      : 'pending',
  );
  const [result, setResult] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function resolve(action: 'confirm' | 'dismiss') {
    setState(action === 'confirm' ? 'applying' : 'dismissing');
    setError(null);

    const response = await apiFetch(
      `/agent/proposals/${proposal.id}/${action}`,
      { method: 'POST' },
    );
    const body = await response.json().catch(() => null);

    if (!response.ok) {
      const code =
        body &&
        typeof body === 'object' &&
        'error' in body &&
        typeof body.error === 'object' &&
        body.error !== null &&
        'code' in body.error
          ? String(body.error.code)
          : 'agent_error';
      const message =
        body &&
        typeof body === 'object' &&
        'error' in body &&
        typeof body.error === 'object' &&
        body.error !== null &&
        'message' in body.error
          ? String(body.error.message)
          : 'The proposal could not be resolved.';

      setError(message);

      if (code === 'proposal_expired') {
        setState('expired');
        onResolved('expired');
      } else if (code === 'proposal_dismissed') {
        setState('dismissed');
        onResolved('dismissed');
      } else {
        setState('pending');
      }

      return;
    }

    if (action === 'dismiss') {
      setState('dismissed');
      onResolved('dismissed');
      return;
    }

    setResult(
      body && typeof body === 'object' && 'result' in body
        ? (body.result as Record<string, unknown>)
        : null,
    );
    setState('applied');
    onResolved('applied');
  }

  const title = proposalTitle(proposal);
  const recordHref = proposalResultHref(proposal, result);

  return (
    <div className="proposal-card">
      <p className="proposal-title">{title}</p>
      <p className="proposal-note">
        {proposal.record_name ? `${proposal.record_name} · ` : ''}
        Expires {formatDateTime(proposal.expires_at)}
      </p>

      <dl className="proposal-diff">
        {Object.entries(proposal.after).map(([key, value]) => (
          <div className="proposal-line" key={key}>
            <dt>{proposalFieldLabel(key)}</dt>
            <dd>
              {proposal.before && key in proposal.before && (
                <>
                  <span className="proposal-before">
                    {proposalValue(key, proposal.before[key])}
                  </span>
                  <span className="proposal-arrow"> → </span>
                </>
              )}
              <span className="proposal-after">
                {proposalValue(key, value)}
              </span>
            </dd>
          </div>
        ))}
      </dl>

      {state === 'applied' && (
        <p className="proposal-status" role="status">
          Applied and logged.{' '}
          {recordHref && (
            <Link className="agent-artifact-link" href={recordHref}>
              Open record →
            </Link>
          )}
        </p>
      )}
      {state === 'dismissed' && (
        <p className="proposal-status" role="status">
          Dismissed. Nothing was changed.
        </p>
      )}
      {state === 'expired' && (
        <p className="proposal-status proposal-status--error" role="status">
          Expired. Nothing was changed.
        </p>
      )}
      {error && (
        <p className="agent-artifact-error" role="alert">
          {error}
        </p>
      )}

      {(state === 'pending' || state === 'applying' || state === 'dismissing') && (
        <div className="proposal-actions">
          <button
            type="button"
            className="btn btn--sm"
            disabled={state !== 'pending'}
            onClick={() => void resolve('confirm')}
          >
            {state === 'applying' ? 'Applying…' : 'Apply'}
          </button>
          <button
            type="button"
            className="btn btn--sm btn--ghost"
            disabled={state !== 'pending'}
            onClick={() => void resolve('dismiss')}
          >
            {state === 'dismissing' ? 'Dismissing…' : 'Dismiss'}
          </button>
        </div>
      )}
    </div>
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

function parseProviders(value: unknown): LlmProvider[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.flatMap((entry) => {
    if (typeof entry !== 'object' || entry === null) {
      return [];
    }

    const provider = entry as Record<string, unknown>;

    if (
      typeof provider.id !== 'string' ||
      typeof provider.label !== 'string' ||
      typeof provider.model !== 'string'
    ) {
      return [];
    }

    return [
      {
        id: provider.id,
        label: provider.label,
        model: provider.model,
      },
    ];
  });
}

function parseCommands(value: unknown): AiCommand[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.flatMap((entry) => {
    if (typeof entry !== 'object' || entry === null) {
      return [];
    }

    const command = entry as Record<string, unknown>;

    if (
      typeof command.name !== 'string' ||
      typeof command.description !== 'string' ||
      typeof command.template !== 'string' ||
      (command.kind !== 'ui' &&
        command.kind !== 'read' &&
        command.kind !== 'write') ||
      !Array.isArray(command.args) ||
      !command.args.every((arg) => typeof arg === 'string') ||
      !Array.isArray(command.roles) ||
      !command.roles.every((role) => typeof role === 'string')
    ) {
      return [];
    }

    return [
      {
        name: command.name,
        description: command.description,
        template: command.template,
        args: command.args as string[],
        roles: command.roles as string[],
        kind: command.kind,
        example:
          typeof command.example === 'string' ? command.example : undefined,
        aliases: Array.isArray(command.aliases)
          ? command.aliases.filter(
              (alias): alias is string => typeof alias === 'string',
            )
          : undefined,
      },
    ];
  });
}

function parseProposal(value: unknown): AgentProposal | null {
  if (typeof value !== 'object' || value === null) {
    return null;
  }

  const proposal = value as Record<string, unknown>;

  if (
    typeof proposal.id !== 'string' ||
    (proposal.op !== 'create' &&
      proposal.op !== 'update' &&
      proposal.op !== 'move_stage') ||
    (proposal.entity !== 'lead' &&
      proposal.entity !== 'opportunity' &&
      proposal.entity !== 'activity' &&
      proposal.entity !== 'booking') ||
    typeof proposal.after !== 'object' ||
    proposal.after === null ||
    typeof proposal.created_at !== 'string' ||
    typeof proposal.expires_at !== 'string'
  ) {
    return null;
  }

  return {
    id: proposal.id,
    op: proposal.op,
    entity: proposal.entity,
    record_id:
      typeof proposal.record_id === 'string' ? proposal.record_id : null,
    record_name:
      typeof proposal.record_name === 'string' ? proposal.record_name : null,
    before:
      typeof proposal.before === 'object' && proposal.before !== null
        ? (proposal.before as Record<string, unknown>)
        : null,
    after: proposal.after as Record<string, unknown>,
    created_at: proposal.created_at,
    expires_at: proposal.expires_at,
    expected_updated_at:
      typeof proposal.expected_updated_at === 'string'
        ? proposal.expected_updated_at
        : null,
    status: typeof proposal.status === 'string' ? proposal.status : undefined,
  };
}

function proposalTitle(proposal: AgentProposal): string {
  if (proposal.op === 'move_stage') {
    return 'Move deal stage';
  }

  if (proposal.op === 'create') {
    return proposal.entity === 'booking'
      ? 'Book a meeting'
      : `Create ${proposal.entity}`;
  }

  return `Update ${proposal.entity}`;
}

const PROPOSAL_LABELS: Record<string, string> = {
  first_name: 'First name',
  last_name: 'Last name',
  company: 'Company',
  company_domain: 'Domain',
  company_size: 'Company size',
  email: 'Email',
  phone: 'Phone',
  source: 'Source',
  status: 'Status',
  tags: 'Tags',
  notes: 'Notes',
  title: 'Title',
  value: 'Value',
  expected_close_date: 'Close date',
  probability: 'Probability',
  stage: 'Stage',
  type: 'Type',
  subject: 'Subject',
  due_at: 'Due',
  recurrence: 'Repeats',
  related: 'Related record',
  meeting_type: 'Meeting type',
  start_at: 'Start',
  lead: 'Lead',
  opportunity: 'Opportunity',
};

function proposalFieldLabel(key: string): string {
  return (
    PROPOSAL_LABELS[key] ??
    key
      .split('_')
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ')
  );
}

function proposalValue(key: string, value: unknown): string {
  if (value === null || value === undefined || value === '') {
    return '—';
  }

  if (key === 'probability') {
    return `${String(value)}%`;
  }

  if (Array.isArray(value)) {
    return value.join(', ') || '—';
  }

  if (
    key === 'recurrence' &&
    typeof value === 'object' &&
    value !== null &&
    'cadence' in value &&
    (value.cadence === 'daily' || value.cadence === 'weekly') &&
    'time' in value &&
    'timezone' in value
  ) {
    return recurrenceLabel(value as unknown as ActivityRecurrence);
  }

  if (typeof value === 'object') {
    return JSON.stringify(value);
  }

  if (
    (key.endsWith('_at') || key === 'expected_close_date') &&
    typeof value === 'string' &&
    !Number.isNaN(Date.parse(value))
  ) {
    return formatDateTime(value);
  }

  return String(value);
}

function proposalResultHref(
  proposal: AgentProposal,
  result: Record<string, unknown> | null,
): string | null {
  if (!result) {
    return proposal.record_id
      ? proposal.entity === 'lead'
        ? `/leads/${proposal.record_id}`
        : proposal.entity === 'opportunity'
          ? `/pipelines/opportunities/${proposal.record_id}`
          : null
      : null;
  }

  const lead = result.lead as { id?: unknown } | undefined;

  if (lead && typeof lead.id === 'string') {
    return `/leads/${lead.id}`;
  }

  const opportunity = result.opportunity as { id?: unknown } | undefined;

  if (opportunity && typeof opportunity.id === 'string') {
    return `/pipelines/opportunities/${opportunity.id}`;
  }

  const activity = result.activity as
    | { related_type?: unknown; related_id?: unknown }
    | undefined;

  if (
    activity &&
    (activity.related_type === 'lead' ||
      activity.related_type === 'opportunity') &&
    typeof activity.related_id === 'string'
  ) {
    return activity.related_type === 'lead'
      ? `/leads/${activity.related_id}`
      : `/pipelines/opportunities/${activity.related_id}`;
  }

  const booking = result.booking as { id?: unknown } | undefined;

  if (booking && typeof booking.id === 'string') {
    return '/bookings';
  }

  return null;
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
