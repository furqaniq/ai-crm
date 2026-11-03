## Parent PRD

`issues/prd.md`

## What to build

Deterministic AI lead scoring with explanation. A pure scoring module takes lead attributes plus a recent-activity summary and returns a numeric score, a priority band, and an ordered list of human-readable reasons. A scoring endpoint and lead UI surface the score and its explanation, with no paid dependency.

See PRD sections *Lead Scoring* and *Key interfaces*, plus user story 24.

## Design decisions

- Score range 0–100; bands: `hot` ≥ 80, `warm` 60–79, `cold` 40–59, `inactive` < 40. The 5-tick UI maps to 20 points per tick.
- Deterministic rubric with ordered factors: fit (firmographic completeness), engagement (recent activity recency), source quality, and value signal. Each factor contributes a bounded number of points and a human-readable reason.
- The score is written to `lead.score` on demand and after lead create/update; there is no background scorer.
- No LLM and no network — fully deterministic and testable.

## Acceptance criteria

- [ ] Scoring is deterministic and has no I/O.
- [ ] Output includes score, band, and ordered reasons.
- [ ] A scoring endpoint returns the score for a lead.
- [ ] The lead UI shows the score and explanation.
- [ ] Unit tests cover representative profiles and edge cases.

## Blocked by

- Blocked by `issues/004-leads-crud.md`

## User stories addressed

- User story 24
