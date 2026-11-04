## Parent PRD

`issues/prd.md`

## What to build

A self-contained `relay-ai-crm-user-flows.html` document for client walkthroughs. It narrates the end-to-end journeys — lead to revenue, booking a meeting, the AI agent (including its prompt bar and slash commands), and the dashboard — as a single file that opens in any browser with no server.

See PRD section *Solution* and user story 64.

## Design decisions

- Format is prose plus static screenshots captured from the running app; diagrams only where a screenshot cannot show a flow.
- Screenshots are regenerated manually after UI changes to stay in sync with shipped terminology.

## Acceptance criteria

- [x] `relay-ai-crm-user-flows.html` is self-contained (no external runtime dependencies beyond fonts/CDN-safe assets).
- [x] It documents lead-to-revenue, booking, AI agent, and dashboard journeys step by step.
- [x] The AI agent section shows the prompt input box and slash-command flow.
- [x] It matches the shipped product's screens and terminology.
- [x] It opens correctly from a local file in a modern browser.
- [x] AI test prompts and use cases are included for walkthroughs and manual testing.

## Blocked by

- Blocked by `issues/023-polish-states-responsive.md`

## User stories addressed

- User story 64
