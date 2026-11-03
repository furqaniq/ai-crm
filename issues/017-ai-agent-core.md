## Parent PRD

`issues/prd.md`

## What to build

The agent's ground floor: a provider-agnostic LLM client, a streaming chat endpoint, read-only CRM tools, the conversation UI with its **prompt input box**, and full interaction logging. A user opens the AI Agent module, types a natural-language question (for example, "which leads have had no activity in 14 days?"), and watches a streamed answer grounded in CRM data. Nothing is written; every interaction lands in `ai_interactions`.

See PRD sections *AI Agent orchestration*, *Key interfaces (LLM client, tool contract)*, *API contracts (AI)*, and user stories 49, 50, 57, 59, and 60.

## Design decisions

- Streaming transport is SSE (`text/event-stream`) with events: `start`, `delta`, `tool_call`, `done`, `error`.
- Conversation history is client-held for the MVP and sent with each request; there is no server-side conversation table.
- Grounding = read tools return structured record data injected into the prompt; no vector/RAG (V2).
- Core read tools: `list_leads`, `get_lead`, `list_opportunities`, `get_opportunity`.
- Tool results are capped (e.g., 20 records) and truncated to a token budget. On LLM failure, stream an `error` event with a friendly fallback message.
- `ai_interactions.response` stores the final concatenated assistant text.

## Acceptance criteria

- [ ] The LLM client is configured by environment variables (base URL, model, key) with a free/local default; changing `.env` needs no code change.
- [ ] A streaming chat endpoint returns assistant text as a stream of events.
- [ ] Read tools execute automatically and are grounded in CRM data.
- [ ] A prompt input box sends messages and renders streamed responses in the conversation.
- [ ] Conversation history is carried with each request.
- [ ] Every interaction is written to `ai_interactions`.
- [ ] Tests with a mocked LLM assert read questions produce answers with no writes.

## Blocked by

- Blocked by `issues/004-leads-crud.md`
- Blocked by `issues/009-opportunities-kanban.md`

## User stories addressed

- User story 49
- User story 50
- User story 57
- User story 59
- User story 60
