## Parent PRD

`issues/prd.md`

## What to build

A consistency pass across every module for the states and surfaces that make the product feel finished: clear loading, empty, and error states; a responsive layout that works on desktop and mobile; and accessible focus, keyboard, and contrast behavior throughout.

See PRD sections *Specific interactions (role rules)* and user stories 8 and 9.

## Design decisions

- Breakpoints: 1180, 980, 860, 560 px (matching the existing UI samples).
- Empty states: title + one-line hint + a primary action (e.g., "No leads yet — Add lead").
- Loading: skeletons for lists/boards, spinners on buttons.
- Contrast: WCAG AA (4.5:1 for body text).

## Acceptance criteria

- [x] Every list, detail, and async view defines loading, empty, and error states.
- [x] The shell, kanban, calendar, dashboard, and agent all lay out correctly from mobile to wide desktop.
- [x] Focus rings, keyboard order, and ARIA labels work on interactive controls, including the composer and slash menu.
- [x] Errors surface actionable messages rather than raw failures.
- [x] A manual checklist across all five modules passes on a phone-sized viewport.

## Blocked by

- Blocked by `issues/009-opportunities-kanban.md`
- Blocked by `issues/012-bookings-calendar.md`
- Blocked by `issues/017-ai-agent-core.md`

## User stories addressed

- User story 8
- User story 9
