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

## Development

```bash
cd backend
npm install
npm test
```

Integration tests need a reachable Postgres and `DATABASE_URL` in `backend/.env` (copy the values from `.env.example`).

## More

- Requirements and PRD: `Requirement.md`, `issues/prd.md`
- Implementation issues: `issues/`
- Build progress: `spine.md`
- UI reference: `ui-samples/`
