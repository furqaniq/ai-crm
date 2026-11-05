# AI CRM

Industry-neutral, agent-first CRM MVP. Next.js + NestJS + PostgreSQL 16, orchestrated with Docker Compose.

## Quick start

```bash
cp .env.example .env
docker compose up --build
```

- Frontend: <http://localhost:3000> (or `FRONTEND_PORT`)
- API health: <http://localhost:3001/health> (or `BACKEND_PORT`)

Migrations and deterministic seed data run automatically when the backend starts.

## Demo accounts

| Role      | Email             | Password  |
| --------- | ----------------- | --------- |
| Admin     | admin@demo.com    | Demo@1234 |
| Manager   | manager@demo.com  | Demo@1234 |
| Sales Rep | rep@demo.com      | Demo@1234 |

## Deployed demo

| Component | URL / host |
| --- | --- |
| Frontend | <https://relay-ai-crm-kappa.vercel.app> |
| Backend API | <https://relay-ai-crm-api.onrender.com> |
| API health | <https://relay-ai-crm-api.onrender.com/health> |
| Database | Neon project `relay-ai-crm` (`aws-ap-southeast-1`, PostgreSQL 16) |

Vercel serves the Next.js app from the `frontend/` directory and rewrites `/api/*` to the Render backend, so browser requests and refresh cookies stay on the frontend origin. Render runs `backend/Dockerfile` and applies migrations plus the deterministic seed at startup. Neon holds the production data.

The Render service uses the free plan, so it sleeps after inactivity; the first request after a sleep can take up to a minute. `PUBLIC_CAPTURE_ORIGINS` is set to the Vercel production aliases.

Deployment details: <https://relay-ai-crm-kappa.vercel.app/relay-ai-crm-deployment.html> (source: `relay-ai-crm-deployment.html`).

## Demo data

The deployed demo includes 15 leads across the lead journey, plus linked opportunities, activities, notes, and bookings. To add the same data to another database, run from `backend/` with a reachable `DATABASE_URL`:

```bash
DATABASE_URL=postgres://... npm run seed:demo
```

The seed is idempotent: it matches leads by email, opportunities by title, and related records by their parent, so rerunning it does not duplicate data. Use `npm run seed:demo -- --dry-run` to validate the inserts and roll them back.

## Services

| Service  | Tech                        | Port                    |
| -------- | --------------------------- | ----------------------- |
| frontend | Next.js 15, TypeScript, Tailwind | `FRONTEND_PORT` (3000) |
| backend  | NestJS 11, TypeScript       | `BACKEND_PORT` (3001)   |
| db       | PostgreSQL 16               | `POSTGRES_PORT` (5432)  |

## Health check

`GET /health` returns:

```json
{ "status": "ok", "db": "up", "llm": "configured" }
```

`llm` is `configured` when both `LLM_BASE_URL` and `LLM_MODEL` are set.

## AI enrichment

Lead enrichment uses an OpenAI-compatible chat endpoint (`LLM_BASE_URL`, `LLM_MODEL`, optional `LLM_API_KEY`). The default target is a local model such as Ollama: run `ollama serve` and pull a model, then set `LLM_MODEL`. The Docker backend reaches the host at `host.docker.internal`; a backend running directly on the host uses `http://localhost:11434/v1`. If no model is reachable, the enrichment request returns `502 llm_unavailable` and the UI shows the error without changing the lead.

## Choosing an AI model

Admins can use `/model` (or `/provider`) in the agent composer to switch the OpenAI-compatible model for their own chats. The picker is driven by `LLM_PROVIDERS`, a JSON array of allowlisted providers:

```env
LLM_PROVIDERS=[{"id":"local","label":"Local Ollama","base_url":"http://host.docker.internal:11434/v1","model":"llama3.1"}]
```

When no preference is saved, the backend uses `LLM_BASE_URL` + `LLM_MODEL`. The API accepts only an allowlisted `provider_id`; clients cannot supply a base URL or API key. `LLM_API_KEY` is applied to whichever allowlisted endpoint the admin selects.

## Development

```bash
cd backend
npm install
npm test
```

Integration tests need a reachable Postgres and `DATABASE_URL` in `backend/.env` (copy the values from `.env.example`).

## End-to-end tests

Playwright covers login/RBAC, lead-to-deal flow, bookings, agent chat and confirmed writes, slash commands, and dashboard updates.

```bash
npm install
npx playwright test
```

The suite starts its own deterministic fake LLM, backend on `3101`, and Next dev server on `3102`. It creates the local `ai_crm_e2e` database on first run and resets only that database before each spec, so the dev database is untouched. Chromium runs headless; install it with `npx playwright install chromium` if the cache is missing. No external model or font request is required.

## Client walkthrough

Open `relay-ai-crm-user-flows.html` directly in a browser. It is a single self-contained file with embedded screenshots, fonts, step-by-step journeys, and copy-ready AI test prompts. To refresh the screenshots after UI changes:

```bash
npm run capture:flows
```

Then re-embed the updated images in `relay-ai-crm-user-flows.html`. The capture run uses the same deterministic fake LLM and isolated `ai_crm_e2e` database as the Playwright suite.

## More

- Client walkthrough: `relay-ai-crm-user-flows.html`
- Deployment details: `relay-ai-crm-deployment.html`
- Requirements and PRD: `Requirement.md`, `issues/prd.md`
- Implementation issues: `issues/`
- Build progress: `spine.md`
- UI reference: `ui-samples/`
