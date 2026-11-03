## Parent PRD

`issues/prd.md`

## What to build

The booking surface. A calendar in day and week views lists bookings for the current user; users create, edit, reschedule, and cancel bookings; meeting types and durations define the booking shape; bookings link to a lead or opportunity; and a status lifecycle tracks scheduled, completed, cancelled, and no-show. Mock reminders surface upcoming bookings.

See PRD sections *Bookings*, *API contracts (Bookings)*, and user stories 39-41, 44, 45, and 48. Slot availability and conflict detection are the following slice.

## Design decisions

- `start_at` / `end_at` are stored UTC and rendered in the org timezone.
- Default meeting types: `discovery` (30m), `demo` (45m), `follow_up` (15m). Custom types are V2.
- Reminder lead times: 24h and 1h before, as in-app notices (no SMTP).
- `status` ∈ `scheduled | completed | cancelled | no_show`.

## Acceptance criteria

- [ ] Day and week calendar views render the user's bookings.
- [ ] Create, edit, reschedule, and cancel bookings.
- [ ] Meeting types with durations are selectable.
- [ ] A booking links to a lead and/or opportunity.
- [ ] Status transitions cover scheduled, completed, cancelled, and no-show.
- [ ] Mock reminders list upcoming bookings.
- [ ] Integration tests cover CRUD and status transitions.

## Blocked by

- Blocked by `issues/002-auth-and-shell.md`

## User stories addressed

- User story 39
- User story 40
- User story 41
- User story 44
- User story 45
- User story 48
