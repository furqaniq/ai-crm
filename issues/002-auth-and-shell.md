## Parent PRD

`issues/prd.md`

## What to build

End-to-end authentication and the application shell. A user signs in with email and password, receives a JWT, and lands on a protected shell whose navigation connects Dashboard, Leads, Pipelines, Bookings, and AI Agent. Refresh works, logout clears the session, and unauthenticated visitors are redirected to the sign-in page. The five module destinations exist as placeholders at this stage.

See PRD sections *Backend domain modules (Auth & Users)*, *API contracts (Auth)*, and user stories 2, 3, and 10.

## Design decisions

- Tokens: the access token is a JWT (15 min, sent as `Authorization: Bearer`); the refresh token is a 7-day token in an httpOnly, Secure, SameSite=Lax cookie, rotated on refresh.
- Password hashing uses Argon2id.
- Error envelope (canonical for all modules): `{ "error": { "code": string, "message": string, "fields": { "<name>": "<message>" } } }` with HTTP 400 (validation), 401 (unauthenticated), 403 (forbidden), 404 (not found), 409 (conflict), 422 (invalid state).
- Login rate limit: 5 attempts/min per email + IP; always respond with a generic "Invalid credentials".
- Forgot-password is out of scope for the MVP; the login form does not render a reset link.
- Public route allowlist: only the public lead form (`005`) and public booking link (`014`) are unauthenticated; every other route requires auth.
- Each placeholder module renders its title and an empty state ("coming in this module").

## Acceptance criteria

- [ ] Login with any seeded demo account issues a JWT and loads the shell.
- [ ] `/me` returns the current user; refresh preserves the session.
- [ ] Protected routes redirect unauthenticated visitors to sign-in.
- [ ] Navigation links all five modules; the current module is marked.
- [ ] Logout ends the session and returns to sign-in.
- [ ] Integration tests cover successful login, bad credentials, and protected-route rejection.

## Blocked by

- Blocked by `issues/001-bootable-stack.md`

## User stories addressed

- User story 2
- User story 3
- User story 10
