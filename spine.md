# Spine — AI CRM build tracker

Single source of truth for build progress. Each issue in `issues/` is implemented as a **tracer-bullet vertical slice**: one behavior test → minimal implementation → repeat, then a short refactor pass. An issue is only marked **done** when its acceptance criteria pass and its tests are green.

Repository: [furqaniq/ai-crm](https://github.com/furqaniq/ai-crm) (private). The repository was created through the Composio CLI; commits and pushes use git with the authenticated `gh` credential so there is one clean history.

## Status legend

| Status | Meaning |
|--------|---------|
| `todo` | Not started |
| `wip` | In progress (TDD cycles underway) |
| `done` | Acceptance criteria met, tests green, committed and pushed |

## Progress

| # | Issue | Type | Blocked by | Status | Commit |
|---|-------|------|-----------|--------|--------|
| 001 | Bootable stack | AFK | — | `done` | `feat(001)` |
| 002 | Auth + shell | AFK | 001 | `done` | `feat(002)` |
| 003 | RBAC + users + settings | AFK | 002 | `done` | `feat(003)` |
| 004 | Leads CRUD | AFK | 003 | `done` | `feat(004)` |
| 005 | Lead capture + duplicates | AFK | 004 | `done` | `feat(005)` |
| 006 | Lead scoring | AFK | 004 | `done` | `feat(006)` |
| 007 | Lead enrichment | AFK | 006 | `done` | `feat(007)` |
| 008 | Pipelines + stages | AFK | 002 | `done` | `feat(008)` |
| 009 | Opportunities kanban | AFK | 008 | `done` | `feat(009)` |
| 010 | Lead → opportunity conversion | AFK | 004, 009 | `done` | `feat(010)` |
| 011 | Activities | AFK | 004, 009 | `done` | `feat(011)` |
| 012 | Bookings calendar + reminders | AFK | 002 | `done` | `feat(012)` |
| 013 | Availability engine | AFK | 012 | `done` | `feat(013)` |
| 014 | Public booking link | AFK | 012, 013 | `done` | `feat(014)` |
| 015 | Dashboard | AFK | 009, 011, 012 | `done` | `feat(015)` |
| 016 | AI insights | AFK | 009, 011 | `done` | `feat(016)` |
| 017 | AI Agent core | AFK | 004, 009 | `done` | `feat(017)` |
| 018 | Agent capabilities | AFK | 017 | `done` | `feat(018)` |
| 019 | Agent writes + confirmation | AFK | 017, 009 | `done` | `feat(019)` |
| 020 | Composer slash commands | AFK | 017, 018, 019 | `done` | `feat(020)` |
| 021 | `/cron` recurring activity | AFK | 011, 020 | `done` | `feat(021)` |
| 022 | `/model` admin preference | AFK | 003, 017, 020 | `done` | `feat(022)` |
| 023 | Polish states + responsive | AFK | 009, 012, 017 | `done` | `feat(023)` |
| 024 | Playwright E2E | AFK | 010, 014, 019, 020 | `done` | `test(024)` |
| 025 | `relay-ai-crm-user-flows.html` | AFK | 023 | `done` | `docs(025)` |

## TDD cycle log

One line per red→green cycle: `issue · behavior · result`.

| Date | Issue | Behavior | Result |
|------|-------|----------|--------|
| 2026-11-04 | 001 | `GET /health` reports `db: up` against live Postgres | green |
| 2026-11-04 | 001 | `/health` reports LLM `configured` / `unconfigured` from env | green |
| 2026-11-04 | 001 | Migrations create `users` and run twice as a no-op | green |
| 2026-11-04 | 001 | Seed creates three demo accounts idempotently with `Demo@1234` | green |
| 2026-11-04 | 001 | Compose smoke: backend `200`, frontend `200`, seed rows in DB | green |
| 2026-11-04 | 002 | Seeded account login issues JWT and refresh cookie | green |
| 2026-11-04 | 002 | Bad credentials return generic `401 invalid_credentials` | green |
| 2026-11-04 | 002 | `/auth/me` returns user; no token returns `401 unauthenticated` | green |
| 2026-11-04 | 002 | Refresh rotates the token and issues a new access token | green |
| 2026-11-04 | 002 | Logout clears the refresh cookie | green |
| 2026-11-04 | 002 | Login rate limit blocks the 6th attempt in a minute | green |
| 2026-11-04 | 002 | UI smoke: redirect, login, reload persistence, active nav, logout | green |
| 2026-11-04 | 003 | Policy matrix yields the intended allow/deny per role/action/resource | green |
| 2026-11-04 | 003 | Admin creates, promotes, and deactivates users; password hashes never returned | green |
| 2026-11-04 | 003 | Non-admins are refused user and settings mutations at the API boundary | green |
| 2026-11-04 | 003 | Self-deactivation and last-admin removal are refused | green |
| 2026-11-04 | 003 | Settings defaults persist; every role reads, only admins write | green |
| 2026-11-04 | 003 | Profile name/password updates persist and require the current password | green |
| 2026-11-04 | 003 | UI smoke: admin manages people/settings; rep sees read-only org and no People | green |
| 2026-11-04 | 004 | Creates a rep-owned lead with defaults, normalized tags, and validation errors | green |
| 2026-11-04 | 004 | Reps only see their own leads; managers/admins see team and unassigned records | green |
| 2026-11-04 | 004 | Updates, owner assignment, and cross-owner refusal at the API boundary | green |
| 2026-11-04 | 004 | Search, status/source/owner/tag filters, sorting, and pagination | green |
| 2026-11-04 | 004 | Archive hides leads from lists; hard delete is admin-only | green |
| 2026-11-04 | 004 | UI smoke: create → detail → edit → archive; admin owner picker and timeline | green |
| 2026-11-04 | 005 | Public form creates an unassigned web lead; origin check, honeypot, and 10/hr IP limit | green |
| 2026-11-04 | 005 | Authenticated REST capture creates source `api` leads | green |
| 2026-11-04 | 005 | Duplicate email/phone warnings return candidates and block creation until confirmed | green |
| 2026-11-04 | 005 | Duplicate detection applies to REST capture and ignores archived leads | green |
| 2026-11-04 | 005 | UI smoke: public form, duplicate warning with override, admin list shows source `web` | green |
| 2026-11-04 | 006 | Pure rubric scores fit/engagement/source/value, bands, and ordered reasons | green |
| 2026-11-04 | 006 | Scoring endpoint persists the score; create/update rescore automatically | green |
| 2026-11-04 | 006 | Score visibility follows lead visibility (reps only score their own) | green |
| 2026-11-04 | 006 | UI smoke: score, band, ticks, explanation, and recompute on lead detail | green |
| 2026-11-04 | 007 | Parser filters suggestions to enrichable fields, skips no-ops, tags confidence, and builds the prompt | green |
| 2026-11-04 | 007 | Enrichment endpoint logs the interaction and leaves the lead untouched; accept applies through the guarded update path | green |
| 2026-11-04 | 007 | Model failures return `502` with a safe message and log a failed interaction | green |
| 2026-11-04 | 007 | UI smoke: suggestions with before/after diff, confidence, accept, and dismiss | green |
| 2026-11-04 | 008 | Admins create pipelines with stages; managers and reps are refused creation | green |
| 2026-11-04 | 008 | Managers rename pipelines, add/rename stages, set probabilities, and duplicate names are refused | green |
| 2026-11-04 | 008 | Reordering persists positions and rejects missing, repeated, or foreign stage ids | green |
| 2026-11-04 | 008 | Exactly one default pipeline is enforced; default deletion and unsetting are refused | green |
| 2026-11-04 | 008 | UI smoke: create, rename, add, reorder, promote default, restore default, delete | green |
| 2026-11-04 | 009 | Creates opportunities with org currency, default pipeline/stage, stage probability, and validation for value, dates, owner, and cross-pipeline stages | green |
| 2026-11-04 | 009 | List/detail visibility follows ownership; managers and admins see team-wide records and filters return scoped pages | green |
| 2026-11-04 | 009 | Updates respect owner boundaries; reps cannot reassign; closed deals reject value, stage, probability, and close-date changes | green |
| 2026-11-04 | 009 | Stage moves keep an explicit probability override and otherwise follow the new stage default; cross-pipeline moves are rejected | green |
| 2026-11-04 | 009 | Win sets `won_at`; loss requires a ≤500-character reason and sets `lost_at`; closed deals cannot close twice | green |
| 2026-11-04 | 009 | Seed creates three generic open opportunities idempotently | green |
| 2026-11-04 | 009 | UI smoke: board totals, drag to another stage, detail edit, probability override, stage move, and lost flow | green |
| 2026-11-04 | 010 | Conversion creates a linked opportunity in the default pipeline’s first stage, copies the lead owner, defaults value to 0, and marks the lead converted | green |
| 2026-11-04 | 010 | Notes and activities move from the lead to the new opportunity; converted leads disappear from default lead lists and remain visible under `status=converted` | green |
| 2026-11-04 | 010 | Converted and archived leads are refused with `409`, and reps cannot convert another owner’s lead | green |
| 2026-11-04 | 010 | A forced failure during conversion rolls back the opportunity, note/activity moves, and lead status | green |
| 2026-11-04 | 010 | UI smoke: convert from lead detail, land on the new deal, set its value, and see the converted lead status | green |
| 2026-11-04 | 011 | Creates calls, emails, meetings, and tasks attached to leads or opportunities with subject, notes, due time, and validation | green |
| 2026-11-04 | 011 | Activity lists are scoped through the parent record; reps cannot read or mutate activities on another owner’s record | green |
| 2026-11-04 | 011 | Upcoming, overdue, completed, open, and all filters return the right work; updates keep the parent fixed | green |
| 2026-11-04 | 011 | Completion is idempotent and works for both parent types; completed work leaves upcoming/overdue filters | green |
| 2026-11-04 | 011 | UI smoke: add, filter, and complete activities on a lead and an opportunity | green |
| 2026-11-04 | 012 | Creates bookings with meeting-type durations, linked leads/opportunities, owner scoping, and computed end times | green |
| 2026-11-04 | 012 | Reschedules and edits scheduled bookings; completed, cancelled, and no-show states are terminal | green |
| 2026-11-04 | 012 | Date-range/owner/status lists scope reps to themselves and let managers query another owner | green |
| 2026-11-04 | 012 | Reminders return scheduled bookings in the next 24 hours with 1h/24h lead-time labels | green |
| 2026-11-04 | 012 | UI smoke: create, reschedule, switch week/day views, show reminders, and complete a booking | green |
| 2026-11-04 | 013 | Pure engine generates 15-minute slots inside working hours, clips to the requested range, and skips non-working days/past slots | green |
| 2026-11-04 | 013 | Conflict tests cover adjacent, overlapping, and fully contained bookings with half-open boundaries | green |
| 2026-11-04 | 013 | Availability API removes booked slots and restores cancelled ones; booked days are revalidated on create/update | green |
| 2026-11-04 | 013 | Concurrent creation of the same slot yields one success and one `409 booking_conflict` | green |
| 2026-11-04 | 013 | UI smoke: slot chips from availability, booked slots removed, and a duplicate submit shows the conflict | green |
| 2026-11-04 | 014 | Each owner gets a stable public token; public config exposes org, owner name, timezone, working hours, and meeting types without auth | green |
| 2026-11-04 | 014 | Public availability uses the same engine, and a public booking creates a scheduled `source: public` record with prospect name/email for the owner | green |
| 2026-11-04 | 014 | Taken/outside-hours slots are rejected with `409 slot_unavailable`; prospect name/email validation and token lookup are enforced | green |
| 2026-11-04 | 014 | Public booking attempts are rate limited to 10 per hour per IP | green |
| 2026-11-04 | 014 | UI smoke: copy the share link, open `/book/:token` unauthenticated, book a slot, see confirmation, and verify the owner calendar entry | green |
| 2026-11-04 | 015 | Dashboard KPIs use live records: active total leads, period-created leads, won ÷ created conversion, open pipeline value, and non-cancelled bookings booked in the period | green |
| 2026-11-04 | 015 | Funnel returns the default pipeline stages in order with open deal count and summed raw value per stage | green |
| 2026-11-04 | 015 | Recent activity merges latest lead, opportunity, booking, and activity changes in the period with created/updated/archived/won/cancelled/completed actions | green |
| 2026-11-04 | 015 | `7d` and `30d` recompute the selected window and unknown ranges return a `validation_error` | green |
| 2026-11-04 | 015 | Rep dashboards exclude another rep’s records; managers/admins retain team-wide scope | green |
| 2026-11-04 | 015 | UI smoke: five KPI cards, default-pipeline funnel, latest changes, range refetch, and manual refresh after creating a lead | green |
| 2026-11-04 | 016 | Pure rules derive unassigned leads, stale open deals (>14 days no activity), high-value no-touch deals (≥ median, >7 days), and deals stuck above their stage average | green |
| 2026-11-04 | 016 | Rule strength resolves to one insight per record, with stale escalating to critical after 30 days and high-value no-touch critical | green |
| 2026-11-04 | 016 | Insights are cached by batch, returned critical → warning → info and newest related activity first, and reps see only their own records | green |
| 2026-11-04 | 016 | Refreshing after a new activity removes the resolved stale insight; the dashboard summary includes the same cached panel | green |
| 2026-11-04 | 016 | Managers/admins see unassigned-lead insights; reps do not see unowned leads | green |
| 2026-11-04 | 016 | UI smoke: severity-colored insights panel, direct record links, and dashboard reload refreshing the priorities | green |
| 2026-11-04 | 017 | Provider-agnostic OpenAI-compatible client streams assistant deltas from env-configured base URL/model/key | green |
| 2026-11-04 | 017 | SSE chat endpoint emits start, tool_call, delta, done, and error events using the response stream | green |
| 2026-11-04 | 017 | Four read-only CRM tools execute automatically, are actor-scoped, cap at 20 records, and inject grounded data into the answer prompt | green |
| 2026-11-04 | 017 | Mocked-LLM tests prove read answers change no CRM records and every success/failure writes `ai_interactions` | green |
| 2026-11-04 | 017 | Conversation history is client-held, validated, and sent with each chat request | green |
| 2026-11-04 | 017 | UI smoke: prompt sends over SSE, text streams into the thread, grounded reads list 20 records, and the interaction id appears | green |
| 2026-11-04 | 018 | Notes can be attached to a visible lead/opportunity, listed newest first, validated, and hidden from a rep who cannot read the parent | green |
| 2026-11-04 | 018 | Capability tools resolve a named lead/opportunity by id or distinctive search, grounded in its record, notes, activities, linked deals, and score factors | green |
| 2026-11-04 | 018 | Summarize, draft, next-best-action, and score-explanation return grounded streamed text plus typed artifact output; draft and next action mutate nothing | green |
| 2026-11-04 | 018 | Score explanation uses the deterministic factors without changing the stored lead score | green |
| 2026-11-04 | 018 | A missing named record returns a tool error and logs a failed interaction instead of guessing an answer | green |
| 2026-11-04 | 018 | UI smoke: all four capability cards render; Save as note attaches the draft; Schedule creates an activity only after confirmation; score factors stay visible | green |
| 2026-11-04 | 019 | A write intent emits a persisted proposal event with before/after diff and changes no CRM record | green |
| 2026-11-04 | 019 | Proposals carry a 15-minute expiry and the record’s `updated_at`; a missing, expired, or changed record rejects confirmation with 409 and no mutation | green |
| 2026-11-04 | 019 | Confirming applies exactly the proposed payload through the owning service, logs `agent_action`/`applied`, and a second confirm is idempotent | green |
| 2026-11-04 | 019 | Dismiss logs `dismissed`, mutates nothing, and later confirmation is blocked | green |
| 2026-11-04 | 019 | Create lead, create activity, create booking, and move-stage proposals apply only on confirmation; duplicate/conflict failures leave the proposal pending | green |
| 2026-11-04 | 019 | Proposals are private to the requesting actor | green |
| 2026-11-04 | 019 | UI smoke: readable before → after diff, Apply/Dismiss, applied/dismissed states, record link, and pending status | green |
| 2026-11-04 | 020 | `/ai/commands` returns role-filtered command metadata (`name`, `description`, `template`, `args`, `roles`, `kind`, suggestions) to admins, managers, and reps | green |
| 2026-11-04 | 020 | Slash commands render into agent prompts while preserving the raw command for audit; `/find` streams and logs `slash:find` | green |
| 2026-11-04 | 020 | `/move` and `/new-lead` route through proposal confirmation and log `slash:move` / `slash:new-lead` with no mutation before confirm | green |
| 2026-11-04 | 020 | Unknown commands, missing arguments, and role-forbidden commands are rejected before streaming; `//` sends a literal slash message | green |
| 2026-11-04 | 020 | Composer helpers cover prefix-first filtering, quoted arguments, move grammar, role availability, examples, and help text | green |
| 2026-11-04 | 020 | UI smoke: menu opens/filters with ↑↓/Enter/Escape, `/help` and `/clear` work, unknown commands block, examples come from the registry, and mobile `/` opens the menu | green |

| 2026-11-04 | 021 | Natural `daily` / `weekly <day>` cron schedules parse with a time and a named lead or deal; invalid cadence, missing record, and bad time return inline hints | green |
| 2026-11-04 | 021 | Recurrence math returns the next UTC occurrence for daily, weekly, and DST-aware timezone schedules; invalid recurrence objects are rejected | green |
| 2026-11-04 | 021 | A recurring activity stores its schedule, exposes it through the API, and completing one occurrence creates the next due occurrence | green |
| 2026-11-04 | 021 | `/cron` prepares a pending activity proposal without calling the LLM or mutating; confirmation creates the activity and logs `slash:cron` | green |
| 2026-11-04 | 021 | Upcoming recurring occurrences appear in `/activities/reminders` and on the dashboard; the record timeline shows the recurrence and next due date | green |
| 2026-11-04 | 021 | UI smoke: `/cron` diff renders the weekly schedule, Apply creates the activity, Mark complete rolls it to the next week, and reminders render | green |

| 2026-11-04 | 022 | `LLM_PROVIDERS` parses only complete, unique HTTP(S) provider entries and never exposes API keys | green |
| 2026-11-04 | 022 | Admin-only `/model` and `/provider` share one registry entry; managers and reps are denied by the policy guard at the API boundary | green |
| 2026-11-04 | 022 | `GET /ai/model` lists allowlisted providers and selection; `PUT /ai/model` rejects unknown ids, base URLs, keys, and model overrides | green |
| 2026-11-04 | 022 | Selecting a provider persists it in `user_preferences` and only that admin's next agent calls use the saved base URL/model | green |
| 2026-11-04 | 022 | No preference falls back to `LLM_BASE_URL`/`LLM_MODEL`; a removed preferred provider emits `llm_unavailable` instead of switching | green |
| 2026-11-04 | 022 | UI smoke: `/model` and `/provider` open the allowlist picker, selection persists, Session shows the model, and the next chat succeeds | green |

| 2026-11-04 | 023 | Mock a `500` from `GET /leads` → the list shows an actionable error with Retry; clearing the mock and retrying recovers the table | green |
| 2026-11-04 | 023 | Mock an empty `GET /leads` → the list shows “No leads yet” with an Add lead action | green |
| 2026-11-04 | 023 | Browser smoke at 320/390/560/860/980/1180/1440 on Dashboard, Leads, Pipelines, Bookings, Agent, and Settings → no document-level horizontal scroll | green |
| 2026-11-04 | 023 | Pipeline configuration at 390 px exposed an 80 px overflow from an absolutely positioned screen-reader label; positioning the stage scroll container fixes it | green |
| 2026-11-04 | 023 | Keyboard smoke on the agent composer: Tab reaches the skip link first, `/` opens the listbox, arrows/Enter run `/help`, focus keeps a visible outline, and `aria-haspopup`/`aria-expanded`/`aria-controls` are present | green |

| 2026-11-04 | 024 | Start a fake OpenAI-compatible LLM, an isolated `ai_crm_e2e` backend, and Next dev; seeded admin can sign in and no request leaves localhost | green |
| 2026-11-04 | 024 | Admin sees People and can create pipelines; manager edits stages without People; rep gets a read-only pipeline configuration | green |
| 2026-11-04 | 024 | Create lead through the form → score renders → convert to a deal → move to Negotiation → dashboard total leads increments and the activity feed names the lead | green |
| 2026-11-04 | 024 | Create a booking at 09:00 → repeat the slot and get a conflict → create 10:00 → complete it; status and notices update | green |
| 2026-11-04 | 024 | Ask the agent for the hottest leads → tool trace and grounded answer; send a lead-company update → proposal → Apply → detail shows the new company | green |
| 2026-11-04 | 024 | Open the slash menu, run `/find`, then `/move`, Apply the proposal, and see Harborline in Closing | green |
| 2026-11-04 | 024 | Full suite: 6 Chromium specs pass serially with a database reset before each spec; the auth test records zero non-local requests | green |

| 2026-11-04 | 025 | Capture a clean walkthrough dataset from the running UI: login, leads, new lead, score, deal, pipeline, booking, agent read/slash/proposal/apply, dashboard | green |
| 2026-11-04 | 025 | Validate the generated document over HTTP at 320, 390, 560, 1440 px: all 14 embedded screenshots load, no horizontal overflow, all sections and prompt cards render | green |
| 2026-11-04 | 025 | Open the same file from `file://` in headless Chrome; it renders without a server or external request | green |

## Completion log

Append one entry per finished issue. Commit and push happen through the Composio CLI immediately after the entry is written.

| Date | Issue | Summary | Commit / push |
|------|-------|---------|---------------|
| 2026-11-04 | 001 | Bootable stack: compose (frontend, backend, Postgres 16), startup migrations + idempotent seed, `/health`, README, `.env.example` | `feat(001)` |
| 2026-11-04 | 002 | Auth + shell: login/refresh/me/logout, Argon2id, rate limit, protected shell with five module placeholders | `feat(002)` |
| 2026-11-04 | 003 | RBAC + users + settings: policy module enforced by a guard, admin user management with guardrails, org settings, self-service profile, Settings UI | `feat(003)` |
| 2026-11-04 | 004 | Leads: CRUD, role-scoped visibility, owner assignment, search/filter/sort/pagination, archive/hard delete, list + create + detail UI with timeline | `feat(004)` |
| 2026-11-04 | 005 | Lead capture: public `POST /public/leads` + `/capture` page with abuse protection, authenticated `POST /leads/capture`, duplicate email/phone warnings with explicit override | `feat(005)` |
| 2026-11-04 | 006 | Lead scoring: deterministic pure rubric, quality bands and reasons, persisted on create/update and via `POST /leads/:id/score`, score panel with ticks + explanation in the lead UI | `feat(006)` |
| 2026-11-04 | 007 | Lead enrichment: per-field AI suggestions with confidence and diff, accept/dismiss UI, `ai_interactions` logging, guarded accept path; leads gain `company_domain`, `industry`, `company_size` | `feat(007)` |
| 2026-11-04 | 008 | Pipelines + stages: multiple pipelines with one default, ordered stages with probabilities, atomic reorder, deletion guards, seeded Sales pipeline, configuration UI | `feat(008)` |
| 2026-11-04 | 009 | Opportunities: CRUD with role scoping, stage moves with probability override rules, win/loss with reasons, kanban board with drag and drop and stage totals, deal detail/outcome UI, generic seeded deals | `feat(009)` |
| 2026-11-04 | 010 | Lead conversion: atomic convert action, linked opportunity in the default pipeline, owner/history carry-over, converted leads excluded from active lists, conversion UI and deal handoff | `feat(010)` |
| 2026-11-04 | 011 | Activities: CRUD + completion API for leads and opportunities, due-date filters, parent-record permissions, lead/opportunity activity timelines with add/filter/complete UI | `feat(011)` |
| 2026-11-04 | 012 | Bookings: calendar API + status lifecycle, meeting-type durations, lead/opportunity links, owner/date scoping, 24h/1h reminders, week/day calendar UI with create/edit/reschedule/complete/cancel/no-show | `feat(012)` |
| 2026-11-04 | 013 | Availability: pure slot engine + conflict detection, availability endpoint, transactional revalidation with per-owner advisory locks, slot chips in the booking UI | `feat(013)` |
| 2026-11-04 | 014 | Public booking: per-owner token/link, public config + availability, prospect validation and public bookings, IP rate limit, standalone `/book/:token` UI, share/copy link in bookings | `feat(014)` |
| 2026-11-04 | 015 | Dashboard: live KPI cards, default-pipeline value funnel, recent change feed, 7d/30d/quarter/year range filter, manual refresh, role-scoped aggregation | `feat(015)` |
| 2026-11-04 | 016 | AI insights: pure stale/stuck/high-value/unassigned rules, cached `ai_insights` batches, severity-ordered API + refresh, dashboard priorities panel | `feat(016)` |
| 2026-11-04 | 017 | AI Agent core: streaming OpenAI-compatible client, SSE chat endpoint, read-only CRM tools with grounding, conversation history, interaction logging, prompt UI + read trace | `feat(017)` |
| 2026-11-04 | 018 | Agent capabilities: summarize, draft follow-up, next best action, explain score; structured capability artifacts; save-as-note and confirmed scheduling actions; notes API + record notes UI | `feat(018)` |
| 2026-11-04 | 019 | Agent writes: persisted proposals, six write tools, 15-minute/record-version guards, confirm/dismiss API with idempotency and audit logging, Waiting-on-you diff panel | `feat(019)` |
| 2026-11-04 | 020 | Slash commands: role-filtered registry, command parsing/templates, read/write execution with `slash:<name>` audit tags, keyboard/ARIA menu, registry-fed suggestion chips, mobile `/` trigger | `feat(020)` |
| 2026-11-04 | 021 | `/cron` recurring activities: natural cadence parser, JSONB recurrence, proposal/confirm creation, next-occurrence math, timeline recurrence, dashboard/API reminders, no background job | `feat(021)` |
| 2026-11-04 | 022 | `/model` admin preference: `LLM_PROVIDERS` allowlist, admin-only picker/API, `user_preferences` storage, per-actor LLM config, env fallback, missing-provider error, `/provider` alias | `feat(022)` |
| 2026-11-04 | 023 | Polish pass: shared loading/empty/error states, list/detail skeletons, retry actions, responsive fixes at 1180/980/860/560, mobile shell overflow, composer/slash ARIA and focus, skip link, favicon, reduced-motion-safe skeletons | `feat(023)` |
| 2026-11-04 | 024 | Playwright E2E: fake local LLM, isolated E2E database + reset, RBAC, lead conversion and pipeline move, booking conflict/completion, agent read/confirmed write, slash read/write, dashboard update, no-external-request guard, self-hosted fonts | `test(024)` |
| 2026-11-04 | 025 | Client walkthrough `relay-ai-crm-user-flows.html`: embedded screenshots/fonts, lead-to-revenue, booking, agent + prompts/slash, dashboard, command reference, demo checklist, 12 copy-ready AI test prompts and use-case tables | `docs(025)` |

## Notes

- A blocked issue stays `todo` until every blocker is `done`.
- Never refactor while red; get to green first.
- If an issue reveals a missing design decision, record it here before changing behavior.
- After each completed issue: mark it `done`, add a TDD cycle line and a completion-log entry here, then commit and push with `git add -A && git commit -m "feat(<issue>): <summary>" && git push origin main`.
- 001 uses `@node-rs/argon2` (prebuilt bindings) instead of `argon2` so Node 20 container images build without native toolchains.
- 002 auth: access JWT held in memory, refresh JWT in an httpOnly `SameSite=Lax` cookie; the frontend proxies `/api` to the backend via Next rewrites so the cookie is first-party.
- 002 login is rate limited to 5 attempts/min per email + IP (in-memory).
- UI must use the Relay design from `ui-samples/`: `app.css` tokens/classes (paper/ink/signal, Archivo, hairline structure), the split login gate, and the rail shell. The frontend imports a copy of that stylesheet as `app/globals.css`; do not invent a separate visual system.
- 003 policy lives in `backend/src/policy/policy.ts` (`authorize(actor, action, resource)`), enforced by `PolicyGuard` + `@RequirePolicy`. Profile self-service uses the `profile` resource; user administration uses `user`.
- 003 `working_hours` is stored as `{ days: [1-7], start: 'HH:MM', end: 'HH:MM' }` (ISO weekdays). Readable by every role, writable by admins only.
- 003 last-admin guard covers both deactivation and demotion away from `admin`; self-deactivation is refused separately.
- 004 archive is a soft delete (`archived_at`); hard delete is admin-only and refuses when a linked opportunity exists (checked once the `opportunities` table exists).
- 004 record-history events are derived from `created_at`/`updated_at`/`archived_at`; issue `011` adds real activities in a dedicated `ActivityPanel` alongside that history.
- 004 `/leads/owners` returns assignable owners (sales reps see only themselves) so assignment does not require user-administration access.
- 004 list visibility is enforced in SQL: sales reps are always scoped to `owner_id = actor.id`, regardless of query filters.
- 005 public capture is `POST /public/leads` (page `/capture`): unassigned, `source: web`, `status: new`, 10 submissions/hour per IP, `website` honeypot, and an origin allowlist from `PUBLIC_CAPTURE_ORIGINS` (default localhost 3000/3002).
- 005 authenticated capture is `POST /leads/capture`: unassigned, `source: api`, `status: new`; assignment happens through the leads API.
- 005 duplicate matching normalizes email (trim/lowercase) and phone (digits only), excludes archived leads, and returns minimal candidates `{id, first_name, last_name, company}`. The warning response is `200 {duplicate:true,candidates}`; resubmit with `duplicate_confirmed: true` to create.
- 005 public submissions rate-limit on `X-Forwarded-For` (falling back to `req.ip`) so the Next `/api` proxy does not collapse all clients into one bucket.
- 005 seed/demo lead list is kept clean by archiving integration-test leads in `afterAll`; archived rows remain in the database.
- 006 rubric: fit 0–30 (company 8, email 8, phone 7, tags 3, notes 4), engagement 0–30 (≤3d 30, ≤7d 24, ≤14d 16, ≤30d 8), source 0–20 (referral 20, web 16, outbound 12, manual 10, api 8, import 6), value 0–20 (status qualified 6 / converted 4 / contacted 3 plus enterprise 6, vip 5, high-value 5, priority 4). Bands: hot ≥80, warm 60–79, cold 40–59, inactive <40.
- 006 score is persisted on create/update and on demand without touching `updated_at`, so it does not add timeline noise. Activity recency reads the `activities` table created by issue `010`.
- 006 `POST /leads/:id/score` returns `{ score: { value, band, reasons }, lead }`; the lead detail page calls it on load to show the explanation.
- 007 uses an OpenAI-compatible LLM client (`LLM_BASE_URL`, `LLM_MODEL`, optional `LLM_API_KEY`), defaulting to a local Ollama-style endpoint. Tests override the `LLM_CLIENT` provider; no network calls run in the suite.
- 007 suggestions are limited to `company_domain`, `phone` (normalization), and missing `industry` / `company_size`; no-op values are dropped, confidence is normalized to `low | medium | high`, and at most five suggestions are returned.
- 007 requests log `enrichment_request` (action `suggested` or `failed`); accepting logs `enrichment_accept` (action `accepted`) and calls `LeadsService.update`, so visibility and RBAC are unchanged. Nothing is auto-applied.
- 007 adds migration `005_lead_enrichment.sql` with the firmographic columns and `ai_interactions`; the Docker backend reaches a host model via `host.docker.internal` (`extra_hosts`).
- 008 adds migration `006_pipelines.sql`: `pipelines` (case-insensitive unique name, partial unique default) and `stages` (case-insensitive unique name per pipeline, positive positions with a deferred uniqueness constraint, probability 0–100).
- 008 roles follow the 003 policy: every role reads; admins create/delete pipelines; admins and managers update pipelines and configure stages; reps see a read-only configuration. Stage operations authorize against `update pipeline` so managers can fully configure an existing pipeline.
- 008 endpoints: `GET /pipelines` (paginated `{ items, total, limit, offset }`), `GET /pipelines/:id`, `POST /pipelines` (requires at least one stage), `PATCH /pipelines/:id`, `DELETE /pipelines/:id`, `POST /pipelines/:id/stages`, `PATCH /pipelines/:id/stages/:stageId`, and `PUT /pipelines/:id/stages/order` with `{ stage_ids }`.
- 008 enforces exactly one default: promoting demotes the previous default transactionally, the current default cannot be unset (`409 default_required`), and the default cannot be deleted (`409 default_pipeline`). Pipeline deletion also refuses when linked opportunities exist (`409 pipeline_in_use`; active once issue `009` creates the table).
- 008 seed creates the generic `Sales pipeline` default with five stages (New, Qualified, Proposal, Negotiation, Closing). Stage removal is out of this slice; deleting a pipeline cascades its stages.
- 008 UI is a two-pane configuration page: pipeline list, editable name, default promotion, stage table with row saves and up/down reordering, add-stage form, and admin-only create/delete.
- 009 adds migration `007_opportunities.sql`: `opportunities` with UUID keys, `numeric(14,2)` value, org currency, stage-linked pipeline, `probability_overridden`, `expected_close_date`, owner, `opportunity_status` (`open | won | lost`), lost reason, and `won_at` / `lost_at`.
- 009 API: `GET /opportunities` (filters `pipeline_id`, `stage_id`, `status`, `owner`, `search`; standard pagination), `GET /opportunities/:id`, `POST /opportunities`, `PATCH /opportunities/:id`, `PATCH /opportunities/:id/stage`, `POST /opportunities/:id/win`, `POST /opportunities/:id/lose`, and `GET /opportunities/owners`. Reps see and mutate only their own records; managers and admins are team-wide.
- 009 creation defaults to the default pipeline’s first stage, the stage probability, the org currency, and the actor as owner. Value must be non-negative; expected close dates use `YYYY-MM-DD` and cannot be in the past.
- 009 probability follows the new stage on moves until the user supplies an explicit probability (`probability_overridden = true`). Cross-pipeline moves are rejected. Won/lost deals are closed: stage, value, probability, and close-date edits return `409 closed_opportunity`; winning records `won_at`, losing requires a lost reason and records `lost_at`.
- 009 board shows one column per stage with counts, values, and stage totals; drag and drop calls the stage endpoint. Cards show title, value, owner initials, and lead score ticks when the deal has a source lead. The detail page edits fields, moves stages, and wins/loses the deal.
- 009 seed adds three generic open opportunities (Harborline Goods renewal, Northwind Studio expansion, Cedar & Co onboarding) keyed by title so re-seeding is idempotent.
- 009 pipeline deletion now also has a live `pipeline_in_use` guard once opportunities reference a pipeline.
- 010 adds `POST /leads/:id/convert`, returning `{ opportunity, lead, timeline }`. It locks the lead row, re-checks permission, refuses archived/converted leads (`409 lead_archived` / `409 lead_converted`), creates the opportunity in the default pipeline’s first stage with the lead owner and org currency, moves notes and activities to the new opportunity, and marks the lead converted in one transaction.
- 010 adds migration `008_notes_activities.sql` with polymorphic `notes` (`body`, author) and `activities` (`activity_type` enum: call/email/meeting/task, subject, notes, `due_at`, `completed_at`, nullable `recurrence`) tables. Issue `011` builds the activity API/UI on this schema.
- 010 default lead lists now exclude `converted` unless `status=converted` is requested; the list label reads “Active statuses”. Conversion UI on lead detail opens an inline confirmation and redirects to the new deal so value can be set there.
- 010 conversion title is `Company — First Last`, or `First Last` when no company is present.
- 011 reuses the `activities` table from migration `008_notes_activities.sql`; no new migration. `activity_type` is `call | email | meeting | task`; `related_type` is `lead | opportunity`; `recurrence` remains an unused placeholder for `021`.
- 011 API: `GET /activities` requires `related_type` + `related_id` and supports `filter=all|open|upcoming|overdue|completed` with standard pagination; `POST /activities`; `GET /activities/:id`; `PATCH /activities/:id`; `POST /activities/:id/complete`. Lists order open work by due date first.
- 011 permissions follow the parent record: listing, creating, updating, and completing all require read access to the lead/opportunity, so reps cannot touch another owner’s activity even if they know its id. Activity `owner_id` defaults to the parent record’s owner (falling back to the actor).
- 011 activity edits cannot move the parent or set `completed_at`; completion is idempotent (`COALESCE`), and there is no reopen action. Due time is optional and accepts any parseable date/time; notes are capped at 2,000 characters.
- 011 UI is a shared `ActivityPanel` on lead and opportunity detail: type/subject/due/notes form, all/upcoming/overdue/completed filter, overdue flag, owner, and mark-complete. The lead’s derived timeline is relabeled “Record history”.
- 012 adds migration `009_bookings.sql`: `bookings` with owner, fixed `meeting_type`/`duration` pairs (`discovery` 30, `demo` 45, `follow_up` 15), UTC `start_at`/`end_at`, `booking_status` (`scheduled | completed | cancelled | no_show`), `source` (`internal | public`), optional lead/opportunity links, and public prospect fields for `014`.
- 012 API: `GET /bookings/types`, `GET /bookings/reminders`, `GET /bookings` (`from`/`to` overlap, `status`, `owner=me|<id>`, standard pagination), `POST /bookings`, `GET /bookings/:id`, `PATCH /bookings/:id`, and `POST /bookings/:id/complete|cancel|no-show`. Reps are always scoped to themselves; managers/admins can query another owner.
- 012 end times are derived from the meeting type; clients cannot set `end_at`, `duration`, `status`, or `source`. Only scheduled bookings can be edited or transitioned, then completed/cancelled/no-show are terminal (`409 invalid_status`). Conflict detection and availability are deliberately left to `013`; public source/booking is `014`.
- 012 reminders are in-app only: scheduled bookings starting within 24 hours, labelled `1h` when within an hour and `24h` otherwise. No SMTP.
- 012 UI is a week agenda calendar and a day timeline, switched with a view control; bookings are rendered in the org timezone from settings. The side panel creates/edits bookings, links a lead and/or opportunity, and completes, cancels, or marks no-show.
- 012 frontend time helpers convert wall-clock org-local date/time to UTC (`wallTimeToUtc`) and back for display, so bookings stay stored UTC while rendered in the org timezone.
- 012 test fixtures create unique rep/manager users because bookings have no archive/delete; this keeps repeated integration runs isolated. The RBAC users-list test now paginates because accumulated test users exceed one page.
- 013 adds the pure `backend/src/availability/availability.ts` module: `computeAvailability({ rangeStart, rangeEnd, durationMinutes, workingHours, timezone, bookings, now?, intervalMinutes? })` returns UTC slots at 15-minute starts, and `hasConflict(start, end, bookings)` uses half-open intervals. Only `scheduled` bookings block; cancelled/completed/no-show are ignored.
- 013 `GET /bookings/availability?meeting_type=…&from=YYYY-MM-DD&to=YYYY-MM-DD[&owner=me|<id>]` returns `{ timezone, meeting_type, duration, slots: [{ start_at, end_at }] }`. Reps are always scoped to themselves; managers/admins can query another active owner. Working hours and timezone come from org settings.
- 013 booking create/update re-check conflicts inside a transaction, serialize per owner with `pg_advisory_xact_lock(hashtextextended(owner_id, 0))`, exclude the edited row, and return `409 booking_conflict` when the slot was taken after the client check. No schema change.
- 013 the internal booking UI shows availability slot chips for the chosen meeting type/date; choosing a chip sets the start time, booked slots disappear, and a conflicting manual submit surfaces the server message. Internal bookings are still not hard-restricted to working hours; the engine governs the offered slots.
- 014 adds migration `010_public_booking_link.sql`: `users.booking_token uuid NOT NULL DEFAULT gen_random_uuid()` with a unique index. The token is not included in users/auth responses; owners fetch it via authenticated `GET /bookings/public-link`.
- 014 public API (no auth): `GET /public/bookings/:token` returns owner name, org name, timezone, working hours, and meeting types; `GET /public/bookings/:token/availability` returns engine slots; `POST /public/bookings/:token` takes `{ meeting_type, start_at, prospect_name, prospect_email }`.
- 014 public booking requires the requested time to be an exact engine slot, writes `status: scheduled` + `source: public` with prospect name/email, and rechecks conflicts under the same per-owner advisory lock as internal bookings. Taken or outside-hours times return `409 slot_unavailable`; invalid prospect data returns `400`.
- 014 public booking attempts are limited to 10/hour per IP (in-memory), and prospect self-cancel/reschedule remains out of scope.
- 014 UI: authenticated bookings show a copyable/openable share link; `/book/:token` is a standalone public page outside the auth shell with meeting type, date, slot selection, name/email, and a confirmation summary. Public bookings appear in the owner calendar with the prospect name.
- 015 adds `GET /dashboard?range=7d|30d|quarter|year` (default `30d`), composed live from source tables with no schema or counters. It returns the resolved range, org currency/timezone, KPIs, default-pipeline funnel, and the latest 8 recent changes.
- 015 KPI definitions: total leads = active (non-archived) records all time; new leads = active records created in range; conversion = opportunities won in range ÷ opportunities created in range × 100, rounded to one decimal (0 when none were created); open pipeline = sum of open opportunity values across pipelines; bookings = non-cancelled bookings created in range.
- 015 funnel = the default pipeline’s stages in position order with open deal count and raw open value per stage. If no default pipeline exists, the funnel is empty.
- 015 recent activity merges lead, opportunity, booking, and activity changes whose latest timestamp falls in range, with created/updated/archived/won/lost/cancelled/completed/no-show actions and links back to the record. Archived leads are included as changes but excluded from lead KPIs.
- 015 ranges use the org timezone: `7d`/`30d` include today plus the prior 6/29 calendar days, `quarter` starts at the current calendar quarter, and `year` starts January 1. Managers/admins aggregate team-wide; reps are scoped to their own records.
- 016 adds migration `011_ai_insights.sql`: `insight_severity` (`info | warning | critical`), `ai_insights` identity (`type`, `related_type`, `related_id`), message, `related_at`, `batch_id`, `generated_at`, `created_at`, and a unique insight index.
- 016 rules are pure in `backend/src/insights/rules.ts`: unassigned lead = active lead with no owner; stale deal = open opportunity with no linked activity for >14 days (critical after 30); high-value no-touch = open opportunity at/above the scoped median with no activity for >7 days; deal stuck = open opportunity in a stage > the scoped stage average and >2 days. `last activity` falls back to opportunity creation.
- 016 resolves overlaps by keeping the strongest insight per related record (critical before warning, then high-value > stale > stuck > unassigned). Messages include names, values, ages, and stage averages.
- 016 `GET /insights` regenerates from live records, upserts the current batch into `ai_insights` without deleting history, and returns `{ items, generated_at }` ordered critical → warning → info then `related_at` descending. `POST /insights/refresh` is the explicit refresh action; both are authenticated and role-scoped (managers/admins team-wide, reps owned records).
- 016 `ai_insights` is a cache only; stale rows from older batches remain but are excluded by `batch_id`. The dashboard summary now also returns `insights`, and its panel renders severity marks, messages, and links to the related lead/deal.
- 017 extends the LLM contract: `complete()` keeps JSON mode for enrichment/planning, and `LlmStreamingClient.stream()` consumes OpenAI-compatible `data:` SSE deltas. Base URL, model, and key come from `LLM_BASE_URL`, `LLM_MODEL`, and `LLM_API_KEY`; defaults remain local/free.
- 017 `POST /agent/chat` takes `{ message, history }` where history is client-held user/assistant turns (last 20, each ≤4,000 chars). It validates before opening the stream, then sends SSE events: `start`, `tool_call`, `delta`, `done`, `error`. `done` carries the interaction id, final text, public capability artifacts, and public tool trace.
- 017 read tools (`list_leads`, `get_lead`, `list_opportunities`, `get_opportunity`) share a contract with name, JSON input schema, `read_only: true`, and `execute(actor)`. Lists are actor-scoped, capped at 20, and enriched with `last_activity_at`. Max 3 tool calls and a 12k-character result budget ground the final prompt.
- 017 tool selection asks the LLM for JSON `tool_calls`; malformed/empty plans fall back to lead/deal keyword reads. Tool failures are reported in the `tool_call` event without mutating data. The final answer prompt is instructed to use only tool data and never claim writes.
- 017 logs every chat as `ai_interactions` (`kind='agent_chat'`, `related_type='agent'`, prompt, final text or error, `answered`/`failed`). LLM failures stream a friendly `error` event and log `llm_unavailable`; no CRM writes are possible in this slice.
- 017 UI replaces the Agent placeholder with a streaming conversation, prompt box, suggestion chips, new-chat reset, grounded-read trace, session status, and last interaction id. The page is client-held history and uses the authenticated `/api` proxy for SSE.
- 018 adds `GET /notes` and `POST /notes` for lead/opportunity notes with author information, parent-record permissions, a 25-row default page (max 100), and a 10,000-character body cap. Lead and opportunity detail pages now show a shared `RecordNotes` panel with an add-note form.
- 018 adds four capability read tools: `summarize_record`, `draft_followup`, `next_best_action`, and `explain_lead_score`. They resolve a named record by id or distinctive search, reject ambiguous/missing names, and load the record plus recent notes/activities (and linked deals for a lead).
- 018 `explain_lead_score` uses `LeadsService.scorePreview()`, which computes the same deterministic `006` result without persisting `lead.score`; the normal score action still persists.
- 018 lead list search now also matches the concatenated first + last name, so a full display name resolves without knowing a record id.
- 018 `done` events include `artifacts: [{ kind, record_type, record_id, record_name, href, score? }]`. Kinds are `summary`, `draft`, `next_action`, and `score_explanation`; score artifacts carry the deterministic value, band, and four reasons. The full capability payload stays server-side in the grounded prompt.
- 018 drafts are never sent or saved automatically. The UI renders a draft card with Copy and Save as note; Save as note creates a `notes` row only on click. Next best action renders a Schedule form prefilled with a follow-up task/date; the activity is created only when the user confirms.
- 018 capabilities stream through the existing chat endpoint and are logged as `agent_chat` interactions. If every selected tool fails, the service emits `tool_error` with the tool message and logs `failed` rather than asking the LLM to improvise.
- 018 UI: capability cards for summary/draft/next action/score, capability tool labels in the read trace, and the agent session is labelled “Read-only agent” with saved actions requiring confirmation.
- 019 adds migration `012_agent_proposals.sql`: actor-owned proposals with prompt, op (`create | update | move_stage`), entity (`lead | opportunity | activity | booking`), optional record id/name, before/after/payload JSON, expected `updated_at`, status (`pending | applying | applied | dismissed | expired`), 15-minute expiry, apply result, and resolution interaction link.
- 019 write tools are `create_lead`, `update_lead`, `update_opportunity`, `move_opportunity_stage`, `create_activity`, and `create_booking`. Each has `read_only: false`; executing one only inserts a pending proposal and returns its event. None calls a mutation path until confirmation.
- 019 proposal events keep the required `{ id, op, entity, record_id, before, after, created_at }` shape and add `record_name`, `expected_updated_at`, `expires_at`, and `status` for the UI. Update diffs contain only changed fields; move-stage diffs show human-readable stage/probability; create diffs show the proposed record fields.
- 019 `POST /agent/proposals/:id/confirm` applies through the owning Leads/Opportunities/Activities/Bookings service with the current actor, then stores the result and logs `agent_action` / `applied`. A repeated confirm returns the stored result with `already_applied: true` and does not touch the record or log again.
- 019 `POST /agent/proposals/:id/dismiss` marks the proposal dismissed, logs `agent_action` / `dismissed`, and changes no CRM data. Applied proposals cannot be dismissed; dismissed proposals cannot be confirmed.
- 019 version scoping compares the proposal’s captured `updated_at` to the current lead/opportunity at millisecond precision. Expiry or version mismatch marks the proposal `expired` and returns `409 proposal_expired`. Create proposals have no prior record version. Proposals are only visible to the actor who requested them.
- 019 confirmation uses an atomic `pending → applying` claim so concurrent confirms cannot both apply; failures (duplicate lead, booking conflict, validation) reset the proposal to `pending`. All six write paths use existing module validation and permissions.
- 019 every chat with a write intent logs action `proposed` and returns the proposal id. A proposal starts a `start` event with `writes_require_confirmation: true`; the proposal is sent as its own SSE `proposal` event and is also included in `done` for resilience.
- 019 UI adds the “Waiting on you” panel: readable field diff, expiry time, Apply/Dismiss actions, applied/dismissed/expired states, errors, and an Open record link. The session shows “Confirmation required”; no proposal action occurs without the user clicking Apply.
- 020 adds `AiModule` and authenticated `GET /ai/commands`, returning only commands available to the actor. Entries carry `name`, `description`, `template`, `args`, `roles`, `kind`, and an optional `example` used by the composer chips.
- 020 command roles: everyone gets `help`, `clear`, `find`, `summarize`, `draft`, `score`, `next`, `move`, and `new-lead`; `cron` is admin/manager; `model` is admin-only. `kind` is `ui`, `read`, or `write`.
- 020 slash commands are parsed server-side before the SSE stream opens. `//text` becomes the literal message `/text`; unknown commands return `400 unknown_command`; role-forbidden commands return `403 forbidden_command`; UI commands return `400 command_not_sendable`; missing required arguments return `400 command_arguments` with the usage string.
- 020 templates and argument grammar live in `AiCommandsService`: quoted positional arguments are supported, `/move "Target" to Stage` produces target/stage, and `/new-lead "First" "Last" ["Company"]` requires two arguments and renders a structured create-lead prompt.
- 020 the rendered prompt is what the planner sees, while `rawMessage` is used for `ai_interactions.prompt` and `agent_proposals.prompt`. Successful read/write sends log `action_taken = slash:<name>`; failures use the same slash tag; UI commands are handled in the composer and are never sent or logged.
- 020 frontend caches the registry per role for the session, falls back to a built-in role-filtered command list on error, and derives suggestion chips from registry examples. `lib/slash.ts` owns filtering, parsing, usage, help text, and example helpers.
- 020 the composer opens an inline listbox when the input starts with `/`; filtering is case-insensitive substring with prefix matches first. ↑/↓ wrap the highlight, Enter executes a no-argument UI command or inserts a command’s argument skeleton, Escape closes, and the input exposes combobox/listbox ARIA plus active-descendant state. A `/` button beside the composer opens the same menu on mobile.
- 020 `/help` and `/clear` are client-side only (`/clear` resets client-held history). In this slice `/model` and `/cron` are registered and role-gated but show a “next slice” notice; their real behavior lands in `021` and `022`.

- 021 adds migration `013_activity_recurrence.sql`: `activities.recurrence` becomes `jsonb` with an object-shape check. The schema is `{ cadence: 'daily' | 'weekly', day?: 0-6, time: 'HH:mm', timezone }`; timezone defaults to org settings.
- 021 recurrence logic lives in `backend/src/activities/recurrence.ts` (`normalizeRecurrence`, `nextOccurrence`, `describeRecurrence`). Daily and weekly schedules are supported; monthly/complex RRULEs remain out of scope.
- 021 `/cron` is handled deterministically before the LLM planner: `parseCronCommand` reads `daily` / `every <weekday>` / `weekly on <weekday>`, optional `at 9am` / `09:30`, and a target via `for lead|deal "..."`. Invalid cadence, missing target, ambiguous matches, and unknown records return `400 validation_error` with an inline `args` hint.
- 021 `/cron` creates a normal pending `activity` proposal; the activity is only inserted on Apply/confirm. The raw command is stored on the proposal and interaction, and the interaction action is `slash:cron`. No LLM call is made for `/cron`.
- 021 completing a recurring activity locks the row, marks that occurrence complete, and inserts a fresh next occurrence with the same recurrence and `due_at = nextOccurrence(...)`. The endpoint returns `{ activity, next_activity }`; repeated completion does not create duplicates.
- 021 adds `GET /activities/reminders` (upcoming incomplete activities, visible by parent owner) and includes the same list in `GET /dashboard` as `reminders`; the dashboard renders an “Upcoming reminders” panel and the record timeline shows “Weekly on Monday…” labels.
- 021 fixed `wallTimeToUtc` in the availability engine to converge on the requested wall time across DST boundaries (previously the correction compared against the moving guess); booking/public-booking tests remain green.

- 022 adds migration `014_user_preferences.sql` with `(user_id, key)` primary key and JSONB values. Admin model choice is stored under `llm_provider` as `{ provider_id }`, separate from org `settings`.
- 022 `LLM_PROVIDERS` is a JSON array of `{ id, label, base_url, model }`. Invalid JSON, non-HTTP(S) URLs, missing ids/models, and duplicate ids are ignored; labels default to the id. Public API responses expose only `id`, `label`, and `model`.
- 022 adds `GET /ai/model` and `PUT /ai/model`, guarded by the `ai_model` policy resource: admins only, everyone else gets `403 forbidden`. `PUT` accepts exactly `provider_id`; unknown ids, `base_url`, `api_key`, `model`, or any other field returns `400 validation_error`.
- 022 `/model` has the `/provider` alias in both backend resolution and the frontend slash helper; the registry advertises `aliases: ['provider']`. The composer opens an allowlist picker, saves immediately with no confirmation, and updates the Session model label.
- 022 the agent resolves the actor's saved provider on each request and passes `{ baseUrl, model }` to both planner `complete` and answer `stream`. No preference keeps the existing `LLM_BASE_URL`/`LLM_MODEL` behavior; a saved id missing from the allowlist throws `llm_unavailable` rather than falling back. `/cron` stays deterministic and does not require an LLM.
- 022 `LLM_API_KEY` remains server-side and is applied to whichever allowlisted endpoint is selected; clients cannot supply connection details. `.env.example` and README document the JSON allowlist and `/model`.

- 023 adds `frontend/components/states.tsx` with `LoadingState`, `EmptyState`, `ErrorState`, and `InlineError`. Lists use table/list/board/calendar skeletons; details use a detail skeleton; the dashboard uses a KPI/panel skeleton. Skeletons animate only when `prefers-reduced-motion` allows it.
- 023 empty states carry a title, one-line hint, and a primary action where one exists: Add lead, New pipeline, Configure pipelines, Add activity, Add note, Add person. Detail pages show a back action when a record is missing.
- 023 every failed list load keeps the page shell and shows a retryable error with the API message; inline action failures keep the form usable and expose Retry. Booking availability failures no longer fail silently, and the public booking page offers a retry on unavailable links.
- 023 shell, board, calendar, dashboard, and agent were checked at 320, 390, 560, 860, 980, 1180, and 1440 px. Horizontal scrolling is contained to the board, calendar, and tables; the document stays at viewport width. Pipeline configuration needed `position: relative` on scroll containers so an absolutely positioned `.sr-only` label could not escape.
- 023 adds a skip-to-content link, makes the app region a `<main>`, labels the composer, connects the slash button and input with `aria-haspopup`/`aria-expanded`/`aria-controls`/`aria-describedby`, keeps arrow/Enter/Esc selection, and uses `aria-pressed` for the model dialog options.
- 023 failed loads now use the API’s message plus a plain-language hint, never raw JSON. Global focus-visible rings cover buttons, chips, cards, calendar events, slots, model options, and checkboxes. The page favicon removes the only non-auth console 404.

- 024 adds a root Playwright project (`@playwright/test`, `playwright.config.ts`, `e2e/`). `npx playwright test` starts everything it needs: a deterministic OpenAI-compatible fake LLM on `4010`, the Nest backend on `3101`, and Next dev on `3102`, with Chromium headless and one worker.
- 024 uses a dedicated local database `ai_crm_e2e`. `backend/src/db/ensure-e2e-db.ts` creates it when missing; `reset-e2e.ts` refuses any database name not ending in `_e2e`, truncates only that database, reruns migrations/seed, and runs before every spec. The dev `ai_crm` database is untouched.
- 024 fake LLM returns deterministic planner JSON for the suite’s hot-lead question, `/find`, `/move`, and the company update, and deterministic streamed answers otherwise. `LLM_BASE_URL` points at `http://127.0.0.1:4010/v1`; the suite asserts the browser made zero non-local requests.
- 024 specs cover seeded-account login and RBAC, lead creation → score → conversion → stage move → dashboard KPI/feed, booking conflict → completion, agent read plus confirmed update, and slash-menu read plus confirmed write. API setup is used only to seed records for the agent/slash journeys; user-visible mutations go through the UI.
- 024 makes the auth attempt limit env-tunable (`AUTH_RATE_LIMIT_ATTEMPTS`, default 5) so the serial suite can log in repeatedly without changing production behavior. Auth tests still verify the default limit.
- 024 removes Google Fonts requests by self-hosting the Archivo and IBM Plex Mono WOFF2 files under `frontend/public/fonts`; the external-network assertion guards this. `outputFileTracingRoot` keeps Next’s monorepo trace rooted at `frontend/`.

- 025 adds a self-contained `relay-ai-crm-user-flows.html` at the repo root. Screenshots are JPEG data URIs, Archivo/IBM Plex Mono are embedded WOFF2 data URIs, and there are no runtime network calls. It opens from `file://` and works over HTTP.
- 025 documents four journeys with shipped terminology: lead → score → convert → pipeline, booking availability/conflict/completion, the AI agent (thread, composer, slash listbox, proposal diff, Apply), and the dashboard KPIs/funnel/insights/activity/reminders.
- 025 includes 12 copy-ready AI prompts across read, confirmed-write, manager/admin, and admin-model cases; a use-case table (prompt, expected behavior, confirmation); an automated-test-prompt note tied to the Playwright suite; and a manual pass checklist.
- 025 adds `npm run capture:flows` (`playwright.capture.config.ts` + `e2e/user-flows.capture.spec.ts`) to regenerate screenshots from the deterministic E2E stack. The capture spec seeds Maya, Daniel, Priya, Nora, a converted deal, a booking, and a reminder so names/numbers stay consistent. Default `npx playwright test` ignores capture specs.
- 025 documents the slash reference (`/help`, `/clear`, `/find`, `/summarize`, `/draft`, `/score`, `/next`, `/move`, `/new-lead`, `/cron`, `/model`/`/provider`) with kinds and roles, plus the write-confirmation rule.
- 025 final filename is `relay-ai-crm-user-flows.html`; the parent PRD still uses the original working name `user-flows.html`, which is left unchanged.
