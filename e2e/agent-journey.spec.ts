import { expect, test } from '@playwright/test';
import {
  apiLogin,
  createLeadViaApi,
  login,
  resetDatabase,
  unique,
} from './helpers';

test('ask the agent a data question and apply a confirmed update', async ({
  page,
  request,
}) => {
  await resetDatabase();
  await login(page);
  const auth = await apiLogin(request);
  const lead = await createLeadViaApi(request, auth.accessToken, {
    first_name: 'Agent',
    last_name: unique('Lead'),
    company: 'Original Agent Co',
  });
  const leadName = `${lead.first_name} ${lead.last_name}`;

  await page.goto('/agent');
  const composer = page.getByRole('combobox', { name: 'Ask Relay' });
  await composer.fill('Which leads are hottest?');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.locator('.thread')).toContainText(
    'I checked your CRM records.',
  );
  await expect(page.locator('.ilog')).toContainText('Lead list');
  await expect(page.getByText('Ready', { exact: true })).toBeVisible();

  await composer.fill(
    `Update lead "${leadName}" company to "Updated Agent Co"`,
  );
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByRole('heading', { name: 'Waiting on you' })).toBeVisible();
  await expect(page.getByText('Waiting on your confirmation')).toBeVisible();
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(page.getByText('Change applied')).toBeVisible();

  await page.goto('/leads');
  await page.getByRole('link', { name: leadName }).click();
  await expect(page.getByText('Updated Agent Co')).toBeVisible();
});
