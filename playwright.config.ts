import { defineConfig, devices } from '@playwright/test';
import {
  E2E_BACKEND_URL,
  E2E_DATABASE_URL,
  E2E_FAKE_LLM_URL,
  E2E_FRONTEND_URL,
  E2E_JWT_SECRET,
  E2E_LLM_PROVIDERS,
} from './e2e/env';

const backendEnv = {
  ...process.env,
  E2E_TEST: '1',
  DATABASE_URL: E2E_DATABASE_URL,
  BACKEND_PORT: '3101',
  JWT_SECRET: E2E_JWT_SECRET,
  JWT_EXPIRES: '1h',
  AUTH_RATE_LIMIT_ATTEMPTS: '1000',
  LLM_BASE_URL: `${E2E_FAKE_LLM_URL}/v1`,
  LLM_MODEL: 'fake-model',
  LLM_API_KEY: 'fake',
  LLM_PROVIDERS: E2E_LLM_PROVIDERS,
  ORG_CURRENCY: 'USD',
  ORG_TIMEZONE: 'UTC',
  WORKING_HOURS: '09:00-17:00',
  PUBLIC_CAPTURE_ORIGINS: E2E_FRONTEND_URL,
} as Record<string, string>;

export default defineConfig({
  testDir: './e2e',
  testIgnore: ['**/*.capture.spec.ts'],
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: {
    baseURL: E2E_FRONTEND_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: [
    {
      command: 'node e2e/fake-llm.js',
      url: `${E2E_FAKE_LLM_URL}/health`,
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      command: 'npm --prefix backend run start:e2e',
      url: `${E2E_BACKEND_URL}/health`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: backendEnv,
    },
    {
      command: 'npm --prefix frontend run dev:e2e',
      url: `${E2E_FRONTEND_URL}/login`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        ...process.env,
        API_PROXY_TARGET: E2E_BACKEND_URL,
        NEXT_TELEMETRY_DISABLED: '1',
      } as Record<string, string>,
    },
  ],
});
