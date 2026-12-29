import { expect, type APIResponse, type Page, type Response } from '@playwright/test';
import { randomUUID } from 'node:crypto';

export const API = process.env.PLAYWRIGHT_API_URL || '';
export const fixtureId = (id: number) => `00000000-0000-4000-8000-${String(id).padStart(12, '0')}`;
export const loopback = (url: string) => Boolean(url) && ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(url).hostname);

export async function checked(response: APIResponse | Response) {
  expect(response.ok(), await response.text()).toBe(true);
  return response.json();
}

export function button(page: Page, name: string) {
  return page.getByRole('button', { name, exact: true });
}

export async function newProject(page: Page) {
  await page.goto('/login');
  await button(page, 'Inloggen met wachtwoord').click();
  await page.getByLabel('E-mail', { exact: true }).fill('e2e-admin@example.com');
  // Disposable account from seed_quality_e2e.py.
  await page.getByLabel('Wachtwoord', { exact: true }).fill('QualityOnly!2026');
  await button(page, 'Inloggen').click();
  await expect(page.locator('.app-shell')).toBeVisible();

  // Independent of the seeded project, the PERF- overview and their counters.
  await page.goto('/projecten/nieuw');
  await page.getByLabel('Projectnummer', { exact: true }).fill(`GREEN-${randomUUID().slice(0, 10)}`);
  await page.getByLabel('Projectnaam', { exact: true }).fill('Fictieve inspectievoorstellen');
  await page.getByLabel('Opdrachtgever', { exact: true }).fill('Fictieve opdrachtgever');
  await button(page, 'Verder naar uitgangspunten').click();
  await page.getByRole('combobox', { name: 'Uitvoeringsklasse', exact: true }).selectOption('EXC2');
  await page.getByRole('combobox', { name: 'Normsysteem', exact: true }).selectOption(fixtureId(400));
  await page.getByRole('combobox', { name: 'Normprofiel', exact: true }).selectOption(fixtureId(401));
  await page.getByRole('combobox', { name: 'Inspectietemplate', exact: true }).selectOption(fixtureId(402));
  await button(page, 'Opslaan en naar lassen').click();
  await expect(page).toHaveURL(/\/projecten\/[a-f0-9-]+\/lassen$/);
  return new URL(page.url()).pathname.split('/')[2];
}

export async function createWeld(page: Page, projectId: string, number: string) {
  const requestId = randomUUID();
  const weld = await checked(await page.request.post(`${API}/projects/${projectId}/welds`, {
    headers: { 'Idempotency-Key': requestId },
    data: {
      client_request_id: requestId, weld_no: number, execution_class: 'EXC2',
      template_id: fixtureId(402), status: 'niet_gecontroleerd',
    },
  }));
  const endpoint = `${API}/projects/${projectId}/welds/${weld.id}/inspection`;
  const route = `/projecten/${projectId}/lassen/${weld.id}/inspectie`;
  const read = async () => checked(await page.request.get(endpoint));
  return { route, read, endpoint, weldId: weld.id };
}
