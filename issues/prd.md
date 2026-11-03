# PRD — AI CRM (Polished MVP)

Source: `Requirement.md` (Phase 1 planning deliverable)
Status: Draft for review

---

## Problem Statement

Small and mid-sized sales teams need a CRM that is genuinely easy to use and genuinely AI-native, but the tools available today force a bad trade-off. Odoo CRM is powerful and open source, yet it is complex, cluttered, and paywalls its most valuable AI and customization features behind an Enterprise tier. monday CRM is friendly but shallow and per-seat expensive; HubSpot and Salesforce are heavy and gate AI to premium plans; Attio sets the bar for true "ask your CRM" workflows but is a closed SaaS product.

The result: a team evaluating CRMs cannot find one that is simultaneously **(a) simple and polished**, **(b) agent-first rather than AI-bolted-on**, **(c) free and self-hostable**, and **(d) complete across leads, pipelines, scheduling, and reporting**. From the user's perspective, this means either paying a lot for features they were promised for free, enduring a steep learning curve and module sprawl, or working with a tool where the AI is an afterthought and records must still be maintained by hand.

The immediate goal is to give prospective clients a **polished, demo-ready AI CRM MVP** they can run themselves and experience end-to-end, without paid dependencies.

## Solution

Build an **industry-neutral AI CRM MVP** with five connected modules — **Dashboard, Leads, Pipelines, Bookings, and AI Agent** — on a free/open-source stack: Next.js frontend, NestJS backend, and PostgreSQL, each in its own Docker container orchestrated with `docker compose`.

The product is **agent-first**: the AI Agent is a first-class module that answers natural-language questions over CRM data, summarizes records, drafts follow-ups, recommends next actions, explains lead scores, and creates or updates records **only after explicit human confirmation**. Lead scoring and enrichment suggestions are built in, not paywalled.

The experience is **one coherent flow**: a lead is captured, scored, assigned, and converted into an opportunity; opportunities move across a kanban pipeline; meetings are booked with conflict-safe availability and a public booking link; and the dashboard reflects the whole picture in real time.

Everything runs locally with one command, uses an **openai-compatible LLM client defaulting to a free/local model**, ships with seeded demo data and demo accounts, and includes Playwright end-to-end coverage plus a self-contained `user-flows.html` for client walkthroughs.

## User Stories

