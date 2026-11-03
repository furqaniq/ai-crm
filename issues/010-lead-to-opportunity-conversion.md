## Parent PRD

`issues/prd.md`

## What to build

Converting a qualified lead into an opportunity. The conversion is atomic: it creates the opportunity, links the original lead, moves the lead's activities and notes to the new record, and marks the lead converted. A failed conversion rolls back completely and leaves no partial record.

See PRD sections *Leads (conversion)* and *Specific interactions*, plus user story 27.

## Design decisions

- The new opportunity lands in the default pipeline's first stage; `owner` is copied from the lead; `value` defaults to 0 and is set by the user.
- Converting an already-converted or archived lead returns 409.
- Activities and notes are re-attached (moved, not copied) to the new opportunity; the lead row remains with `status: converted` for audit.

## Acceptance criteria

- [ ] A convert action creates an opportunity linked to the lead.
- [ ] Activities and notes are preserved and attached to the new opportunity.
- [ ] The lead is marked converted and excluded from active lists.
- [ ] The whole operation runs in a single transaction.
- [ ] A failure mid-conversion rolls back with no partial records.
- [ ] Integration tests cover success and rollback paths.

## Blocked by

- Blocked by `issues/004-leads-crud.md`
- Blocked by `issues/009-opportunities-kanban.md`

## User stories addressed

- User story 27
