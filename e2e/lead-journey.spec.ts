import { expect, test } from '@playwright/test';
import { login, readKpi, resetDatabase, unique } from './helpers';

test('create a lead, score it, convert it, move the deal, and see the dashboard update', async ({
  page,
}) => {
  await resetDatabase();
  await login(page);
  const leadsBefore = await readKpi(page, 'Total leads');
  const lastName = unique('Journey');
  const company = unique('Journey Co');

  await page.goto('/leads/new');
  await page.getByLabel('First name').fill('E2E');
  await page.getByLabel('Last name').fill(lastName);
  await page.getByLabel('Company', { exact: true }).fill(company);
  await page.getByLabel('Email').fill(`journey.${Date.now()}@example.com`);
  await page.getByLabel('Phone').fill(`+1 555 ${String(Date.now()).slice(-7)}`);
  await page.getByLabel('Status').selectOption('qualified');
  await page.getByLabel('Notes').fill('Created by the lead journey E2E test.');
  await page.getByRole('button', { name: 'Create lead' }).click();

  await expect(page).toHaveURL(/\/leads\/[0-9a-f-]+$/);
  await expect(page.getByRole('heading', { name: `E2E ${lastName}` })).toBeVisible();
  await expect(page.locator('.score-big')).toBeVisible();
  await expect(page.locator('.score-big')).not.toHaveText('');

  await page.getByRole('button', { name: 'Convert to opportunity' }).click();
  await page.getByRole('button', { name: 'Convert lead' }).click();
  await expect(page).toHaveURL(/\/pipelines\/opportunities\/[0-9a-f-]+$/);

  const stage = page.getByLabel('Stage');
  const negotiation = await stage
    .locator('option')
    .filter({ hasText: 'Negotiation' })
    .innerText();
  await stage.selectOption({ label: negotiation });
  await expect(page.locator('.notice--ok')).toContainText('Moved to Negotiation');
  await expect(page.locator('.meta-grid')).toContainText('Negotiation');

  await page.goto('/dashboard');
  await expect(page.locator('.kpi-value').first()).toBeVisible();
  expect(await readKpi(page, 'Total leads')).toBe(leadsBefore + 1);
  await expect(page.getByText('Recent activity')).toBeVisible();
  await expect(
    page.locator('.feed-title').filter({ hasText: lastName }).first(),
  ).toBeVisible();
});
