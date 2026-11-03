## Parent PRD

`issues/prd.md`

## What to build

Prioritized AI insights. An insights module derives records such as stale deals and unassigned leads from current data, stores them in `ai_insights` with a type, message, severity, and related record, and the dashboard surfaces them as an ordered panel so the team knows what to act on first.

See PRD sections *AI Insights* and *Data model (schema)*, plus user stories 14 and 58.

## Design decisions

- Rule set (thresholds): stale deal (no activity > 14 days and still open), unassigned lead (`owner_id` null), deal stuck (in a stage longer than the average for that stage), high-value no-touch (value ≥ median and no activity > 7 days).
- Severity enum: `info | warning | critical`.
- Insights are derived on read from source modules and cached in `ai_insights` with a `generated_at`; the panel reads the cache, regenerating on manual refresh and after source mutations.

## Acceptance criteria

- [ ] The insights module derives insights from live records (stale deals, unassigned leads, and similar MVP rules).
- [ ] Each insight carries type, message, severity, and a related record.
- [ ] The dashboard panel lists insights ordered by severity and recency.
- [ ] Insights refresh when the underlying records change.
- [ ] Unit tests cover derivation rules; integration tests cover the panel contract.

## Blocked by

- Blocked by `issues/009-opportunities-kanban.md`
- Blocked by `issues/011-activities.md`

## User stories addressed

- User story 14
- User story 58
