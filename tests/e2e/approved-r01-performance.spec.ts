import { expect, test, type APIResponse } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { normalizeInspectionResult } from '../../src/features/welds/inspectionEvidence';

const API = process.env.PLAYWRIGHT_API_URL || '';
const loopback = (url: string) =>
  ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(url).hostname);
const labels: Record<string, string> = {
  draft: 'Concept',
  in_review: 'In beoordeling',
  changes_requested: 'Aanvulling nodig',
  approved: 'Beoordeeld',
  released: 'Vrijgegeven',
};

async function checkedJson(response: APIResponse) {
  expect(response.ok(), await response.text()).toBe(true);
  return response.json();
}

test('twenty project summaries match real persisted evidence with one overview GET', async ({ page }, testInfo) => {
  test.skip(
    process.env.WELD_E2E_OVERVIEW_FIXTURE !== '1',
    'Requires the explicit disposable API helper --overview-fixture option.',
  );
  if (
    process.env.WELD_E2E_ALLOW_MUTATIONS !== '1' || !API || !loopback(API) ||
    !loopback(process.env.PLAYWRIGHT_BASE_URL || '')
  ) {
    throw new Error('Only explicit disposable loopback API/PostgreSQL services may run this fixture.');
  }
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/login');
  await page.getByRole('button', { name: 'Inloggen met wachtwoord', exact: true }).click();
  await page.getByLabel('E-mail', { exact: true }).fill('e2e-admin@example.com');
  // This account exists only in the dedicated empty quality-test database.
  await page.getByLabel('Wachtwoord', { exact: true }).fill('QualityOnly!2026');
  await page.getByRole('button', { name: 'Inloggen', exact: true }).click();
  await expect(page.locator('.app-shell')).toBeVisible();

  // Independent canonical detail reads happen before the browser measurement.
  // Nothing is fulfilled, mocked, or added to the application's React Query cache.
  const list = await checkedJson(await page.request.get(`${API}/projects?search=PERF-&limit=20&page=1&include_summary=true`));
  expect(list.items).toHaveLength(20);
  for (const project of list.items) {
    const raw = await checkedJson(await page.request.get(`${API}/projects/${project.id}/welds?page=1&limit=100`));
    const welds = (Array.isArray(raw) ? raw : raw.items) as Record<string, unknown>[];
    const outcomes = welds.map((weld) => normalizeInspectionResult(
      weld.inspection_status ?? weld.overall_status ?? weld.overall_result ?? weld.result ?? weld.status,
    ));
    const expected = {
      total: welds.length,
      assessed: outcomes.filter((value) => ['conform', 'not_conform', 'not_applicable'].includes(value)).length,
      rejected: outcomes.filter((value) => value === 'not_conform').length,
    };
    expect(expected).toEqual({ total: 25, assessed: 13, rejected: 6 });
    expect(project.summary.inspections).toEqual(expected);
    const review = await checkedJson(await page.request.get(`${API}/projects/${project.id}/ce/review`));
    expect(project.summary.dossier.status).toBe(review.status);
    expect(project.summary.dossier.revision).toBe(review.revision);
    expect(labels[review.status]).toBeTruthy();
  }

  const requests: string[] = [];
  const bodies: Promise<{ path: string; bytes: number }>[] = [];
  page.on('request', (request) => {
    if (request.method() === 'GET' && request.url().startsWith(`${API}/projects`)) {
      requests.push(request.url());
    }
  });
  page.on('response', (response) => {
    if (response.request().method() === 'GET' && response.url().startsWith(`${API}/`)) {
      bodies.push(response.body().then((body) => ({
        path: new URL(response.url()).pathname + new URL(response.url()).search,
        bytes: body.byteLength,
      })));
    }
  });
  const started = performance.now();
  // Isolate the explicit performance fixture from projects created by earlier workflow tests.
  await page.goto('/projecten?q=PERF-');
  const rows = page.locator('.project-list-table tbody tr');
  await expect(rows).toHaveCount(20);
  await expect(page.locator('.project-list-table .wi-count').filter({ hasText: /^13 \/ 25$/ })).toHaveCount(20);
  await expect(page.locator('.project-list-table .badge').filter({ hasText: 'Laden…' })).toHaveCount(0);
  const readyMs = Number((performance.now() - started).toFixed(2));
  for (const project of list.items) {
    const row = rows.filter({ has: page.locator(`a[href="/projecten/${project.id}/overzicht"]`) });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText('6 afwijking(en)');
    await expect(row.locator('.badge')).toHaveText(labels[project.summary.dossier.status]);
  }
  expect(requests).toHaveLength(1);
  expect(new URL(requests[0]).searchParams.get('include_summary')).toBe('true');
  const responses = await Promise.all(bodies);
  const output = {
    mode: 'real disposable loopback API + PostgreSQL + cookie login; synthetic persisted fixture, not production',
    fixture: { projects: 20, welds_per_project: 25, checks_per_inspection: 4 },
    ready_ms: readyMs,
    project_get_requests: requests.length,
    api_json_bytes: responses.reduce((sum, response) => sum + response.bytes, 0),
    canonical_detail_parity: 'all twenty counts, dossier states and source revisions match',
    requests: requests.map((url) => new URL(url).pathname + new URL(url).search),
    responses,
  };
  await testInfo.attach('real-project-overview-performance.json', {
    body: JSON.stringify(output, null, 2), contentType: 'application/json',
  });
  const screenshots = process.env.WELD_E2E_SCREENSHOTS;
  if (screenshots) {
    await mkdir(screenshots, { recursive: true });
    await writeFile(join(screenshots, 'real-project-overview-performance.json'), JSON.stringify(output, null, 2));
    await page.screenshot({ path: join(screenshots, 'real-project-overview-desktop.png'), fullPage: true, animations: 'disabled' });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('.project-list-cards .wi-count').filter({ hasText: /^13 \/ 25$/ })).toHaveCount(20);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  expect(requests).toHaveLength(1);
  if (screenshots) {
    await page.screenshot({ path: join(screenshots, 'real-project-overview-mobile.png'), fullPage: true, animations: 'disabled' });
  }
  expect(errors).toEqual([]);
});
