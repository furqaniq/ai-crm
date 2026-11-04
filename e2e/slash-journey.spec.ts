import { expect, test } from '@playwright/test';
import { apiLogin, createLeadViaApi, login, resetDatabase, unique } from './helpers';

test('open the slash menu, run a read command, and confirm a write command', async ({
  page,
  request,
}) => {
  await resetDatabase();
  await login(page);
  const auth = await apiLogin(request);
  const lead = await createLeadViaApi(request, auth.accessToken, {
    first_name: 'Slash',
    last_name: unique('Lead'),
  });
  const leadName = `${lead.first_name} ${lead.last_name}`;

  await page.goto('/agent');
  const composer = page.getByRole('combobox', { name: 'Ask Relay' });
  await page.getByRole('button', { name: 'Open slash commands' }).click();
  await expect(
    page.getByRole('listbox', { name: 'Slash commands' }),
  ).toBeVisible();
  await composer.fill('/find');
  await expect(page.getByRole('option', { name: /\/find/ })).toBeVisible();
  await page.keyboard.press('Enter');
  await composer.fill(`/find "${leadName}"`);
  await page.keyboard.press('Enter');
  await expect(page.locator('.thread')).toContainText(
    'I found the matching CRM records.',
  );
  await expect(page.locator('.ilog')).toContainText('Lead list');

  await page.getByRole('button', { name: 'Open slash commands' }).click();
  await composer.fill('/move');
  await page.keyboard.press('Enter');
  await composer.fill('/move "Harborline Goods renewal" to Closing');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Waiting on you' })).toBeVisible();
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(page.getByText('Change applied')).toBeVisible();

  await page.goto('/pipelines');
  const closing = page.locator('.stage').filter({ hasText: 'Closing' });
  await expect(
    closing.getByText('Harborline Goods renewal', { exact: true }),
  ).toBeVisible();
});
