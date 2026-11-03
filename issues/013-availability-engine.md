## Parent PRD

`issues/prd.md`

## What to build

The availability engine and conflict detection. A pure module computes open slots from an owner's working hours, a meeting duration, a date range, and existing bookings, and answers whether a requested time conflicts. Booking creation re-validates availability server-side even when the client displayed the slot, so a race cannot double-book. The booking UI uses slots from this engine.

See PRD sections *Bookings (Availability engine)* and *Key interfaces*, plus user stories 42 and 43.

## Design decisions

- Working hours come from org settings (`working_hours`, default 09:00–17:00 Mon–Fri).
- Slot interval is 15 minutes; the booking `duration` determines the number of contiguous intervals a slot occupies.
- Buffer times are out of scope (V2).
- Boundary rule: a booking ending at time X does not conflict with one starting at X (half-open intervals).

## Acceptance criteria

- [ ] Slots are generated from working hours, duration, and existing bookings.
- [ ] Conflict detection handles adjacent, overlapping, and fully contained bookings correctly.
- [ ] Empty and fully-booked days return no slots.
- [ ] Server-side re-validation rejects a booking that raced past the client check.
- [ ] Unit tests cover slot generation and every conflict boundary case.

## Blocked by

- Blocked by `issues/012-bookings-calendar.md`

## User stories addressed

- User story 42
- User story 43