1. As a prospective client, I want to launch the entire product with one command, so that I can evaluate it without a setup maze.
2. As a prospective client, I want to log in with documented demo accounts, so that I can explore each role immediately.
3. As an admin, I want to sign in with my email and password, so that I can access the CRM securely.
4. As an admin, I want to create, deactivate, and manage user accounts, so that my team has appropriate access.
5. As an admin, I want to assign roles (Admin, Manager, Sales Rep), so that each person sees only what they should.
6. As a manager, I want role-based access enforced across modules, so that sales reps cannot perform administrative actions.
7. As a user, I want to update my profile and organization settings, so that the CRM reflects my team's context.
8. As a user, I want a clean, responsive interface that works on desktop and mobile, so that I can work from anywhere.
9. As a user, I want clear loading, empty, and error states, so that the product feels reliable and polished.
10. As a user, I want a navigation shell that connects Dashboard, Leads, Pipelines, Bookings, and AI Agent, so that I can move between modules without friction.
11. As a user, I want a dashboard of KPI cards (total leads, new leads, conversion rate, pipeline value, bookings), so that I can judge team health at a glance.
12. As a user, I want a pipeline funnel visualization by stage, so that I can see where deals cluster and stall.
13. As a user, I want a recent activity feed on the dashboard, so that I can catch up on what changed.
14. As a user, I want an AI insights panel highlighting top priorities and at-risk items, so that I know what to act on first.
15. As a user, I want a date-range filter on the dashboard, so that I can view performance for a chosen period.
16. As a user, I want the dashboard to update when leads, opportunities, or bookings change, so that it always reflects reality.
17. As a sales rep, I want to create a lead with name, company, email, phone, source, owner, tags, and notes, so that I can track a new prospect.
18. As a sales rep, I want to view a searchable, filterable, sortable lead list, so that I can find prospects quickly.
19. As a sales rep, I want a lead detail page with an activity timeline, so that I can see the full history in one place.
20. As a sales rep, I want to edit and archive/delete leads, so that my data stays accurate and tidy.
21. As a sales rep, I want to capture leads from a simple public web form, so that inbound interest becomes a record automatically.
22. As a sales rep, I want to capture leads via a REST API, so that other tools can create leads programmatically.
23. As a sales rep, I want a duplicate-detection warning when a lead matches an existing email or phone, so that I avoid fragmented records.
24. As a sales rep, I want an AI lead score with a clear explanation of the contributing factors, so that I can prioritize the best prospects.
25. As a sales rep, I want AI enrichment suggestions for missing or incomplete lead details, so that records get more complete with less manual work.
26. As a sales rep, I want to assign a lead owner, so that responsibility is clear.
27. As a sales rep, I want to convert a qualified lead into an opportunity, so that it enters the pipeline with its history intact.
28. As a user, I want to create and configure multiple pipelines, so that different sales motions can be modeled separately.
29. As a user, I want to add, rename, reorder, and set probabilities for pipeline stages, so that the pipeline matches our process.
30. As a user, I want a kanban board of opportunities by stage, so that I can see and manage deals visually.
31. As a user, I want to drag and drop opportunities between stages, so that updating deal status is fast.
32. As a user, I want each opportunity to track title, value, currency, probability, expected close date, and owner, so that I can assess the deal.
33. As a user, I want stage-level totals on the kanban board, so that I can see value distribution across the funnel.
34. As a user, I want to record a lost reason when an opportunity is lost, so that we can learn from losses.
35. As a user, I want to add notes and activities to an opportunity, so that context stays attached to the deal.
36. As a user, I want to mark an opportunity won or lost, so that the pipeline reflects the outcome.
37. As a user, I want to schedule activities (calls, emails, meetings, tasks) with due dates, so that follow-ups are not missed.
38. As a user, I want to mark activities complete, so that my queue stays current.
39. As a user, I want a booking calendar in day and week views, so that I can manage my schedule.
40. As a user, I want to create, edit, reschedule, and cancel bookings, so that meetings stay accurate.
41. As a user, I want to choose meeting types and durations, so that bookings match the purpose.
42. As a user, I want available time slots computed from working hours and existing bookings, so that I only offer realistic times.
43. As a user, I want conflict detection on bookings, so that double-booking is prevented.
44. As a user, I want to link a booking to a lead, contact, or opportunity, so that meetings are connected to revenue context.
45. As a user, I want booking statuses (scheduled, completed, cancelled, no-show), so that I can track outcomes.
46. As a user, I want a shareable public booking link, so that prospects can self-schedule a meeting.
47. As a prospect, I want to open a public booking link and pick an available slot, so that I can book time without back-and-forth.
48. As a user, I want a reminder for upcoming bookings, so that meetings are not missed.
49. As a user, I want an AI chat interface grounded in my CRM data, so that I can interact with the CRM in plain language.
50. As a user, I want to ask natural-language questions (for example, which leads have had no activity in 14 days?), so that I get answers without building filters.
51. As a user, I want the AI Agent to summarize a lead, opportunity, or account, so that I can get up to speed quickly.
52. As a user, I want the AI Agent to draft follow-up emails and messages, so that outreach is faster.
53. As a user, I want the AI Agent to recommend next best actions for a deal, so that I always know what to do next.
54. As a user, I want the AI Agent to explain a lead score, so that I trust and understand prioritization.
55. As a user, I want the AI Agent to create or update records in natural language, so that data entry is faster.
56. As a user, I want the AI Agent to show a proposed change and require my confirmation before applying it, so that I stay in control of my data.
57. As an admin or manager, I want every AI interaction logged, so that AI-driven changes are auditable.
58. As an admin or manager, I want AI insights surfaced as prioritized items, so that the team focuses on what matters.
59. As a user, I want the AI Agent to stream responses, so that the experience feels responsive.
60. As a developer, I want the AI provider to be configurable via environment variables, so that the product runs free by default but can be pointed at another model.
61. As a developer, I want database migrations and seed data, so that environments are reproducible.
62. As a developer, I want the app containerized and orchestrated with docker compose, so that setup is consistent across machines.
63. As a QA engineer, I want Playwright end-to-end tests for the critical journeys, so that regressions are caught.
64. As a prospective client, I want a `user-flows.html` document of the end-to-end journeys, so that I can follow along during a walkthrough.

## Implementation Decisions

### Scope and operating model
- The PRD covers the **MVP only** (the "MVP" items in `Requirement.md`). V2 and Future items are out of scope.
- The MVP is **single-tenant** (one organization per deployment). Multi-tenancy is out of scope.
- The product is **industry-neutral**: no vertical-specific fields, terminology, or default pipelines. Seed data uses generic companies and contacts.
- Everything runs with **free/open-source tooling**; no paid dependency is required to run the MVP.

