## Parent PRD

`issues/prd.md` (extension — slash commands are a requested addition beyond the PRD)

## What to build

A Claude Code-style slash-command prompt bar in the agent composer. Typing `/` opens an inline fuzzy-filtered menu with one-line descriptions; Up/Down move the highlight and Enter executes the command immediately; Escape closes the menu. UI commands act at once (`/help` lists every command, `/clear` resets the chat). Read commands (`/find`, `/summarize`, `/draft`, `/score`, `/next`) call the agent immediately with typed arguments and stream the answer. Write commands (`/move`, `/new-lead`) also run immediately but route through the proposal flow, so they still require confirmation before any mutation. An unrecognized command shows an inline hint pointing at `/help` and blocks sending; a leading `//` sends a literal slash message. The command list comes from a backend registry endpoint carrying name, description, template, and allowed roles, which also feeds the existing suggestion chips so both stay in sync. Every slash-initiated send is logged as an AI interaction tagged `slash:<name>`.

See PRD sections *AI Agent orchestration* and *CRM tool contract*; the slash surface itself extends stories 49, 50, and 57.

## Design decisions

- Fuzzy match is case-insensitive substring, prefix-first; no match shows "Unknown command — try /help".
- Argument grammar: positional args with quoted strings; `/move "Kestrel Labs" to Negotiation` parses target and destination per command.
- `/clear` clears client-held history only (no server state).
- Registry: `GET /ai/commands` → `[{ name, description, template, args, roles, kind }]` where `kind` ∈ `ui | read | write`; the frontend caches it for the session and falls back to a built-in list on error.
- Role gating: `/model` admin-only; `/cron` manager+; the rest available to all roles.
- Logging: only `read`/`write` commands are logged as `slash:<name>`; pure `ui` commands (`/help`, `/clear`) are not.
- Mobile: a `/` button beside the input opens the menu.

## Acceptance criteria

- [ ] Typing `/` opens the inline menu; typing filters it; Up/Down and Enter select; Escape closes.
- [ ] The menu lists commands with descriptions and respects role availability from the registry.
- [ ] `/help` lists all available commands; `/clear` resets the conversation.
- [ ] Read commands execute immediately with typed arguments and stream the answer.
- [ ] `/move` and `/new-lead` execute immediately but emit a proposal requiring confirmation before mutating.
- [ ] An unknown command shows an inline hint and blocks send; `//` sends a literal slash message.
- [ ] The suggestion chips render from the same backend registry.
- [ ] Each slash-initiated interaction is logged with `action` prefixed `slash:<name>`.
- [ ] Keyboard, screen-reader, and mobile (`/` button) access all work.
- [ ] Tests cover menu filtering, execution, unknown-command blocking, escape, role gating, and logging.

## Blocked by

- Blocked by `issues/017-ai-agent-core.md`
- Blocked by `issues/018-agent-capabilities.md`
- Blocked by `issues/019-agent-writes-confirmation.md`

## User stories addressed

- User story 49
- User story 50
- User story 57
- (extension covering the summarization, drafting, scoring, and next-action capabilities of stories 51-54)
