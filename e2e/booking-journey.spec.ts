import { expect, test } from '@playwright/test';
import { login, nextWeekday, resetDatabase } from './helpers';

test('create a booking, detect a conflict, create a non-conflicting slot, and complete it', async ({
  page,
}) => {
  await resetDatabase();
  await login(page);
  const date = nextWeekday();

  await page.goto('/bookings');
  await page.getByRole('button', { name: 'New booking' }).click();
  await page.locator('#booking-date').fill(date);
  await page.locator('#booking-time').fill('09:00');
  await page.getByRole('button', { name: 'Create booking' }).click();
  await expect(page.locator('.notice--ok')).toContainText('Booking created.');

  await page.getByRole('button', { name: 'New booking' }).click();
  await page.locator('#booking-date').fill(date);
  await page.locator('#booking-time').fill('09:00');
  await page.getByRole('button', { name: 'Create booking' }).click();
  await expect(page.locator('.notice--error')).toContainText(
    'This time is no longer available',
  );

  await page.locator('#booking-time').fill('10:00');
  await page.getByRole('button', { name: 'Create booking' }).click();
  await expect(page.locator('.notice--ok')).toContainText('Booking created.');

  await page.getByRole('button', { name: 'Complete', exact: true }).click();
  await expect(page.locator('.notice--ok')).toContainText('Booking completed.');
  await expect(page.locator('.booking-status-line .status')).toContainText(
    'completed',
  );
});
