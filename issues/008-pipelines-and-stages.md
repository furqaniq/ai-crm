## Parent PRD

`issues/prd.md`

## What to build

Pipeline and stage configuration. Users create multiple pipelines, add, rename, reorder, and set probabilities for stages, and mark a default pipeline. A settings UI edits the structure, and the API rejects invalid orderings. This slice stops at configuration; the board is the next slice.

See PRD sections *Pipelines & Stages*, *API contracts (Pipelines)*, and user stories 28-29.

## Design decisions

- A pipeline with opportunities cannot be deleted (409) — the opportunities must be moved first. The default pipeline cannot be deleted; exactly one `is_default` is enforced.
- Stage `probability` is an integer 0–100; ordering is by `position`; each pipeline needs at least one stage, and stage names must be unique within a pipeline.
- Renaming a stage is allowed; reordering updates `position` atomically.

## Acceptance criteria

- [ ] Create, update, and delete pipelines; one default pipeline is enforced.
- [ ] Add, rename, reorder, and set probability for stages.
- [ ] Reordering persists and rejects invalid positions.
- [ ] UI exposes pipeline and stage configuration.
- [ ] Integration tests cover configuration and validation.

## Blocked by

- Blocked by `issues/002-auth-and-shell.md`

## User stories addressed

- User story 28
- User story 29
