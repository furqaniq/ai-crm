## Parent PRD

`issues/prd.md`

## What to build

Role-based access and team administration. A single policy module answers `authorize(actor, action, resource) -> allow/deny` and is enforced at the API boundary. Admins create, update, and deactivate users, assign roles (Admin, Manager, Sales Rep), and edit org settings; users can update their own profile. End-to-end: sign in as Admin and manage people, then sign in as Sales Rep and confirm administrative actions are refused.

See PRD sections *RBAC / Policy*, *API contracts (Users, Settings)*, and the role rules.

## Design decisions

- Permission matrix:
  - **Admin** — all actions on all resources, plus user and org-settings management.
  - **Manager** — read/update all leads, opportunities, activities, bookings, and pipelines; views team-wide data; no user or org-settings management.
  - **Sales Rep** — read/update own records; create leads, opportunities, activities, and bookings; no cross-owner edits; no user or settings management.
- Unassigned records are visible to Admin and Manager; Sales Reps see only records they own. The PRD's "explicitly shared" exception is not modeled in the MVP — ownership is the only visibility rule.
- Org settings keys: `org_name`, `timezone` (default `UTC`), `currency` (default `USD`), `working_hours` (default 09:00–17:00 Mon–Fri; consumed by `013`).
- Guardrails: a user cannot deactivate themselves or the last active Admin.
- Profile fields editable by the user: display name and password (password change requires the current password). Email changes are admin-only.

## Acceptance criteria

- [ ] Policy module returns the intended allow/deny for role/action/resource combinations.
- [ ] Admins can create, deactivate, and assign roles; mutations are admin-only.
- [ ] Managers see team-wide data; Sales Reps see and act on their own records.
- [ ] Org settings and profile updates persist.
- [ ] Unit tests cover the policy matrix; integration tests confirm enforcement at the API boundary.

## Blocked by

- Blocked by `issues/002-auth-and-shell.md`

## User stories addressed

- User story 4
- User story 5
- User story 6
- User story 7
