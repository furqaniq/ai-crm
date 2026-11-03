## Parent PRD

`issues/prd.md`

## What to build

The dashboard view. A summary endpoint composes KPI cards (total leads, new leads, conversion rate, pipeline value, bookings), a pipeline funnel by stage, and a recent activity feed for a chosen date range; the UI renders them and updates when underlying records change. The dashboard is read-only and recomputes from source modules with no denormalized counters.

See PRD sections *Dashboard* and *API contracts (Dashboard)*, plus user stories 11-13, 15, and 16.

## Design decisions

- Date-range options: Last 7 days, Last 30 days, This quarter, This year.
- Conversion rate = opportunities won ÷ opportunities created in the period × 100.
- Funnel covers the default pipeline; each stage shows the sum of open opportunity values (raw, single-currency).
- KPI set: total leads, new leads (period), conversion rate, open pipeline value, bookings (period).
- Refresh is on mount and after mutations; no polling or WebSocket for the MVP.

## Acceptance criteria

- [ ] KPI cards return correct values for the selected date range.
- [ ] Funnel shows value distribution across stages.
- [ ] Recent activity feed lists the latest record changes.
- [ ] Changing the date range refetches and re-renders.
- [ ] Creating a lead, opportunity, or booking updates the dashboard after refetch.
- [ ] Integration tests assert KPI and funnel math against seeded data.

## Blocked by

- Blocked by `issues/009-opportunities-kanban.md`
- Blocked by `issues/011-activities.md`
- Blocked by `issues/012-bookings-calendar.md`

## User stories addressed

- User story 11
- User story 12
- User story 13
- User story 15
- User story 16
