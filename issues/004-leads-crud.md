## Parent PRD

`issues/prd.md`

## What to build

The complete leads surface. A sales rep creates a lead with name, company, email, phone, source, owner, tags, and notes; browses a searchable, filterable, sortable, paginated list; opens a detail page with an activity timeline; edits and archives leads; and assigns an owner. Validation and role-scoped visibility apply at the API boundary.

See PRD sections *Leads*, *API contracts (Leads)*, and user stories 17-20 and 26.

## Design decisions

- Lead fields: `first_name`, `last_name`, `company`, `email`, `phone`, `source`, `status`, `owner_id`, `tags` (array of lowercase strings), `notes`, plus `score` (written by `006`).
- Enums: `source` ∈ `web | referral | outbound | import | api | manual`; `status` ∈ `new | contacted | qualified | converted | unqualified`.
- Search matches `first_name`, `last_name`, `company`, and `email` (case-insensitive substring). Filters: `status`, `source`, `owner`, `tags`. Sortable: `created_at`, `updated_at`, `score`, `name`, `company`; default `created_at desc`.
- Pagination is offset-based: `?limit=25` (max 100), `?offset=0`; list responses return `{ items, total, limit, offset }`.
- Archive is a soft delete (`archived_at` set) and excluded from default lists. Hard delete is allowed only when no opportunity links to the lead; otherwise archive only.
- The duplicate warning from `005` is surfaced inline during create.

## Acceptance criteria

- [ ] Create, read, update, and archive leads with all MVP fields.
- [ ] List supports search, filters, sorting, and pagination.
- [ ] Lead detail shows the record and an activity timeline.
- [ ] Owner assignment works and respects role visibility.
- [ ] Invalid input is rejected with clear errors.
- [ ] Integration tests cover CRUD, search/filter/sort, and authorization.

## Blocked by

- Blocked by `issues/003-rbac-users-settings.md`

## User stories addressed

- User story 17
- User story 18
- User story 19
- User story 20
- User story 26
