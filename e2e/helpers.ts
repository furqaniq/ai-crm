import { execFileSync } from 'child_process';
import { expect, APIRequestContext, Page } from '@playwright/test';
import { E2E_DATABASE_URL, DEMO_PASSWORD } from './env';

export async function resetDatabase(): Promise<void> {
  execFileSync('npm', ['--prefix', 'backend', 'run', 'reset:e2e'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      E2E_TEST: '1',
      DATABASE_URL: E2E_DATABASE_URL,
    },
    stdio: 'pipe',
  });
}

export async function login(
  page: Page,
  email = 'admin@demo.com',
): Promise<void> {
  await page.goto('/login');
  await page.getByRole('textbox', { name: 'Email' }).fill(email);
  await page.getByRole('textbox', { name: 'Password' }).fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
}

export async function logout(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page).toHaveURL(/\/login$/);
}

export async function apiLogin(
  request: APIRequestContext,
  email = 'admin@demo.com',
): Promise<{ accessToken: string; user: { id: string } }> {
  const response = await request.post('/api/auth/login', {
    data: { email, password: DEMO_PASSWORD },
  });
  expect(response.ok()).toBeTruthy();
  return (await response.json()) as { accessToken: string; user: { id: string } };
}

export async function createLeadViaApi(
  request: APIRequestContext,
  accessToken: string,
  overrides: Record<string, unknown> = {},
): Promise<{ id: string; first_name: string; last_name: string; company: string }> {
  const suffix = Date.now().toString(36);
  const response = await request.post('/api/leads', {
    headers: { Authorization: `Bearer ${accessToken}` },
    data: {
      first_name: 'E2E',
      last_name: `Lead ${suffix}`,
      company: `E2E Co ${suffix}`,
      email: `e2e.${suffix}@example.com`,
      phone: `+1 555 ${String(Date.now()).slice(-7)}`,
      source: 'referral',
      status: 'qualified',
      notes: 'Created by the Playwright suite.',
      ...overrides,
    },
  });
  expect(response.status()).toBe(201);
  const body = (await response.json()) as {
    lead: { id: string; first_name: string; last_name: string; company: string };
  };
  return body.lead;
}

export async function readKpi(page: Page, label: string): Promise<number> {
  const value = await page
    .locator('.kpi')
    .filter({ hasText: label })
    .locator('.kpi-value')
    .innerText();
  return Number(value.replace(/[^0-9.-]/g, ''));
}

export function nextWeekday(offset = 1): string {
  const date = new Date();
  date.setUTCHours(12, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() + offset);

  while (date.getUTCDay() === 0 || date.getUTCDay() === 6) {
    date.setUTCDate(date.getUTCDate() + 1);
  }

  return date.toISOString().slice(0, 10);
}

export function unique(prefix: string): string {
  return `${prefix} ${Date.now().toString(36)}`;
}
