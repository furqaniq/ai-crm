## Parent PRD

`issues/prd.md`

## What to build

Self-serve booking through a public link. A prospect opens an unauthenticated booking link, reads the public configuration, picks an available slot, and books it; the server re-validates the slot before creating the booking. The booking appears in the owner's calendar with the correct link back to the record.

See PRD sections *API contracts (Public bookings)* and user stories 46 and 47.

## Design decisions

- Link is per-owner: `GET /book/{ownerToken}` renders that owner's public availability; one token per owner.
- Public booking requires the prospect's name and email (validated); it creates a booking for the owner with `status: scheduled` and `source: public`.
- Abuse protection: rate limit 10/hr per IP.
- Prospect self-cancel/reschedule is out of scope (V2); cancellation is owner-initiated only.

## Acceptance criteria

- [ ] A shareable public link renders booking configuration without auth.
- [ ] Available slots come from the availability engine.
- [ ] A prospect books a slot and the booking is created for the owner.
- [ ] The server rejects an already-taken slot.
- [ ] Integration tests cover slot listing and successful/failed booking.

## Blocked by

- Blocked by `issues/012-bookings-calendar.md`
- Blocked by `issues/013-availability-engine.md`

## User stories addressed

- User story 46
- User story 47
