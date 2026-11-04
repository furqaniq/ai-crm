# Project: AI CRM (Polished MVP)

I'm building an **AI CRM** with five core modules: **Dashboard, Leads, Pipelines, Bookings, and an AI Agent**. The product must be **industry-neutral** (not built for any single vertical) and polished enough that prospective clients can experience it as a real, production-feeling product.

The long-term goal is a differentiated AI-native CRM. The near-term goal is a **polished, demo-ready MVP** that runs entirely on free/open-source tooling and can be spun up with one command.

**Primary competitor:** Odoo CRM (open source, "AI-native CRM" positioning).
**Secondary references:** monday CRM, Attio, HubSpot, Salesforce.

**Research basis** (used to shape the feature list below):
- Odoo CRM overview and feature pages (odoo.com/app/crm, odoo.com/app/crm-features)
- "10 AI CRM use cases and examples to close deals faster" (monday.com blog)
- "The future of CRM: what's changing and why it matters" (Reuters Plus / Attio)
- General market knowledge of Monday CRM, Attio, HubSpot, and Salesforce

---

## Phase 1: Research & Planning (deliver before writing code)

### 1. Competitive analysis — Odoo CRM (primary)

**What Odoo CRM is:** An open-source CRM inside a very large integrated business-app suite (Sales, Inventory, Accounting, Marketing, Helpdesk, etc.). Marketed as "AI-native" with "hundreds of features", and "free forever with unlimited users" for a single app.

**Core capabilities observed:**
- **Leads:** inbound lead creation from email, VoIP, social, website, events, support tickets; predictive lead scoring; GeoIP; deduplication/merge; assignment rules; UTM/URL tracking; lead mining and lead enrichment (often via paid services); live chat/chatbot; lead nurturing.
- **Opportunities:** kanban pipeline with drag-and-drop; customizable stages per sales team; activities and call logging; scheduling; 360° customer view; lost-reason analysis.
- **Customers:** shared address book, multi-address companies, full interaction history.
- **Communication:** email templates and gateways, VoIP (Asterisk), custom alerts, multi-team membership.
- **Reporting:** dashboards, opportunity/lead analysis, cohort analysis, CRM KPI dashboard.
- **AI:** AI lead scoring, AI content/field generation, automation — materially gated behind **Enterprise** in many cases.
- **Integrations:** tight coupling to Sales (quotations), Inventory, Email Marketing, Events, Subscriptions, Invoicing.

**Pricing / licensing model:**
- Community edition: open source (LGPL), self-hostable, core CRM.
- "Free forever" tier: effectively **one app** on Odoo Online with unlimited users.
- Enterprise: per-user, per-app subscription (billed annually); advanced features (Studio, much of the AI, deeper automation) are paid.
- Odoo.sh: paid hosting.

**Strengths:**
- Extremely broad, integrated suite; strong value if you adopt many business apps.
- Open source + self-hostable; large ecosystem and community.
- Deep feature surface for lead management, assignment, and reporting.
- Customizable via Odoo Studio (paid) and modules.

**Weaknesses / common complaints (our opportunity):**
- **Complex and cluttered UI** with a steep learning curve; overwhelming for small teams.
- **Feature paywalls:** the most compelling AI/automation and customization features are Enterprise-only, so "free" is misleading.
- **Customization requires Odoo-specific developers**; upgrade paths between major versions are painful.
- **Module sprawl** — simple CRM tasks require navigating many apps.
- **Performance and UX** degrade at scale and on self-hosted setups.
- AI feels **bolted on** rather than central to the workflow.

### 2. Adjacent competitor signals

- **monday CRM:** highly visual, customizable boards and automations, AI email composer and "AI blocks". Strong UX, but per-seat pricing and AI usage caps; CRM depth is moderate.
- **Attio (Reuters piece):** the clearest articulation of "true AI CRM" — automatic data capture/enrichment, built-in call recording with searchable transcripts, natural-language querying and updating with confirmation, automatic deduplication. This defines the bar for "AI-native".
- **HubSpot / Salesforce:** powerful but heavy, expensive, and complex; AI features gated to higher tiers.

### 3. Differentiation strategy (3–5 concrete gaps to exploit)

1. **Agent-first, not AI-bolted-on.** A first-class **AI Agent module** that captures and enriches data, scores and prioritizes, drafts follow-ups, summarizes records, recommends next actions, and executes multi-step changes **with human confirmation**. The agent is the product's spine, not a side panel.
2. **Radical simplicity + polish.** An opinionated, fast, clean UI that a non-technical team can use on day one — the opposite of Odoo's complexity. Industry-neutral defaults, no setup maze.
3. **Truly free and open.** All MVP AI and core features available with free/open-source tooling — no paywalled "AI" tier.
4. **One coherent flow.** Leads → Pipelines → Bookings → Dashboard → AI Agent designed as one connected experience; **scheduling is built in**, not an add-on.
5. **Natural-language CRM.** "Ask your CRM" to query data and to create/update records in plain language (with confirmation), matching the Attio-defined standard.
6. **Self-hostable, one-command setup.** Dockerized, portable, and transparent — attractive to teams wary of SaaS lock-in.

