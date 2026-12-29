import { expect, test, type Page } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const PROJECT = '00000000-0000-4000-8000-000000000200';
const CUSTOMER = '00000000-0000-4000-8000-000000000100';
const API = process.env.PLAYWRIGHT_API_URL || '';

test.beforeAll(() => {
  if (
    process.env.WELD_E2E_ALLOW_MUTATIONS !== '1' ||
    !/^http:\/\/(127\.0\.0\.1|localhost):\d+\/api\/v1$/.test(API)
  ) {
    throw new Error('Use the explicit, isolated PostgreSQL E2E fixture.');
  }
});

async function login(page: Page, role: 'admin' | 'platform') {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Inloggen met wachtwoord', exact: true }).click();
  await page
    .getByRole('textbox', { name: 'E-mail', exact: true })
    .fill(`e2e-${role}@example.com`);
  await page.getByLabel('Wachtwoord', { exact: true }).fill('QualityOnly!2026');
  await page.getByRole('button', { name: 'Inloggen', exact: true }).click();
  await expect(page.locator('.app-shell')).toBeVisible();
}

async function visit(
  page: Page,
  targets: Array<[string, string]>,
  prefix: string,
) {
  const errors: string[] = [];
  const responses: string[] = [];
  const results: Array<Record<string, unknown>> = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('response', (response) => {
    if (response.url().startsWith(API) && response.status() >= 400)
      responses.push(
        `${response.status()} ${response.request().method()} ${response.url().replace(API, '')}`,
      );
  });
  const output = process.env.WELD_E2E_SCREENSHOTS;
  if (output) await mkdir(output, { recursive: true });
  for (const [path, heading] of targets) {
    await page.goto(path);
    await expect(
      page.getByRole('heading', { name: heading, exact: true }).first(),
      path,
    ).toBeVisible();
    await page.waitForLoadState('networkidle');
    const alerts = await page.locator('[role=alert]').allTextContents();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    );
    results.push({ path, heading, alerts, overflow });
    expect(overflow, path).toBe(false);
    expect(alerts.map((alert) => alert.trim()).filter(Boolean), path).toEqual(
      [],
    );
    if (output)
      await page.screenshot({
        path: join(
          output,
          `${prefix}-${results.length.toString().padStart(2, '0')}.png`,
        ),
        fullPage: true,
        animations: 'disabled',
      });
  }
  if (output)
    await writeFile(
      join(output, `${prefix}.json`),
      JSON.stringify(
        {
          kind: 'Real HTTP API and isolated PostgreSQL fixture',
          errors,
          responses,
          results,
        },
        null,
        2,
      ),
    );
  expect(errors).toEqual([]);
  expect(responses).toEqual([]);
}

test('all tenant settings and project surfaces read the real API without hidden failures', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await login(page, 'admin');
  await visit(
    page,
    [
      ['/dashboard', 'Werkoverzicht'],
      ['/projecten', 'Projecten'],
      [
        `/projecten/${PROJECT}/overzicht`,
        'E2E-001 · Kwaliteitsdossier proefproject',
      ],
      [`/projecten/${PROJECT}/lassen`, 'Lassen controleren'],
      [`/projecten/${PROJECT}/documenten`, 'Documenten'],
      [`/projecten/${PROJECT}/ce-v2`, 'Rapportage'],
      [`/projecten/${PROJECT}/ce-v2?tab=review`, 'Controle vóór vrijgave'],
      [`/projecten/${PROJECT}/historie`, 'Projecthistorie'],
      ['/rapportage', 'Rapportarchief'],
      ['/settings-v2', 'Instellingen'],
      ['/settings-v2?section=materials', 'Instellingen'],
      ['/settings-v2?section=welders', 'Instellingen'],
      ['/settings-v2?section=weld-coordinators', 'Instellingen'],
      ['/settings-v2?tab=organisatie', 'Instellingen'],
      ['/instellingen/templates', 'Inspectietemplates'],
      ['/instellingen/normeringen?tab=systems', 'Normeringen'],
      ['/instellingen/normeringen?tab=standards', 'Normeringen'],
      ['/instellingen/normeringen?tab=profiles', 'Normeringen'],
      ['/instellingen/normeringen?tab=templates', 'Normeringen'],
      ['/billing', 'Abonnement en facturen'],
      ['/help', 'Help & ondersteuning'],
    ],
    'real-tenant-surface',
  );
  await page.goto('/projecten?status=concept&view=table');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('.project-list-cards')).toBeVisible();
  await expect(page.getByRole('table')).toHaveCount(0);
  await page.waitForLoadState('networkidle');
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
  ).toBe(false);
  if (process.env.WELD_E2E_SCREENSHOTS) {
    await page.screenshot({
      path: join(process.env.WELD_E2E_SCREENSHOTS, 'real-projects-mobile.png'),
      fullPage: true,
      animations: 'disabled',
    });
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/superadmin/klanten');
  await expect(
    page.getByRole('heading', {
      name: 'Je hebt geen toegang tot dit onderdeel',
      exact: true,
    }),
  ).toBeVisible();
});

test('platform surfaces share one customer dossier and preserve customer context', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await login(page, 'platform');
  await visit(
    page,
    [
      ['/superadmin', 'Platformoverzicht'],
      ['/superadmin/klanten', 'Klanten'],
      ...[
        'overview',
        'users',
        'subscription',
        'invoices',
        'usage',
        'features',
        'history',
        'company',
        'projects',
        'mail',
        'support',
      ].map(
        (tab) =>
          [
            `/superadmin/tenant/${CUSTOMER}/profile?tab=${tab}`,
            'E2E Testbedrijf',
          ] as [string, string],
      ),
      ['/superadmin/invoices', 'Facturatie'],
      ['/superadmin/control-center', 'Platformstatus'],
    ],
    'real-platform-surface',
  );
});
