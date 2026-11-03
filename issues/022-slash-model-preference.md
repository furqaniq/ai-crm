## Parent PRD

`issues/prd.md` (extension — `/model` is a requested addition beyond the PRD)

## What to build

An admin-only `/model` slash command that switches which LLM provider/model the agent uses. Typing `/model` (alias `/provider`) opens a picker listing providers and models from an environment-defined allowlist; selecting one saves it as the admin's user preference, and subsequent agent calls use it. Non-admins are refused at both the command registry and the API boundary. The backend only ever accepts an allowlisted identifier — a client-supplied base URL or API key is rejected.

See PRD sections *Key interfaces (LLM client)*, *RBAC / Policy*, and user stories 60, 4-6; extends story 60 with a runtime switch.

## Design decisions

- Preference storage is a new `user_preferences` table (`user_id`, `key`, `value`) — user-level, distinct from org `settings`.
- Allowlist env `LLM_PROVIDERS` is a JSON array: `[{ id, label, base_url, model }]`.
- On selection the backend resolves the identifier against the allowlist; any mismatch is 400.
- If the preferred provider is unavailable at call time, the agent streams an error event rather than silently switching.
- `/model` sets the preference immediately (low-risk; no confirmation required).

## Acceptance criteria

- [ ] `/model` is available to admins only; the registry and API both enforce this.
- [ ] The picker lists only providers/models present in the env-defined allowlist.
- [ ] Selecting one persists it as the admin's user preference.
- [ ] Subsequent agent calls use the saved preference; other users' chats are unaffected.
- [ ] The endpoint rejects any provider identifier outside the allowlist and never accepts a base URL or key from the client.
- [ ] Changing `.env` alone still works when no preference is saved (PRD story 60).
- [ ] Tests cover allowlist validation, role denial, persistence, and applied-to-next-call behavior.

## Blocked by

- Blocked by `issues/003-rbac-users-settings.md`
- Blocked by `issues/017-ai-agent-core.md`
- Blocked by `issues/020-composer-slash-commands.md`

## User stories addressed

- User story 60
- User story 4
- User story 5
- User story 6
