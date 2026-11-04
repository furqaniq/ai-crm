export const E2E_DATABASE_URL =
  process.env.E2E_DATABASE_URL ??
  'postgres://crm:crm@127.0.0.1:5432/ai_crm_e2e';
export const E2E_BACKEND_URL =
  process.env.E2E_BACKEND_URL ?? 'http://127.0.0.1:3101';
export const E2E_FRONTEND_URL =
  process.env.E2E_FRONTEND_URL ?? 'http://localhost:3102';
export const E2E_FAKE_LLM_URL =
  process.env.E2E_FAKE_LLM_URL ?? 'http://127.0.0.1:4010';

export const DEMO_PASSWORD = 'Demo@1234';
export const E2E_JWT_SECRET = 'e2e-secret';

export const E2E_LLM_PROVIDERS = JSON.stringify([
  {
    id: 'fake',
    label: 'Deterministic Fake LLM',
    base_url: `${E2E_FAKE_LLM_URL}/v1`,
    model: 'fake-model',
  },
]);
