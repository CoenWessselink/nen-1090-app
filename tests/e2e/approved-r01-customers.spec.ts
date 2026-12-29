import { expect, test, type Page } from '@playwright/test';

const API = process.env.PLAYWRIGHT_API_URL || '';
const CUSTOMER = '00000000-0000-4000-8000-000000000100';
const PASSWORD = 'QualityOnly!2026';

test.beforeAll(() => {
  if (
    process.env.WELD_E2E_ALLOW_MUTATIONS !== '1' ||
    !/^http:\/\/(127\.0\.0\.1|localhost):\d+\/api\/v1$/.test(API)
  ) {
    throw new Error('Use only the explicit local PostgreSQL E2E fixture.');
  }
});

async function login(page: Page) {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Inloggen met wachtwoord', exact: true }).click();
  await page
    .getByRole('textbox', { name: 'E-mail', exact: true })
    .fill('e2e-platform@example.com');
  await page.getByLabel('Wachtwoord', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Inloggen', exact: true }).click();
  await expect(page.locator('.app-shell')).toBeVisible();
}

test('create customer, preserve profile, activate invited admin without sending mail', async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  await login(page);
  const suffix = Date.now().toString();
  const company = `E2E Bouwbedrijf ${suffix}`;
  const email = `e2e-new-${suffix}@example.com`;
  const writes: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().includes('/invitations/'))
      writes.push(request.url());
  });
  await page.goto('/superadmin/klanten');
  await page.getByRole('button', { name: 'Nieuwe klant', exact: true }).click();
  let modal = page.getByRole('dialog');
  await modal
    .getByRole('textbox', { name: 'Bedrijfsnaam', exact: true })
    .fill(company);
  await modal
    .getByRole('textbox', {
      name: 'Contactpersoon / eerste beheerder',
      exact: true,
    })
    .fill('E2E Nieuwe beheerder');
  await modal
    .getByRole('textbox', { name: 'E-mailadres beheerder', exact: true })
    .fill(email);
  await modal.getByRole('button', { name: 'Verder', exact: true }).click();
  const plan = modal.getByRole('combobox', { name: 'Abonnement', exact: true });
  await expect(plan.locator('option')).not.toHaveCount(1);
  await plan.selectOption({ index: 1 });
  await modal.getByRole('button', { name: 'Verder', exact: true }).click();
  await modal
    .getByRole('textbox', { name: 'Reden', exact: true })
    .fill('E2E: gecontroleerde klantaanmaak in lege testdatabase.');
  await expect(modal.getByRole('checkbox')).not.toBeChecked();
  const created = page.waitForResponse(
    (response) =>
      response.url().endsWith('/superadmin/customers') &&
      response.request().method() === 'POST',
  );
  await modal
    .getByRole('button', { name: 'Klant aanmaken', exact: true })
    .click();
  const response = await created;
  expect(response.status(), await response.text()).toBe(201);
  const result = await response.json();
  const customerId: string = result.customer.id;
  expect(result.users[0].is_active).toBe(false);
  expect(result.users[0].role).toBe('tenant_admin');
  expect(writes).toEqual([]);
  await modal
    .getByRole('button', { name: 'Open klantdossier', exact: true })
    .click();
  await expect(
    page.getByRole('heading', { name: company, exact: true }),
  ).toBeVisible();
  await page.goto(`/superadmin/tenant/${customerId}/profile?tab=company`);
  await page
    .getByRole('textbox', { name: 'Handelsnaam', exact: true })
    .fill('E2E Werknaam');
  await page
    .getByRole('textbox', { name: 'Reden', exact: true })
    .fill('E2E: bedrijfsgegevens opslaan en heropenen.');
  await page.getByRole('button', { name: 'Gebruikers', exact: true }).click();
  const leaveDialog = page.getByRole('dialog', { name: 'Niet-opgeslagen bedrijfsgegevens' });
  await expect(leaveDialog).toBeVisible();
  await leaveDialog.getByRole('button', { name: 'Verder bewerken' }).click();
  await expect(page.getByRole('textbox', { name: 'Handelsnaam', exact: true })).toHaveValue('E2E Werknaam');

  // A second authenticated tab changes both the same field and an unrelated
  // field. The first operator must resolve the conflict without reverting it.
  const colleague = await page.context().newPage();
  await colleague.goto(`/superadmin/tenant/${customerId}/profile?tab=company`);
  await colleague.getByRole('textbox', { name: 'Handelsnaam', exact: true }).fill('E2E Collega werknaam');
  await colleague.getByText('Factuurgegevens', { exact: true }).click();
  await colleague.getByRole('textbox', { name: 'Plaats', exact: true }).fill('Hengelo');
  await colleague.getByRole('textbox', { name: 'Reden', exact: true }).fill('E2E: gelijktijdige wijziging door collega.');
  await colleague.getByRole('button', { name: 'Gegevens opslaan', exact: true }).click();
  await expect(colleague.getByText('Bedrijfsgegevens opgeslagen.', { exact: true })).toBeVisible();
  await colleague.close();

  const rejected = page.waitForResponse((response) =>
    response.url().endsWith(`/customers/${customerId}/profile`) && response.request().method() === 'PATCH');
  await page.getByRole('button', { name: 'Gegevens opslaan', exact: true }).click();
  expect((await rejected).status()).toBe(409);
  await page.getByRole('button', { name: 'Actuele gegevens ophalen en vergelijken' }).click();
  const compare = page.getByRole('button', { name: 'Vergelijking gecontroleerd' });
  await expect(compare).toBeDisabled();
  await page.getByLabel('Te bewaren waarde voor Handelsnaam').selectOption('local');
  await compare.click();
  await expect(page.getByRole('textbox', { name: 'Handelsnaam', exact: true })).toHaveValue('E2E Werknaam');
  await page.getByText('Factuurgegevens', { exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Plaats', exact: true })).toHaveValue('Hengelo');
  const profileSaved = page.waitForResponse(
    (response) =>
      response.url().endsWith(`/customers/${customerId}/profile`) &&
      response.request().method() === 'PATCH',
  );
  await page
    .getByRole('button', { name: 'Gegevens opslaan', exact: true })
    .click();
  expect((await profileSaved).status()).toBe(200);
  await page.reload();
  await expect(
    page.getByRole('textbox', { name: 'Handelsnaam', exact: true }),
  ).toHaveValue('E2E Werknaam');
  await page.getByText('Factuurgegevens', { exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Plaats', exact: true })).toHaveValue('Hengelo');
  await page.goto(`/superadmin/tenant/${customerId}/profile?tab=users`);
  await page.getByText('Acties', { exact: true }).click();
  await page
    .getByRole('button', { name: 'Activatielink maken', exact: true })
    .click();
  modal = page.getByRole('dialog');
  await modal
    .getByRole('textbox', { name: 'Reden', exact: true })
    .fill('E2E: uitgenodigd account activeren zonder mailverzending.');
  await modal
    .getByRole('button', { name: 'Activatielink maken', exact: true })
    .click();
  const linkField = modal.getByRole('textbox', {
    name: 'Activatielink',
    exact: true,
  });
  await expect(linkField).toHaveValue(/token=/);
  const activationUrl = await linkField.inputValue();
  expect(new URL(activationUrl).hostname).toBe('127.0.0.1');
  const invited = await browser.newPage();
  try {
    await invited.goto(activationUrl);
    await invited
      .getByLabel('Nieuw wachtwoord', { exact: true })
      .fill(PASSWORD);
    await invited
      .getByLabel('Bevestig nieuw wachtwoord', { exact: true })
      .fill(PASSWORD);
    await invited
      .getByRole('button', { name: 'Account activeren', exact: true })
      .click();
    await expect(
      invited.getByText('Je account is geactiveerd. Je kunt nu inloggen.', {
        exact: true,
      }),
    ).toBeVisible();
    await invited
      .getByRole('link', { name: 'Naar inloggen', exact: true })
      .click();
    await invited.getByRole('button', { name: 'Inloggen met wachtwoord', exact: true }).click();
    await invited
      .getByRole('textbox', { name: 'E-mail', exact: true })
      .fill(email);
    await invited.getByLabel('Wachtwoord', { exact: true }).fill(PASSWORD);
    await invited
      .getByRole('button', { name: 'Inloggen', exact: true })
      .click();
    await expect(invited.locator('.app-shell')).toBeVisible();
    const me = await invited.request.get(`${API}/auth/me`);
    const identity = await me.json();
    expect(identity.tenant_id).toBe(customerId);
    expect(identity.role).toBe('tenant_admin');
    await invited.goto(new URL('/superadmin/klanten', activationUrl).href);
    await expect(
      invited.getByRole('heading', {
        name: 'Je hebt geen toegang tot dit onderdeel',
        exact: true,
      }),
    ).toBeVisible();
  } finally {
    await invited.close();
  }
  expect(writes).toEqual([]);
});

test('support preserves the platform identity, scopes reads and blocks writes', async ({
  page,
}) => {
  const supportErrors: string[] = [];
  page.on('response', (response) => {
    if (
      response.request().headers()['x-support-session'] &&
      response.status() >= 400
    ) {
      supportErrors.push(
        `${response.status()} ${new URL(response.url()).pathname}`,
      );
    }
  });
  await login(page);
  await page.goto(`/superadmin/tenant/${CUSTOMER}/profile?tab=support`);
  await page
    .getByRole('textbox', { name: 'Reden', exact: true })
    .fill('E2E: tijdelijke ondersteuning met alleen leestoegang.');
  const started = page.waitForResponse(
    (response) =>
      response.url().endsWith(`/customers/${CUSTOMER}/support-sessions`) &&
      response.request().method() === 'POST',
  );
  await page
    .getByRole('button', { name: 'Ondersteuning starten', exact: true })
    .click();
  const response = await started;
  expect(response.status(), await response.text()).toBe(201);
  const session = (await response.json()).session;
  await expect(
    page.getByRole('complementary', { name: 'Meekijksessie', exact: true }),
  ).toContainText('E2E Testbedrijf');
  await expect(page.getByText(/Alleen lezen ·/)).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Nieuw project', exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('textbox', {
      name: 'Zoek projecten, lassen en documenten',
      exact: true,
    }),
  ).toHaveCount(0);
  const projects = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/api/v1/projects' &&
      response.request().method() === 'GET',
  );
  await page
    .locator('.sidebar')
    .getByRole('link', { name: 'Projecten', exact: true })
    .click();
  const customerProjects = await projects;
  expect(customerProjects.request().headers()['x-support-session']).toBe(
    session.id,
  );
  expect(customerProjects.status(), await customerProjects.text()).toBe(200);
  // The optional performance fixture adds twenty newer projects, so the fixed
  // customer project need not be on the first page. Find it through the real UI.
  const projectName = 'Kwaliteitsdossier proefproject';
  const projectId = '00000000-0000-4000-8000-000000000200';
  const matchingProjects = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      url.pathname === '/api/v1/projects' &&
      url.searchParams.get('search') === projectName &&
      response.request().method() === 'GET'
    );
  });
  await page.getByRole('combobox', { name: 'Zoeken', exact: true }).fill(projectName);
  const matchingResponse = await matchingProjects;
  expect(matchingResponse.request().headers()['x-support-session']).toBe(
    session.id,
  );
  expect(matchingResponse.status(), await matchingResponse.text()).toBe(200);
  const matchingBody = await matchingResponse.json();
  expect(matchingBody.total).toBe(1);
  expect(matchingBody.items).toEqual([
    expect.objectContaining({ id: projectId, name: projectName }),
  ]);
  await expect(
    page.locator(`.project-list-table a[href="/projecten/${projectId}/overzicht"]`),
  ).toContainText(projectName);
  const blocked = await page.request.post(`${API}/projects`, {
    headers: { 'X-Support-Session': session.id },
    data: { name: 'MUST NOT BE CREATED', code: 'BLOCKED' },
  });
  expect(blocked.status()).toBe(403);
  const me = await page.request.get(`${API}/auth/me`);
  expect((await me.json()).email).toBe('e2e-platform@example.com');
  await page
    .getByRole('button', { name: 'Meekijken stoppen', exact: true })
    .click();
  await expect(page).toHaveURL(
    new RegExp(`/superadmin/tenant/${CUSTOMER}/profile\\?tab=support$`),
  );
  await expect(
    page.getByRole('complementary', { name: 'Meekijksessie', exact: true }),
  ).toHaveCount(0);
  const ended = await page.request.get(`${API}/projects`, {
    headers: { 'X-Support-Session': session.id },
  });
  expect(ended.status()).toBe(401);
  expect((await ended.json()).detail.code).toBe('SUPPORT_SESSION_ENDED');
  const platformAgain = await page.request.get(`${API}/auth/me`);
  expect(platformAgain.status()).toBe(200);
  expect((await platformAgain.json()).email).toBe('e2e-platform@example.com');
  expect(supportErrors).toEqual([]);
});
