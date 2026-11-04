## Parent PRD

`issues/prd.md`

## What to build

Playwright end-to-end coverage of the critical journeys, running against the seeded demo accounts. The suite proves the product works as a whole, not just module by module.

See PRD sections *Testing Decisions (End-to-end)* and user story 63.

## Design decisions

- A deterministic fake/mock LLM runs inside the test environment so no request leaves the container ("no external network").
- Browser is Chromium headless; run with `npx playwright test`, serial with a seeded-DB reset between specs.

## Acceptance criteria

- [x] Login and role-based access (admin, manager, sales rep) are covered.
- [x] Create lead → AI score → convert → move through the pipeline.
- [x] Create booking → conflict detection → confirm → complete.
- [x] Ask the agent a data question and apply a confirmed update.
- [x] Slash commands: open the menu, run a read command, and confirm a write command.
- [x] Dashboard reflects the changes made in the journeys above.
- [x] The suite runs against seeded demo accounts with no external network dependency.

## Blocked by

- Blocked by `issues/010-lead-to-opportunity-conversion.md`
- Blocked by `issues/014-public-booking-link.md`
- Blocked by `issues/019-agent-writes-confirmation.md`
- Blocked by `issues/020-composer-slash-commands.md`

## User stories addressed

- User story 63
