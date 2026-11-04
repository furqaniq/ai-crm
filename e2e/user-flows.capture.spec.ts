import { expect, test } from '@playwright/test';
import { mkdir } from 'fs/promises';
import path from 'path';
import {
  apiLogin,
  login,
  nextWeekday,
  resetDatabase,
} from './helpers';

const OUT_DIR = path.join(process.cwd(), 'user-flows-assets');

test('capture user-flow screenshots from the running app', async ({
  page,
  request,
}) => {
  test.setTimeout(180_000);
  await resetDatabase();
  await mkdir(OUT_DIR, { recursive: true });
  await page.setViewportSize({ width: 1440, height: 1000 });

  const shot = async (
    name: string,
    options: { fullPage?: boolean } = {},
  ) => {
    await page.screenshot({
      path: path.join(OUT_DIR, `${name}.jpg`),
      type: 'jpeg',
      quality: 82,
      fullPage: options.fullPage ?? false,
      animations: 'disabled',
    });
  };

  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await shot('01-login');

  await login(page);
  const auth = await apiLogin(request);
  const leads = [
    {
      first_name: 'Maya',
      last_name: 'Chen',
      company: 'Harborline Goods',
      email: 'maya.chen@harborline.example',
      phone: '+1 555 0142',
      source: 'referral',
      status: 'qualified',
      tags: ['enterprise', 'vip'],
      notes: 'Budget approved for the annual plan. Security review is underway.',
    },
    {
      first_name: 'Daniel',
      last_name: 'Ortiz',
      company: 'Northwind Studio',
      email: 'daniel.ortiz@northwind.example',
      phone: '+1 555 0188',
      source: 'outbound',
      status: 'contacted',
      tags: ['design', 'expansion'],
      notes: 'Asked for a proposal covering the studio expansion.',
    },
    {
      first_name: 'Priya',
      last_name: 'Shah',
      company: 'Cedar & Co',
      email: 'priya.shah@cedar.example',
      phone: '+1 555 0119',
      source: 'web',
      status: 'new',
      tags: ['inbound'],
      notes: 'Booked an intro call from the public capture form.',
    },
  ];

  const leadIds: Record<string, string> = {};

  for (const lead of leads) {
    const response = await request.post('/api/leads', {
      headers: { Authorization: `Bearer ${auth.accessToken}` },
      data: lead,
    });
    expect(response.status()).toBe(201);
    const body = (await response.json()) as { lead: { id: string } };
    leadIds[lead.first_name] = body.lead.id;
  }

  const due = new Date();
  due.setUTCDate(due.getUTCDate() + 1);
  due.setUTCHours(15, 0, 0, 0);
  const activity = await request.post('/api/activities', {
    headers: { Authorization: `Bearer ${auth.accessToken}` },
    data: {
      type: 'call',
      subject: 'Confirm rollout scope with Maya',
      notes: 'Agenda: three teams, security review, and the annual plan.',
      due_at: due.toISOString(),
      related_type: 'lead',
      related_id: leadIds.Maya,
    },
  });
  expect(activity.status()).toBe(201);

  await page.goto('/leads');
  await expect(page.getByRole('link', { name: 'Maya Chen' })).toBeVisible();
  await shot('02-leads');

  await page.goto('/leads/new');
  await page.getByLabel('First name').fill('Nora');
  await page.getByLabel('Last name').fill('Blake');
  await page.getByLabel('Company', { exact: true }).fill('Lumen Works');
  await page.getByLabel('Email').fill('nora.blake@lumen.example');
  await page.getByLabel('Phone').fill('+1 555 0171');
  await page.getByLabel('Source').selectOption('referral');
  await page.getByLabel('Status').selectOption('qualified');
  await page.getByLabel('Tags').fill('expansion, priority');
  await page
    .getByLabel('Notes')
    .fill('Referred by Harborline. Wants a rollout plan for three teams.');
  await shot('03-new-lead');

  await page.getByRole('button', { name: 'Create lead' }).click();
  await expect(page).toHaveURL(/\/leads\/[0-9a-f-]+$/);
  await expect(page.locator('.score-big')).toBeVisible();
  await shot('04-lead-detail');

  await page.getByRole('button', { name: 'Convert to opportunity' }).click();
  await page.getByRole('button', { name: 'Convert lead' }).click();
  await expect(page).toHaveURL(/\/pipelines\/opportunities\/[0-9a-f-]+$/);
  await page.getByLabel('Value (USD)').fill('32000');
  await page.getByRole('button', { name: 'Save details' }).click();
  await expect(page.locator('.notice--ok')).toContainText('Deal details saved.');
  const stage = page.getByLabel('Stage');
  const proposal = await stage
    .locator('option')
    .filter({ hasText: 'Proposal' })
    .innerText();
  await stage.selectOption({ label: proposal });
  await expect(page.locator('.notice--ok')).toContainText('Moved to Proposal');
  await shot('06-deal-detail');

  await page.goto('/pipelines');
  await expect(
    page.getByText('Lumen Works — Nora Blake', { exact: true }).first(),
  ).toBeVisible();
  await shot('05-pipeline');

  const date = nextWeekday();
  await page.goto('/bookings');
  await page.getByRole('button', { name: 'New booking' }).click();
  await page.locator('#booking-date').fill(date);
  await page.locator('#booking-time').fill('09:00');
  const leadSelect = page.getByLabel('Lead');
  const mayaOption = await leadSelect
    .locator('option')
    .filter({ hasText: 'Maya Chen' })
    .innerText();
  await leadSelect.selectOption({ label: mayaOption });
  await shot('07-booking-form');
  await page.getByRole('button', { name: 'Create booking' }).click();
  await expect(page.locator('.notice--ok')).toContainText('Booking created.');
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot('08-booking-calendar');

  await page.getByRole('button', { name: 'Complete', exact: true }).click();
  await expect(page.locator('.notice--ok')).toContainText('Booking completed.');
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot('08b-booking-completed');

  await page.goto('/agent');
  const composer = page.getByRole('combobox', { name: 'Ask Relay' });
  await composer.fill('Which leads are hottest?');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.locator('.thread')).toContainText(
    'I checked your CRM records.',
  );
  await expect(page.locator('.ilog')).toContainText('Lead list');
  await shot('09-agent-read');

  await page.getByRole('button', { name: 'Open slash commands' }).click();
  await expect(
    page.getByRole('listbox', { name: 'Slash commands' }),
  ).toBeVisible();
  await shot('10-agent-slash');
  await page.keyboard.press('Escape');

  await composer.fill(
    'Update lead "Maya Chen" company to "Harborline Group"',
  );
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByRole('heading', { name: 'Waiting on you' })).toBeVisible();
  await shot('11-agent-proposal');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(page.getByText('Change applied')).toBeVisible();
  await shot('12-agent-applied');

  await page.goto('/dashboard');
  await expect(page.locator('.kpi-value').first()).toBeVisible();
  await shot('13-dashboard', { fullPage: true });
});
