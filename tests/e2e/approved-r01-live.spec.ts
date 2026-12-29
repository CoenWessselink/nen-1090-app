import { test, expect, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const API = process.env.PLAYWRIGHT_API_URL || '';
const PROJECT = '00000000-0000-4000-8000-000000000200';
const WELD = '00000000-0000-4000-8000-000000000300';
const PASSWORD = 'QualityOnly!2026'; // Explicit disposable fixture, never a deployed account.
const loopback = (url: string) =>
  ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(url).hostname);

test.beforeAll(() => {
  if (
    process.env.WELD_E2E_ALLOW_MUTATIONS !== '1' ||
    !API ||
    !loopback(API) ||
    !loopback(process.env.PLAYWRIGHT_BASE_URL || '')
  ) {
    throw new Error(
      'This suite requires explicit isolated, loopback-only E2E services and WELD_E2E_ALLOW_MUTATIONS=1.',
    );
  }
});

async function login(
  page: Page,
  account: 'admin' | 'inspector' | 'platform' = 'admin',
) {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Inloggen met wachtwoord', exact: true }).click();
  await page
    .getByLabel('E-mail', { exact: true })
    .fill(`e2e-${account}@example.com`);
  await page.getByLabel('Wachtwoord', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Inloggen', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login(?:$|[?#])/);
  await expect(page.locator('.app-shell')).toBeVisible();
  expect(
    (await page.context().cookies()).some((cookie) => cookie.httpOnly),
  ).toBe(true);
}

async function screenshot(page: Page, name: string) {
  const output = process.env.WELD_E2E_SCREENSHOTS;
  if (!output) return;
  await mkdir(output, { recursive: true });
  await page.screenshot({
    path: join(output, `${name}.png`),
    fullPage: true,
    animations: 'disabled',
  });
}

test('real login, inspect, save, reopen and logout use the same PostgreSQL state', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await login(page, 'inspector');
  await expect(
    page.getByRole('heading', { name: 'Werkoverzicht', exact: true }),
  ).toBeVisible();
  await screenshot(page, 'real-dashboard-desktop');
  await page.goto(`/projecten/${PROJECT}/lassen/${WELD}/inspectie`);
  await expect(
    page.getByRole('heading', { name: 'Inspectie E2E-L001', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Conform', exact: true }).click();
  await page
    .getByRole('button', { name: 'Volgende controle', exact: true })
    .click();
  await page.getByRole('button', { name: 'Conform', exact: true }).click();
  await page
    .getByRole('textbox', { name: 'Algemene opmerkingen', exact: true })
    .fill('Echte browsertest: opslag en heropenen.');
  const saved = page.waitForResponse(
    (response) =>
      response.url().endsWith(`/welds/${WELD}/inspection`) &&
      response.request().method() === 'PUT',
  );
  await page
    .getByRole('button', { name: 'Tussentijds opslaan', exact: true })
    .click();
  const response = await saved;
  expect(response.status(), await response.text()).toBe(200);
  const payload = await response.json();
  expect(payload.revision).toBeTruthy();
  await expect(
    page.getByText('Opgeslagen versie', { exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole('textbox', { name: 'Algemene opmerkingen', exact: true }),
  ).toHaveValue('Echte browsertest: opslag en heropenen.');
  await screenshot(page, 'real-inspection-desktop');
  await page.setViewportSize({ width: 390, height: 844 });
  await screenshot(page, 'real-inspection-mobile');
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  const header = await page.locator('.topbar').boundingBox();
  const search = await page.locator('.topbar .search-shell').boundingBox();
  expect(
    header &&
      search &&
      search.y >= header.y &&
      search.y + search.height <= header.y + header.height,
  ).toBe(true);
  await page.goto('/logout');
  await expect(page).toHaveURL(/\/login(?:$|[?#])/);
  const me = await page.request.get(`${API}/auth/me`);
  expect(me.status()).toBe(401);
  expect(errors).toEqual([]);
});
