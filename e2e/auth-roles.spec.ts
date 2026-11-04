import { expect, test } from '@playwright/test';
import { login, logout, resetDatabase } from './helpers';

test.describe('authentication and role-based access', () => {
  test.beforeEach(async () => {
    await resetDatabase();
  });

  test('seeded admin, manager, and rep see role-appropriate controls', async ({
    page,
  }) => {
    await login(page, 'admin@demo.com');
    await page.goto('/settings');
    await expect(page.getByRole('heading', { name: 'People' })).toBeVisible();
    await page.goto('/pipelines');
    await page.getByRole('button', { name: 'Configure' }).click();
    await expect(
      page.getByRole('heading', { name: 'Pipeline configuration' }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'New pipeline' })).toBeVisible();
    await logout(page);

    await login(page, 'manager@demo.com');
    await page.goto('/settings');
    await expect(page.getByRole('heading', { name: 'People' })).toHaveCount(0);
    await page.goto('/pipelines');
    await page.getByRole('button', { name: 'Configure' }).click();
    await expect(page.getByRole('button', { name: 'New pipeline' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Save name' })).toBeVisible();
    await logout(page);

    await login(page, 'rep@demo.com');
    await page.goto('/settings');
    await expect(page.getByRole('heading', { name: 'People' })).toHaveCount(0);
    await page.goto('/pipelines');
    await page.getByRole('button', { name: 'Configure' }).click();
    await expect(
      page.getByText('Read-only — ask a manager to change the structure'),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save name' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Add stage' })).toHaveCount(0);
  });

  test('loads the app without external network requests', async ({ page }) => {
    const external: string[] = [];
    page.on('request', (request) => {
      const url = new URL(request.url());

      if (url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') {
        external.push(request.url());
      }
    });

    await login(page, 'admin@demo.com');
    await page.goto('/settings');
    await expect(page.getByRole('heading', { name: 'Organization' })).toBeVisible();

    expect(external).toEqual([]);
  });
});