### 4. Prioritized feature list (MVP / V2 / Future)

#### Module A — Dashboard
- **MVP:** KPI cards (total leads, new leads this period, conversion rate, pipeline value, bookings this period); pipeline funnel by stage; recent activity feed; AI insights panel (top priorities / at-risk items); date-range filter.
- **V2:** configurable widgets; trend and cohort charts; team/rep performance; CSV/PDF export.
- **Future:** revenue forecasting; anomaly detection; custom report builder.

#### Module B — Leads
- **MVP:** create/read/update/delete leads (name, company, email, phone, source, status, owner, tags, notes); searchable/filterable/sortable list; lead detail with activity timeline; manual capture + simple public web form + REST API capture; duplicate detection warning; **AI lead score** with explanation; **AI enrichment suggestions**; assign owner; convert lead → opportunity.
- **V2:** CSV import; email/calendar auto-capture; UTM tracking; assignment rules; bulk actions; saved views; deduplication merge.
- **Future:** lead mining; third-party enrichment; GeoIP; inbound email parsing; live chat capture.

#### Module C — Pipelines
- **MVP:** kanban board with configurable stages; drag-and-drop between stages; opportunities (title, value, currency, probability, expected close date, owner); multiple pipelines with stage-level totals; lost reason; notes/activities per opportunity; convert from lead; win/loss status.
- **V2:** stage-entry automation rules; multiple pipelines/team routing; win/loss analytics; custom fields; forecasting view; deal rot/staleness flags.
- **Future:** AI deal risk scoring; AI next-best-action; predictive revenue forecasting.

#### Module D — Bookings
- **MVP:** booking calendar (day/week); create/edit/cancel bookings; meeting types and durations; available-slot selection with conflict detection; link booking to lead/contact/opportunity; status lifecycle (scheduled / completed / cancelled / no-show); notes; shareable public booking link; email reminder (mock or free SMTP).
- **V2:** Google Calendar sync (free OAuth); team availability and round-robin; timezone handling; rescheduling flow; email confirmations; buffer times.
- **Future:** AI scheduling assistant; video-call integration; recurring bookings; payments/deposits.

#### Module E — AI Agent
- **MVP:** conversational chat assistant grounded in CRM data; **natural-language queries** (e.g., "which leads have no activity in 14 days?"); draft follow-up emails and messages; summarize a lead/opportunity/account; recommend next actions; **create/update records with explicit human confirmation**; explain lead scores; log every AI interaction.
- **V2:** multi-step tool-calling tasks; saved prompts; call/note summarization; sentiment and risk detection; RAG over CRM records; configurable tone/templates.
- **Future:** autonomous playbooks; voice agent; call recording + transcription; predictive forecasting agent; multi-agent orchestration.

#### Module F — Platform / Access (supporting all modules)
- **MVP:** email + password auth with JWT; role-based access (Admin, Manager, Sales Rep); user management; org/profile settings; responsive polished UI; seeded demo data.
- **V2:** audit log; in-app notifications; SSO; granular permissions; email integration.
- **Future:** multi-tenant organizations; mobile app; public API keys and webhooks.

### 5. System architecture

**Services (each in its own Docker container):**
- **frontend** — Next.js (TypeScript, Tailwind CSS), talks to backend over REST.
- **backend** — NestJS (TypeScript), REST API, JWT auth, module-per-domain, AI orchestration layer, streaming responses for the AI Agent.
- **database** — PostgreSQL 16, with migrations and seed data.
- *(Optional, V2)* **redis** — background jobs/queues and AI response caching.

**AI layer:** provider-agnostic client using an OpenAI-compatible interface. Default to a **free/open model** (e.g., local Ollama with a Llama/Qwen-class model) and allow overriding via `.env` (e.g., a free-tier API key). No paid dependency is required to run the MVP.

**ERD (core entities):**
- `users` (id, name, email, password_hash, role, created_at)
- `leads` (id, first_name, last_name, company, email, phone, source, status, score, owner_id, tags, notes, created_at, updated_at)
- `pipelines` (id, name, is_default, created_at)
- `stages` (id, pipeline_id, name, position, probability)
- `opportunities` (id, lead_id, pipeline_id, stage_id, title, value, currency, probability, expected_close_date, owner_id, status, lost_reason, created_at, updated_at)
- `activities` (id, type, subject, notes, due_at, completed, related_type, related_id, user_id, created_at)
- `bookings` (id, title, lead_id, opportunity_id, user_id, meeting_type, start_at, end_at, status, notes, created_at)
- `notes` (id, body, author_id, related_type, related_id, created_at)
- `ai_interactions` (id, user_id, prompt, response, action, related_type, related_id, created_at)
- `ai_insights` (id, type, message, severity, related_type, related_id, created_at)
- `settings` (id, key, value) — org-level configuration