### Services and containers
- **Frontend container:** Next.js (TypeScript, Tailwind CSS), a single web app that consumes the backend REST API.
- **Backend container:** NestJS (TypeScript), REST API with domain modules, JWT auth, and an AI orchestration layer that streams Agent responses.
- **Database container:** PostgreSQL 16, with migrations and idempotent seed data.
- Orchestration via `docker compose`, with `.env.example` and a one-command README setup.

### Backend domain modules (deep modules)
The following modules are built or modified. Interfaces are intentionally narrow so they can be tested in isolation.

- **Auth & Users** — login/refresh/me; password hashing; JWT issuing and validation.
- **RBAC / Policy** — a single decision point that answers whether a role may perform an action on a resource. Deep interface: `authorize(actor, action, resource) -> allow/deny`. Used by all modules rather than duplicating role checks.
- **Leads** — CRUD, search/filter/sort, duplicate detection, capture sources (manual, public form, API), assignment, and lead→opportunity conversion.
- **Pipelines & Stages** — pipelines, ordered stages with probabilities, reordering.
- **Opportunities** — CRUD, stage movement, win/loss with lost reason, stage-level aggregates.
- **Activities** — calls/emails/meetings/tasks attached to leads or opportunities, with due dates and completion.
- **Bookings** — booking CRUD and status lifecycle; a standalone **Availability engine** (deep module) that computes open slots from working hours, meeting duration, and existing bookings, and detects conflicts.
- **Lead Scoring** — a pure scoring module: given lead attributes and history, returns a score, a band, and human-readable reasons. No I/O, fully deterministic and testable.
- **AI Agent** — an orchestration module that turns a user message plus conversation history into a sequence of agent events (assistant text, tool proposals requiring confirmation, applied changes). It depends on a provider-agnostic LLM client and a set of **CRM tools** (read and write) behind a uniform tool interface.
- **AI Insights** — derives prioritized insight records (for example, stale deals, unassigned leads) for the dashboard and agent.
- **Dashboard** — aggregation module that composes KPIs, funnel, recent activity, and insights from the operational modules.
- **Settings** — org-level key/value configuration.

### Key interfaces
- **Lead Scoring:** input is lead attributes plus recent activity summary; output is a numeric score, a priority band, and an ordered list of reasons.
- **Availability:** input is owner, date range, meeting duration, working hours, and existing bookings; output is a list of slots and a conflict check result.
- **AI Agent orchestration:** input is actor, message, and conversation history; output is a stream of events. Read tools may execute automatically; **write tools must emit a proposal event and execute only after a confirmation event**, then log the interaction.
- **CRM tool contract:** each tool exposes a name, an input schema, a read-or-write classification, and an execute function that receives actor context. This keeps the agent decoupled from controllers and makes orchestration testable with a mocked LLM.
- **LLM client:** a provider-agnostic, OpenAI-compatible interface configured by environment variables (base URL, model, key). Default configuration targets a local free model; it can be overridden without code changes.

### Data model (schema)
Core tables: `users`, `leads`, `pipelines`, `stages`, `opportunities`, `activities`, `bookings`, `notes`, `ai_interactions`, `ai_insights`, `settings`.
- All primary keys are UUIDs; all tables carry created/updated timestamps where mutability applies.
- Leads and opportunities reference an `owner_id` (user). Opportunities reference `pipeline_id` and `stage_id`, and optionally the originating `lead_id`.
- Activities and notes use a polymorphic `related_type`/`related_id` pair (lead or opportunity).
- Bookings optionally reference a lead and/or opportunity, plus the owning user, meeting type, start/end, and status.
- `ai_interactions` records actor, prompt, response, the action taken, and the related record; `ai_insights` records type, message, severity, and related record.
- Enumerations (role, lead status, opportunity status, booking status, activity type, insight severity) are constrained at the database level.

### API contracts (REST)
- **Auth:** login, refresh, current user.
- **Users:** list/create/update/deactivate (admin-only for mutations).
- **Leads:** list with search/filter/sort/pagination; create; get; update; archive/delete; convert to opportunity; request AI score; request enrichment suggestions.
- **Public leads:** an unauthenticated endpoint for the web form, with basic abuse protection.
- **Pipelines:** list/create/update/delete; stages create/update/reorder.
- **Opportunities:** list with filters; create; get; update; change stage; mark won/lost.
- **Activities:** list by related record; create; update; complete.
- **Bookings:** list by owner/date range; create; update; cancel; mark complete/no-show; availability lookup.
- **Public bookings:** unauthenticated endpoints to read public booking configuration, list slots, and create a booking for an available slot.
- **AI:** a streaming chat endpoint; a confirmation endpoint for proposed write actions; a history/interactions endpoint.
- **Dashboard:** a summary endpoint returning KPIs, funnel, recent activity, and insights for a date range.
- **Settings:** get/update org settings.
- All list endpoints support pagination; all mutations are validated at the boundary and reject invalid states.

