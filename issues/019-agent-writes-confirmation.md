## Parent PRD

`issues/prd.md`

## What to build

Controlled writes through the agent. When a user asks the agent to create or update a record, the write tool emits a proposal event showing the exact diff; nothing mutates until the user confirms. Confirmation is scoped to that specific proposal and expires if the underlying record changes underneath it. Applying logs the interaction; dismissing or expiring mutates nothing.

See PRD sections *AI Agent orchestration (write tools)* and *Specific interactions*, plus user stories 55-57.

## Design decisions

- Proposal event schema: `{ id, op, entity, record_id?, before, after, created_at }` where `op` ∈ `create | update | move_stage` and `entity` ∈ `lead | opportunity | activity | booking`.
- Confirmation is version-scoped: the proposal carries the record's `updated_at`; on confirm, a mismatch yields 409 "expired". Proposals also expire after 15 minutes.
- Delete and bulk writes are out of scope.
- Confirm is idempotent (a second confirm is a no-op).
- UI reuses the existing "Waiting on you" proposal panel (Apply / Dismiss).

## Acceptance criteria

- [ ] A write intent produces a proposal event and no mutation.
- [ ] The proposal shows a readable diff of the proposed change.
- [ ] Confirming applies exactly the proposed change and logs it.
- [ ] Dismissing or an expired confirmation applies nothing.
- [ ] A proposal whose record changed since it was issued is rejected as expired.
- [ ] Tests with a mocked LLM cover propose, confirm, reject, and expire paths.

## Blocked by

- Blocked by `issues/017-ai-agent-core.md`
- Blocked by `issues/009-opportunities-kanban.md`

## User stories addressed

- User story 55
- User story 56
- User story 57
