## Parent PRD

`issues/prd.md`

## What to build

The four read capabilities that make the agent useful. From the chat, a user asks the agent to summarize a lead or opportunity, draft a follow-up email or message, recommend the next best action for a deal, and explain a lead's score. Each capability runs as a read path over existing modules and streams its result into the conversation; drafts are presented for review rather than sent.

See PRD sections *AI Agent (MVP capabilities)* and user stories 51-54.

## Design decisions

- Targets are leads and opportunities only; the PRD's "account" is not modeled in the MVP.
- Grounding uses structured tool results (not RAG).
- Draft output renders in chat with a "Save as note" action that attaches it to the record; it is never auto-sent.
- Next best action renders a recommendation plus a "Schedule" affordance that prefills an activity (created only on confirm).
- Explain score reads the factors produced by `006`.

## Acceptance criteria

- [ ] Summarize produces a grounded summary of a named lead or opportunity.
- [ ] Draft produces a follow-up message the user can review and copy, never auto-sent.
- [ ] Next best action recommends a concrete step for a deal.
- [ ] Explain score returns the contributing factors from the scoring module.
- [ ] All four stream as assistant text and are logged as interactions.
- [ ] Tests with a mocked LLM cover each capability's output shape and grounding.

## Blocked by

- Blocked by `issues/017-ai-agent-core.md`

## User stories addressed

- User story 51
- User story 52
- User story 53
- User story 54
