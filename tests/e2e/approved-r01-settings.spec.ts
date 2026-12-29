import { expect, test, type Page } from '@playwright/test';

const API = process.env.PLAYWRIGHT_API_URL || '';
const CUSTOMER = '00000000-0000-4000-8000-000000000100';

test.beforeAll(() => {
  if (
    process.env.WELD_E2E_ALLOW_MUTATIONS !== '1' ||
    !/^http:\/\/(127\.0\.0\.1|localhost):\d+\/api\/v1$/.test(API)
  )
    throw new Error('Use only the isolated PostgreSQL E2E fixture.');
});

async function login(page: Page, account = 'admin') {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Inloggen met wachtwoord', exact: true }).click();
  await page
    .getByRole('textbox', { name: 'E-mail', exact: true })
    .fill(`e2e-${account}@example.com`);
  await page.getByLabel('Wachtwoord', { exact: true }).fill('QualityOnly!2026');
  await page.getByRole('button', { name: 'Inloggen', exact: true }).click();
  await expect(page.locator('.app-shell')).toBeVisible();
}

test('organisation data persists and is the same company profile in superadmin', async ({
  page,
}) => {
  await login(page);
  await page.goto('/settings-v2?tab=organisatie');
  await page
    .getByRole('textbox', { name: 'Bedrijfsnaam', exact: true })
    .fill('E2E Testbedrijf');
  await page
    .getByRole('textbox', { name: 'Contactpersoon', exact: true })
    .fill('E2E Gemeenschappelijk profiel');
  await page
    .getByRole('textbox', { name: 'E-mailadres voor facturen', exact: true })
    .fill('e2e-billing@example.com');
  await page
    .getByRole('textbox', { name: 'Adres', exact: true })
    .fill('Teststraat 1');
  await page
    .getByRole('textbox', { name: 'Postcode', exact: true })
    .fill('1234 AB');
  await page
    .getByRole('textbox', { name: 'Plaats', exact: true })
    .fill('Testplaats');
  await page.getByRole('textbox', { name: 'Land', exact: true }).fill('NL');
  const saved = page.waitForResponse(
    (response) =>
      response.url().endsWith('/settings/company') &&
      response.request().method() === 'PUT',
  );
  await page
    .getByRole('button', { name: 'Wijzigingen opslaan', exact: true })
    .click();
  const response = await saved;
  expect(response.ok(), await response.text()).toBe(true);
  await page.reload();
  await expect(
    page.getByRole('textbox', { name: 'Contactpersoon', exact: true }),
  ).toHaveValue('E2E Gemeenschappelijk profiel');
  await expect(
    page.getByRole('textbox', {
      name: 'E-mailadres voor facturen',
      exact: true,
    }),
  ).toHaveValue('e2e-billing@example.com');
  await page.goto('/logout');
  await expect(page).toHaveURL(/\/login$/);
  await login(page, 'platform');
  await page.goto(`/superadmin/tenant/${CUSTOMER}/profile?tab=company`);
  await expect(
    page.getByRole('textbox', { name: 'Contactpersoon', exact: true }),
  ).toHaveValue('E2E Gemeenschappelijk profiel');
  await page.getByText('Factuurgegevens', { exact: true }).click();
  await expect(
    page.getByRole('textbox', { name: 'Factuuradres e-mail', exact: true }),
  ).toHaveValue('e2e-billing@example.com');
  await expect(
    page.getByRole('textbox', { name: 'Adres', exact: true }),
  ).toHaveValue('Teststraat 1');
});

test('material create/edit/reopen/delete keeps the confirmed entity identity', async ({
  page,
}) => {
  await login(page);
  await page.goto('/settings-v2?section=materials');
  const code = `E2E-MAT-${Date.now()}`;
  await page.getByRole('button', { name: 'Toevoegen', exact: true }).click();
  const modal = page.getByRole('dialog', {
    name: 'Materialen toevoegen',
    exact: true,
  });
  await modal.getByRole('textbox', { name: 'Code', exact: true }).fill(code);
  await modal
    .getByRole('textbox', { name: 'Naam', exact: true })
    .fill('E2E nieuw materiaal');
  const created = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/api/v1/settings/materials' &&
      response.request().method() === 'POST',
  );
  await modal.getByRole('button', { name: 'Opslaan', exact: true }).click();
  const response = await created;
  expect(response.ok(), await response.text()).toBe(true);
  await expect(modal).toHaveCount(0);
  await page.reload();
  const row = page.getByRole('row').filter({ hasText: code });
  await row.getByRole('button', { name: 'Wijzigen', exact: true }).click();
  const editor = page.getByRole('dialog', {
    name: 'Materialen wijzigen',
    exact: true,
  });
  await editor
    .getByRole('textbox', { name: 'Naam', exact: true })
    .fill('E2E bijgewerkt materiaal');
  await editor.getByRole('button', { name: 'Opslaan', exact: true }).click();
  await expect(editor).toHaveCount(0);
  await page.reload();
  await expect(row).toContainText('E2E bijgewerkt materiaal');
  await row.getByRole('button', { name: 'Verwijderen', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Item verwijderen', exact: true })
    .getByRole('button', { name: 'Verwijderen', exact: true })
    .click();
  await expect(row).toHaveCount(0);
});

test('global template remains locked while a tenant copy can be changed and removed', async ({
  page,
}) => {
  await login(page);
  await page.goto('/instellingen/templates');
  const source = page.getByRole('row').filter({ hasText: 'E2E_VT' });
  await expect(
    source.getByRole('button', { name: 'Wijzigen', exact: true }),
  ).toHaveCount(0);
  await source.getByRole('button', { name: 'Kopiëren', exact: true }).click();
  const editor = page.getByRole('dialog', {
    name: 'Inspectietemplate wijzigen',
    exact: true,
  });
  await expect(editor).toBeVisible();
  const name = `E2E tenantkopie ${Date.now()}`;
  await editor.getByRole('textbox', { name: 'Naam', exact: true }).fill(name);
  await editor.getByRole('button', { name: 'Opslaan', exact: true }).click();
  await expect(editor).toHaveCount(0);
  await page.reload();
  const copy = page.getByRole('row').filter({ hasText: name });
  await expect(copy).toBeVisible();
  await expect(
    copy.getByRole('button', { name: 'Wijzigen', exact: true }),
  ).toBeEnabled();
  await copy
    .getByRole('button', { name: `Verwijder ${name}`, exact: true })
    .click();
  await page
    .getByRole('dialog', { name: 'Template verwijderen', exact: true })
    .getByRole('button', { name: 'Verwijderen', exact: true })
    .click();
  await expect(copy).toHaveCount(0);
  await expect(source).toBeVisible();
});
