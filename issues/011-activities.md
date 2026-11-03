## Parent PRD

`issues/prd.md`

## What to build

Activities attached to leads and opportunities. Calls, emails, meetings, and tasks carry a subject, notes, a due date, and a completion flag, and attach to a lead or opportunity through a polymorphic relation. Users schedule follow-ups, list them by record, and mark them complete; the lead detail and opportunity views show the timeline.

See PRD sections *Activities* and *Data model (schema)*, plus user stories 35, 37, and 38.

## Design decisions

- Activity `type` ∈ `call | email | meeting | task`; the polymorphic parent is a lead or opportunity only.
- Reminders are in-app only for the MVP: an "upcoming / overdue" list on the dashboard and the record timeline. No email.
- This slice leaves a nullable `recurrence` column as a placeholder; `021` defines and consumes it.

## Acceptance criteria

- [ ] Create, list, update, and complete activities on a lead or opportunity.
- [ ] Activity types are constrained to call, email, meeting, and task.
- [ ] Due dates filter upcoming and overdue items.
- [ ] Completion updates the record and reflects in the timeline.
- [ ] Integration tests cover CRUD and completion for both parent types.

## Blocked by

- Blocked by `issues/004-leads-crud.md`
- Blocked by `issues/009-opportunities-kanban.md`

## User stories addressed

- User story 35
- User story 37
- User story 38
