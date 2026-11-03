## Parent PRD

`issues/prd.md`

## What to build

The opportunities board end-to-end. Opportunities carry title, value, currency, probability, expected close date, and owner; a kanban board groups them by stage with stage-level totals; drag and drop moves a deal between stages; and marking won or lost records a lost reason. Stage changes update probability from the stage default only when the user has not overridden it.

See PRD sections *Opportunities*, *API contracts (Opportunities)*, *Specific interactions*, and user stories 30-36.

## Design decisions

- Single-currency MVP: opportunity `value` is entered in the org `currency` (see `003`); stage totals sum values directly (no FX).
- Drag-and-drop moves within the same pipeline only; cross-pipeline moves are out of scope (V2).
- `expected_close_date` is optional but, when created, must not be in the past.
- `lost_reason` is freeform text (≤ 500 chars), required on loss. Win freezes value and close date and records `won_at`.
- Kanban card shows name, value, owner initials, and score ticks.
- Sales Reps may move/update their own opportunities; Manager/Admin may move any.

## Acceptance criteria

- [ ] Create, read, and update opportunities with all MVP fields.
- [ ] Kanban board groups opportunities by stage with stage totals.
- [ ] Drag and drop changes the stage and persists it.
- [ ] Probability defaults from the stage only when not user-overridden.
- [ ] Marking an opportunity won or lost requires a lost reason on loss.
- [ ] Integration tests cover CRUD, stage moves, probability rules, and win/loss.

## Blocked by

- Blocked by `issues/008-pipelines-and-stages.md`

## User stories addressed

- User story 30
- User story 31
- User story 32
- User story 33
- User story 34
- User story 36
