## Parent PRD

`issues/prd.md`

## What to build

Additional lead capture paths and duplicate protection. An unauthenticated public web form creates a lead, an authenticated REST endpoint allows programmatic capture, and creating a lead whose email or phone matches an existing record shows a duplicate warning before it is saved. Basic abuse protection guards the public endpoint.

See PRD sections *Leads (capture sources)*, *API contracts (Public leads)*, and user stories 21-23.

## Design decisions

- Public form: rate-limited (10/hr per IP), a honeypot field, and an origin check. Creates a lead with `status: new`, `source: web`, `owner_id: null` (unassigned).
- REST capture is authenticated with the caller's existing user JWT and sets `source: api`.
- Duplicate detection normalizes email (trim + lowercase) and phone (digits only); a match returns `{ duplicate: true, candidates: [...] }` and does not create. The UI shows the warning and offers "Create anyway", which proceeds with an explicit `duplicate_confirmed` flag.
- Captured leads default to unassigned; assignment happens via `004`.

## Acceptance criteria

- [ ] Public form creates a lead without authentication and rejects abusive payloads.
- [ ] REST capture endpoint creates leads for authenticated integrations.
- [ ] Duplicate detection flags matching email or phone on create.
- [ ] Captured leads appear in the lead list with source recorded.
- [ ] Integration tests cover public capture, API capture, and duplicate warnings.

## Blocked by

- Blocked by `issues/004-leads-crud.md`

## User stories addressed

- User story 21
- User story 22
- User story 23
