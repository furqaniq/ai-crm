# CLAUDE.md

Guidance for working in this repository.

## Project

Industry-neutral, agent-first **AI CRM MVP**: Dashboard, Leads, Pipelines, Bookings, AI Agent. Single-tenant, free/open-source, demo-ready. V2/Future scope is out.

## Status

- Planning done: `Requirement.md` → `issues/prd.md` → 25 vertical-slice issues (`issues/001`–`025`).
- **No app code, tooling, or tests yet.** Issue `001` scaffolds the stack; add real build/lint/test commands here once they exist.
- `ui-samples/` is the UI reference, not production code.

## Workflow

`spine.md` is the single source of truth (status table, blockers, TDD log, completion log).

- One issue at a time, tracer-bullet vertical slice: failing behavior test → minimal code to green → repeat, then refactor. Never refactor while red.
- Test public behavior, not internals. Blocked issues stay `todo` until blockers are `done`.
- Read the issue's `## Design decisions` before coding. **Do not modify `issues/prd.md`.**
- After each issue: mark `done`, log the TDD cycle + completion, then commit and push.

## Stack & modules

- **Frontend:** Next.js (TypeScript, Tailwind), consumes REST.
- **Backend:** NestJS (TypeScript), REST + SSE streaming for the Agent.
- **DB:** PostgreSQL 16; versioned migrations; idempotent deterministic seed.
- **Run:** `docker compose`, `.env.example`, one-command README; Node 20 LTS base images.

Modules: Auth & Users; RBAC (`authorize(actor, action, resource)`); Leads; Pipelines/Stages; Opportunities; Activities; Bookings + pure Availability engine; pure Lead Scoring; AI Agent; AI Insights; Dashboard; Settings.

## Contracts

- **LLM client:** provider-agnostic, OpenAI-compatible via env vars; defaults to a free/local model.
- **CRM tools:** name, input schema, read/write flag, execute(actor). Agent testable with a mocked LLM.
- **Agent writes:** emit a proposal, execute only after explicit confirmation, then log.
- **Data:** `users`, `leads`, `pipelines`, `stages`, `opportunities`, `activities`, `bookings`, `notes`, `ai_interactions`, `ai_insights`, `settings`; UUID keys; DB-constrained enums; UTC timestamps.
- **REST:** offset pagination `{ items, total, limit, offset }` (limit 25, max 100); errors `{ error: { code, message, fields? } }`.
- **Roles:** Admin (users/settings), Manager (team-wide), Sales Rep (own records unless shared).
- **Demo accounts:** `admin@demo.com`, `manager@demo.com`, `rep@demo.com` / `Demo@1234`.

## Testing

TDD per issue; integration tests against a disposable real Postgres. Unit-test Lead Scoring, Availability, and Agent orchestration (mocked LLM). Playwright E2E on critical journeys with seeded demo accounts (issue `024`).

## Constraints

- Free/open-source tools and tiers only; stay industry-neutral.
- **Ask before installing system-level apps.**
- **Never delete** files, containers, volumes, or data.
- No secrets in code or logs; `.env` stays out of git.

## Docs

`Requirement.md` · `issues/prd.md` · `issues/*.md` · `spine.md` · `ui-samples/`