**Key flows:**
1. **Lead-to-revenue:** capture (form/API/manual) → AI score + enrichment suggestion → assign owner → activities/follow-ups → convert to opportunity → move through pipeline stages → win/lose.
2. **Booking:** create from lead/opportunity or public link → select available slot (conflict check) → confirm → reminder → complete/cancel.
3. **AI Agent:** user prompt → agent interprets intent → tool calls (read/create/update) → propose changes → user confirms → execute → log `ai_interactions` and surface `ai_insights`.
4. **Dashboard:** aggregates leads, pipeline value, conversion, and bookings in real time from the operational modules.

### 6. Roadmap (2-week sprints)

- **Sprint 0 — Foundations:** repo structure, `docker-compose`, `.env.example`, Postgres + migrations, NestJS skeleton, Next.js shell, JWT auth.
- **Sprint 1 — Access & shell:** users/roles, login, layout/navigation, settings, seed script.
- **Sprint 2 — Leads:** CRUD, list/detail, search/filter, web form + API capture, activities/timeline.
- **Sprint 3 — Pipelines:** pipelines/stages, kanban drag-and-drop, opportunities, convert-from-lead, lost reasons.
- **Sprint 4 — Bookings:** calendar, slots + conflicts, public booking link, statuses, reminders (mock/free SMTP).
- **Sprint 5 — AI Agent (core):** chat UI, natural-language query, summarize, draft follow-ups, create/update with confirmation, interaction logging.
- **Sprint 6 — AI intelligence:** lead scoring with explanation, enrichment suggestions, insights panel, dashboard KPIs.
- **Sprint 7 — Polish & hardening:** responsive design, empty/loading/error states, seed data, validation, README one-command setup.
- **Sprint 8 — QA & handoff:** Playwright E2E suite, bug fixes, `relay-ai-crm-user-flows.html`, demo accounts, final review.

*(~16 weeks total; compressible by working modules in parallel.)*

---

## Phase 2: Build

**Stack (free and open-source only):**
- **Frontend:** Next.js (TypeScript, Tailwind CSS) — own Docker container
- **Backend:** NestJS (TypeScript, REST + streaming for AI) — own Docker container
- **Database:** PostgreSQL 16 — own Docker container
- **AI:** provider-agnostic OpenAI-compatible client; default to a free/open model (local Ollama), overridable via `.env`
- **Auth:** JWT with role-based access (Admin / Manager / Sales Rep)
- *(Optional, V2)* **Redis** — queues and caching

**Infrastructure:**
- Separate Docker containers for **frontend, backend, and PostgreSQL**, orchestrated with `docker-compose`
- `.env.example`, database migrations, and seed data
- README with one-command setup (`docker compose up`)
- Industry-neutral seed data (generic companies, contacts, deals — no vertical-specific fields)

**MVP features (must ship):**
- Auth + roles (Admin, Manager, Sales Rep) and user management
- **Dashboard:** KPI cards, pipeline funnel, recent activity, AI insights panel
- **Leads:** CRUD, search/filter, detail + timeline, form/API capture, duplicate warning, AI score + explanation, AI enrichment suggestions, convert to opportunity
- **Pipelines:** multiple pipelines, configurable stages, kanban drag-and-drop, opportunity values/probabilities/close dates, lost reasons
- **Bookings:** calendar, slot selection with conflict detection, public booking link, statuses, reminders
- **AI Agent:** chat, natural-language querying, summarization, follow-up drafting, next-action recommendations, create/update with confirmation, interaction logging
- Responsive, polished UI; seeded demo data; one-command setup

---

## Phase 3: QA

- **Playwright** end-to-end tests covering the critical journeys:
  - Login and role-based access
  - Create lead → AI score → convert to opportunity → move through pipeline
  - Create booking → conflict detection → confirm → mark complete
  - Ask the AI Agent a data question and perform a confirmed record update
  - Dashboard reflects lead/pipeline/booking changes
- **Seeded demo accounts** (credentials documented in the README):
  - Admin: `admin@demo.com` / `Demo@1234`
  - Manager: `manager@demo.com` / `Demo@1234`
  - Sales Rep: `rep@demo.com` / `Demo@1234`
- **`relay-ai-crm-user-flows.html`** — a self-contained HTML file documenting the end-to-end user flows (lead-to-revenue, booking, AI Agent, dashboard) for client walkthroughs.

---

## Rules

- Use only free/open-source tools and free tiers.
- You may install packages, skills, and tools as needed. **Ask before installing system-level apps.**
- **Never delete** files, containers, volumes, or data.
- Work phase by phase and **pause for my review after Phase 1**.
- Keep the product **industry-neutral** — no vertical-specific fields, terminology, or assumptions.
