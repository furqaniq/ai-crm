## Parent PRD

`issues/prd.md`

## What to build

AI enrichment suggestions for incomplete leads. Given a lead, the agent proposes missing or corrected fields (for example, inferred company domain or a likely phone format) without writing them automatically. The lead UI presents suggestions that a user can accept individually, and every suggestion request is logged as an AI interaction.

See PRD sections *Leads (AI enrichment)*, *AI Agent orchestration*, and user story 25.

## Design decisions

- Eligible fields: company domain, normalized phone, and missing firmographics (company size/industry when inferable).
- Inference is LLM-only (no third-party enrichment service); tests use a mocked LLM.
- Suggestions are per-field with an accept/dismiss affordance, a before/after diff, and a `low | medium | high` confidence tag.
- Accepting a suggestion applies it through the guarded write path and is logged as an AI interaction.

## Acceptance criteria

- [ ] An endpoint returns enrichment suggestions for a lead.
- [ ] Suggestions are never auto-applied; accepting one updates the record.
- [ ] The lead UI displays suggestions with accept/dismiss affordances.
- [ ] Requests are logged as AI interactions.
- [ ] Tests use a mocked LLM and assert no mutation occurs without acceptance.

## Blocked by

- Blocked by `issues/006-lead-scoring.md`

## User stories addressed

- User story 25
