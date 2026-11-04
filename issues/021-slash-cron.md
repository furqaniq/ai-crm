## Parent PRD

`issues/prd.md` (extension — `/cron` is a requested addition beyond the PRD)

## What to build

A `/cron` slash command that schedules a recurring activity/reminder on a record. The user types something like `/cron every Monday review pipeline`, the command creates a recurring Activity linked to the chosen lead or opportunity, and the record's timeline shows the schedule. Activities gain a simple recurrence field (cadence plus day/time) that the activity list and reminders interpret. There is no background scheduler and no automatic agent runs — the recurrence only drives reminders and the activity timeline, staying within the PRD's activity system rather than its out-of-scope "autonomous playbooks."

See PRD sections *Activities* and *Out of Scope (autonomous playbooks)*; extends user stories 37 and 38.

## Design decisions

- Recurrence schema (simple, no RRULE): `{ cadence: daily | weekly, day?: 0-6 (weekly), time: "HH:mm", timezone }`; timezone defaults to the org timezone.
- `/cron` is a write intent and therefore goes through the proposal/confirmation flow; the activity is created on confirm.
- Completing one occurrence computes the next due occurrence from the recurrence.
- Monthly and complex schedules are out of scope (V2).

## Acceptance criteria

- [x] `/cron` parses a natural cadence (daily/weekly with a day and time) and a related record.
- [x] Validation rejects unparseable cadence with an inline hint.
- [x] A recurring activity is created on the target record with the recurrence stored.
- [x] The activity timeline renders the recurrence and the next due occurrence.
- [x] Reminders surface upcoming occurrences from the recurrence.
- [x] No background job or autonomous agent run is introduced.
- [x] The interaction is logged as `slash:cron`.
- [x] Tests cover parsing, validation, creation, next-occurrence math, and logging.

## Blocked by

- Blocked by `issues/011-activities.md`
- Blocked by `issues/020-composer-slash-commands.md`

## User stories addressed

- User story 37
- User story 38
- (extension: recurring scheduling not covered by the PRD)
