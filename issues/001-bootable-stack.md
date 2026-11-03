## Parent PRD

`issues/prd.md`

## What to build

A bootable, containerized skeleton of the AI CRM. `docker compose up` starts the Next.js frontend, the NestJS backend, and PostgreSQL 16; migrations run automatically and deterministic seed data loads, including the documented demo accounts. End-to-end: clone the repo, run one command, and reach a running app backed by a migrated and seeded database with a green health check.

See PRD sections *Services and containers*, *Data model (schema)*, and *Test data*.

## Design decisions

- Migration ownership: this slice ships the migration runner and the `users` table (needed to seed demo accounts). Every later module adds its own migration for its tables.
- All timestamps are stored as UTC ISO 8601; the presentation timezone is an org setting (see `003`).
- Version pins: PostgreSQL 16 and Node 20 LTS base images.
- Health endpoint: `GET /health` returns `{ "status": "ok", "db": "up" | "down", "llm": "configured" | "unconfigured" }`. `llm: configured` means the required `LLM_*` env vars are present, not that a network probe succeeded.
- `.env.example` enumerates: `POSTGRES_*`, `JWT_SECRET`, `JWT_EXPIRES`, `LLM_BASE_URL`, `LLM_MODEL`, `LLM_API_KEY`, `LLM_PROVIDERS` (allowlist used by `022`), `ORG_CURRENCY`, `ORG_TIMEZONE`, `WORKING_HOURS`.
- Seed data is deterministic and industry-neutral; this slice seeds the three demo accounts plus the seed framework, and later slices add their own fixtures cumulatively.

## Acceptance criteria

- [ ] `docker compose up` brings up frontend, backend, and database containers.
- [ ] Database migrations run automatically on startup; seed data is idempotent and deterministic.
- [ ] Seed includes Admin (`admin@demo.com`), Manager (`manager@demo.com`), and Sales Rep (`rep@demo.com`), all with password `Demo@1234`.
- [ ] A health endpoint reports database connectivity and LLM configuration status.
- [ ] `.env.example` documents database, JWT, and LLM provider settings.
- [ ] README documents the one-command setup.

## Blocked by

None - can start immediately.

## User stories addressed

- User story 1
- User story 61
- User story 62