### Specific interactions
- Lead conversion is **atomic**: it creates the opportunity, links the original lead, and preserves activities/notes; the lead is marked converted.
- Stage changes update opportunity probability from the stage default only when the user has not overridden it.
- Booking creation re-validates availability server-side even if the client displayed a slot, to prevent races.
- The AI Agent never writes without confirmation; confirmation is scoped to the specific proposal and expires if the underlying record changes.
- The dashboard is read-only and recomputes from source modules; no denormalized counters are required for the MVP.
- Role rules: Admins manage users and settings; Managers see team-wide data; Sales Reps see and act on their own records unless explicitly shared.

## Testing Decisions

### What makes a good test
Tests should assert **external, observable behavior** — inputs, outputs, API responses, UI outcomes, and state changes — not internal implementation details, private methods, or module structure. A good test stays valid if the internals are refactored, fails for a real user-facing regression, and is deterministic (fixed seed data, no reliance on wall-clock or network except through injected fakes).

### Modules to test
- **Lead Scoring (unit):** deterministic score, band, and reasons for representative lead profiles and edge cases.
- **Availability engine (unit):** slot generation from working hours and duration; conflict detection at boundaries (adjacent, overlapping, fully contained); empty and fully-booked days.
- **AI Agent orchestration (unit/integration with a mocked LLM):** read questions produce answers without writes; write intents produce a proposal and no mutation; confirmation applies exactly the proposed change; rejected/expired proposals do not mutate; every applied interaction is logged.
- **RBAC/Policy (unit + integration):** each role/action/resource combination yields the intended allow/deny, enforced at the API boundary.
- **Backend API integration (per module):** Leads, Pipelines/Opportunities, Activities, Bookings, Dashboard, and Auth against a real test database, covering happy paths and key validation failures.
- **End-to-end (Playwright):** login and role-based access; create lead → AI score → convert → move through pipeline; create booking → conflict detection → confirm → complete; ask the AI Agent a data question and apply a confirmed update; dashboard reflects changes.

### Prior art
This is a greenfield repository with no existing tests, so there is no in-repo prior art. Tests should follow standard NestJS testing conventions (unit tests beside modules with injected fakes, integration tests against a disposable test database) and Playwright conventions for browser E2E, with seeded demo accounts.

### Test data
Seed data must be deterministic and industry-neutral, and must include the documented demo accounts: Admin (`admin@demo.com` / `Demo@1234`), Manager (`manager@demo.com` / `Demo@1234`), and Sales Rep (`rep@demo.com` / `Demo@1234`).

## Out of Scope

- V2 and Future features from `Requirement.md`, including: CSV import, email/calendar auto-capture, UTM tracking, assignment rules, saved views, deduplication merge, stage-entry automation, win/loss analytics, custom fields, forecasting views, Google Calendar sync, team round-robin, timezone handling, email confirmations, AI call/note summarization, sentiment/risk detection, RAG, autonomous playbooks, voice agent, call recording/transcription, and predictive forecasting.
- Multi-tenant organizations, SSO, granular permissions, audit log beyond AI interactions, and mobile apps.
- Real payment processing, deposits, video-call integrations, and third-party enrichment/lead mining services.
- Production hosting, CI/CD, and paid infrastructure. The MVP targets local `docker compose`.
- Any change to existing files under `Sample/` or the planning docs.

## Further Notes

- **Assumptions made while drafting** (please confirm or correct): the PRD targets the MVP only; the deployment is single-tenant; the default AI provider is a free/local OpenAI-compatible model; and roles are limited to Admin, Manager, and Sales Rep.
- **Review gate:** per `Requirement.md` and `CLAUDE.md`, work pauses for review after the planning phase. This PRD is that review artifact for Phase 1; implementation should not begin until it is approved.
- **Rules carried forward:** use only free/open-source tools and free tiers; ask before installing system-level apps; never delete files, containers, volumes, or data; keep the product industry-neutral.
- **Sequencing:** the sprint roadmap in `Requirement.md` (Foundations → Access → Leads → Pipelines → Bookings → AI Agent → AI intelligence → Polish → QA) is the recommended build order and is consistent with the module breakdown above.
