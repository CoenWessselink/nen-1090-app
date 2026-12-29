import { expect, test, type Page } from '@playwright/test';
import { legalFixture } from '../fixtures/legal';

// Production SPA on loopback. Account/payment API responses are deliberately
// simulated; real database activation and reset are verified in the API suite.
const tenantId = 'c41b1ed3-1d5e-4411-a769-89e70e22bc46';
const companyName = 'Opslaan <Klant & Partner> BV';
const legal = legalFixture();
type Language = 'nl' | 'en' | 'de';
const words = {
  nl: { login: 'Inloggen', billing: 'Abonnement en facturen', company: 'Bedrijfsnaam', required: 'Vul dit veld in.' },
  en: { login: 'Sign in', billing: 'Subscription and invoices', company: 'Company name', required: 'Please fill in this field.' },
  de: { login: 'Anmelden', billing: 'Abonnement und Rechnungen', company: 'Unternehmensname', required: 'Bitte füllen Sie dieses Feld aus.' },
};
async function fixture(page: Page, initialSession = false) {
  let signedIn = initialSession;
  const requests: Array<{ path: string; body: Record<string, unknown> }> = [];
  await page.route('**/api/v1/**', async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() === 'POST' || request.method() === 'PUT') requests.push({ path, body: request.postDataJSON() });
    const user = { email: 'language@example.test', name: 'WeldInspect taalcontrole', role: 'tenant_admin', tenant_id: tenantId, tenant: companyName };
    if (path.endsWith('/auth/login')) { signedIn = true; return route.fulfill({ json: { access_token: 'fixture-only-not-a-real-token', user } }); }
    if (path.endsWith('/auth/me')) return route.fulfill({ status: signedIn ? 200 : 401, json: signedIn ? user : { detail: 'Not authenticated' } });
    if (path.endsWith('/auth/refresh')) return route.fulfill({ status: 401, json: { detail: 'Not authenticated' } });
    if (/\/auth\/(forgot-password|activate|reset-password)$/.test(path)) return route.fulfill({ json: { ok: true, message: 'Fixture response' } });
    if (!signedIn) return route.fulfill({ status: 401, json: { detail: 'Not authenticated' } });
    if (path.endsWith('/billing/current')) return route.fulfill({ json: { ok: true, tenant_id: tenantId, tenant_name: companyName, tenant_status: 'trial', access_mode: 'full_access', revision: 1, users_count: 1, subscription: { plan_code: 'professional', plan_name: 'Professional', status: 'trial', seats: 1, amount_cents: null, currency: 'EUR', billing_cycle: 'monthly', current_period_start: null, current_period_end: null, trial_ends_at: null, provider_subscription_id: null, revision: 1 } } });
    if (path.endsWith('/billing/customer/plans')) return route.fulfill({ json: { ok: true, plans: [{ billing_cycle: 'monthly', unit_amount_cents: 4876, pricing_source: 'configured' }, { billing_cycle: 'yearly', unit_amount_cents: 49000, pricing_source: 'configured' }], terms_url: legal.documents[0].url, checkout_configured: true, revision: 1, legal } });
    if (path.endsWith('/billing/preview')) {
      const body = request.postDataJSON(); const net = body.billing_cycle === 'yearly' ? 49000 : 4876; const vat = body.billing_cycle === 'yearly' ? 10290 : 1024;
      return route.fulfill({ json: { ok: true, seats: body.seats, billing_cycle: body.billing_cycle, plan_code: 'professional', plan_name: 'Professional', unit_amount_cents: net, subtotal_cents: net * body.seats, vat_percent: 21, vat_cents: vat * body.seats, total_cents: (net + vat) * body.seats, currency: 'EUR', pricing_source: 'configured', revision: 1, legal } });
    }
    if (path.endsWith('/billing/payment-methods')) return route.fulfill({ json: { ok: true, provider_mode: 'test', available: true, methods: [{ id: 'ideal', name: 'iDEAL | Wero', image: null, recurring_method: 'directdebit' }], recurring_methods: [{ id: 'directdebit', name: 'SEPA-incasso', image: null }], message: null } });
    if (path.endsWith('/billing/checkout/trial-upgrade')) return route.fulfill({ status: 502, json: { detail: { code: 'PROVIDER_RESPONSE_UNCONFIRMED', message: 'De reactie van de betaalprovider is niet bevestigd. Controleer dit betaalverzoek voordat u opnieuw begint.' } } });
    if (path.endsWith('/settings/company')) return route.fulfill({ json: { ok: true, tenant_id: tenantId, company_name: companyName, revision: 1, contact_person: 'Voorbeeldbeheerder', address_line_1: 'Voorbeeldstraat 10', postal_code: '1234 AB', city: 'Voorbeeldstad', country: 'Nederland', email: 'language@example.test', profile_conflicts: [] } });
    if (path.endsWith('/team/users')) return route.fulfill({ json: { ok: true, users: [{ tenant_user_id: 'membership-fixture', user_id: 'user-fixture', email: 'language@example.test', name: 'Voorbeeldbeheerder', role: 'tenant_admin', status: 'active', created_at: '2026-12-01T10:00:00Z' }] } });
    return route.fulfill({ status: 501, json: { detail: 'Gegevens zijn tijdelijk niet beschikbaar.' } });
  });
  return requests;
}
const selector = (page: Page) => page.locator('.wip-language-select select').first();
async function login(page: Page) {
  await page.locator('input[name=email]').fill('language@example.test');
  await page.locator('input[name=password]').fill('Fixture-Password-123!');
  await page.locator('form button[type=submit]').click();
}
const authLabels = {
  "nl": {
    "heading": "Inloggen bij WeldInspectPro",
    "mail": "Inloggen met wachtwoord"
  },
  "de": {
    "heading": "Bei WeldInspectPro anmelden",
    "mail": "Mit Passwort anmelden"
  },
  "en": {
    "heading": "Log in to WeldInspectPro",
    "mail": "Sign in with password"
  }
};
test.beforeEach(({ baseURL }) => {
  if (!baseURL || !['127.0.0.1', 'localhost'].includes(new URL(baseURL).hostname)) throw new Error('Language fixtures require loopback.');
});
for (const language of ['nl', 'de', 'en'] as const) {
  test(`${language}: login, native validation, live switch and checkout intent`, async ({ page }) => {
    await fixture(page);
    const target = '/billing?billing_cycle=yearly&seats=3';
    await page.goto('/login?next=' + encodeURIComponent(target) + '&lang=' + language);
    await expect(page.getByRole('heading', { name: authLabels[language].heading, exact: true })).toBeVisible();
    await page.getByRole('button', { name: authLabels[language].mail, exact: true }).click();
    await expect(page.locator('form button[type=submit]')).toHaveText(words[language].login);
    await page.locator('form button[type=submit]').click();
    await expect.poll(() => page.locator('input[name=email]').evaluate((node: HTMLInputElement) => node.validationMessage)).toBe(words[language].required);
    await page.locator('input[name=email]').fill('language@example.test');
    await page.locator('input[name=password]').fill('Fixture-Password-123!');
    const nextLanguage: Language = language === 'nl' ? 'de' : language === 'de' ? 'en' : 'nl';
    await selector(page).selectOption(nextLanguage);
    await expect(page.locator('html')).toHaveAttribute('lang', nextLanguage);
    await expect(page.getByRole('heading', { name: authLabels[nextLanguage].heading, exact: true })).toBeVisible();
    await expect(page.locator('form button[type=submit]')).toHaveText(words[nextLanguage].login);
    await expect(page.locator('input[name=email]')).toHaveValue('language@example.test');
    await expect(page.locator('input[name=password]')).toHaveValue('Fixture-Password-123!');
    await page.locator('form button[type=submit]').click();
    await expect(page.getByRole('heading', { name: words[nextLanguage].billing })).toBeVisible();
    expect(new URL(page.url()).searchParams.get('lang')).toBe(nextLanguage);
    await expect(page.locator('input[type=number]')).toHaveValue('3');
    await expect(page.locator('input[type=radio][value=yearly]')).toBeChecked();
    await expect(page.getByRole('checkbox')).toHaveCount(0);
    await expect(page.getByText(companyName, { exact: false }).first()).toBeVisible();
    const cookies = await page.context().cookies();
    expect(cookies.find(cookie => cookie.name === 'wip_language')?.value).toBe(nextLanguage);
  });
  test(`${language}: recovery and activation retain language and trusted billing return`, async ({ page }) => {
    const requests = await fixture(page);
    const target = '/billing?billing_cycle=yearly&seats=3';
    await page.goto('/forgot-password?next=' + encodeURIComponent(target) + '&lang=' + language);
    await page.locator('input[name=email]').fill('language@example.test');
    await page.locator('form button[type=submit]').click();
    await expect(page.locator('form')).toHaveCount(0);
    const recovery = requests.find(request => request.path.endsWith('/auth/forgot-password'))!;
    expect(recovery.body.language).toBe(language);
    expect(recovery.body.next).toBe(target + '&lang=' + language);
    for (const mode of ['activate-account', 'reset-password']) {
      await page.goto('/' + mode + '?token=local-fixture-token&next=' + encodeURIComponent(target) + '&lang=' + language);
      await page.locator('input[autocomplete=new-password]').nth(0).fill('Fixture-Password-123!');
      await page.locator('input[autocomplete=new-password]').nth(1).fill('Fixture-Password-123!');
      await page.locator('form button[type=submit]').click();
      await expect(page.locator('form')).toHaveCount(0);
      const confirmation = requests.filter(request => request.path.endsWith(mode === 'activate-account' ? '/auth/activate' : '/auth/reset-password')).at(-1)!;
      expect(confirmation.body.language).toBe(language);
      expect(confirmation.body.next).toBe(target + '&lang=' + language);
      const continuation = page.locator('.wi-auth-success-actions a');
      const href = await continuation.getAttribute('href');
      expect(href).not.toContain('local-fixture-token');
      const query = new URL(href!, 'https://app.weldinspectpro.com').searchParams;
      expect(query.get('lang')).toBe(language);
      expect(query.get('next')).toBe(target + '&lang=' + language);
      await continuation.click();
      await expect(page.getByRole('heading', { name: authLabels[language].heading, exact: true })).toBeVisible();
      await page.getByRole('button', { name: authLabels[language].mail, exact: true }).click();
      await expect(page.locator('form button[type=submit]')).toHaveText(words[language].login);
    }
    await login(page);
    await expect(page.getByRole('heading', { name: words[language].billing })).toBeVisible();
  });
}
test('quote and consent survive a language switch; an uncertain checkout reuses the exact payload', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 320, height: 1000 });
  const requests = await fixture(page, true);
  await page.goto('/billing?billing_cycle=yearly&seats=3&lang=de');
  await page.getByRole('button', { name: 'Betrag prüfen', exact: true }).click();
  await expect(page.getByRole('checkbox')).toHaveCount(3);
  for (const checkbox of await page.getByRole('checkbox').all()) await checkbox.check();
  await selector(page).selectOption('en');
  for (const checkbox of await page.getByRole('checkbox').all()) await expect(checkbox).toBeChecked();
  const pay = page.getByRole('button', { name: /Pay .* via Mollie/ });
  await expect(pay).toContainText('1,778.70');
  await pay.click();
  await expect(page.getByRole('alert')).toContainText("The payment provider's response is unconfirmed");
  await selector(page).selectOption('de');
  await expect(page.getByRole('alert')).toContainText('Die Antwort des Zahlungsanbieters ist nicht bestätigt');
  await page.getByRole('button', { name: /.*Mollie/ }).filter({ hasNotText: 'prüfen' }).last().click();
  await expect.poll(() => requests.filter(request => request.path.endsWith('/trial-upgrade')).length).toBe(2);
  const attempts = requests.filter(request => request.path.endsWith('/trial-upgrade'));
  expect(attempts[1].body).toEqual(attempts[0].body);
  expect(attempts[0].body).toMatchObject({ language: 'en', seats: 3, billing_cycle: 'yearly', expected_total_cents: 177870, accepted_terms: true, accepted_recurring_payment: true, accepted_business_order: true, accepted_legal_version: legal.version, accepted_legal_digest: legal.manifest_sha256 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.evaluate(() => window.scrollTo(0, 0));
  for (const control of [page.locator('.management-header a[href="/logout"]'), page.locator('.management-header a[href="/dashboard"]'), selector(page)]) {
    await expect(control).toBeInViewport();
    const bounds = await control.boundingBox();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(320);
  }
  await page.screenshot({ path: testInfo.outputPath('checkout-de-320.png'), fullPage: true });
});
for (const width of [1440, 390]) test(`company form retains customer data across all languages at ${width}px`, async ({ page }, testInfo) => {
  const requests = await fixture(page, true); await page.setViewportSize({ width, height: 1000 });
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto('/beheer?tab=bedrijfsgegevens&lang=nl');
  await expect(page.getByLabel(words.nl.company, { exact: true })).toHaveValue(companyName);
  const changed = companyName + ' · Benutzer blijven ongewijzigd';
  await page.getByLabel(words.nl.company, { exact: true }).fill(changed);
  for (const language of ['en', 'de', 'nl'] as const) {
    await selector(page).selectOption(language);
    await expect(page.getByLabel(words[language].company, { exact: true })).toHaveValue(changed);
    await expect(page.locator('html')).toHaveAttribute('lang', language);
    expect(new URL(page.url()).searchParams.get('tab')).toBe('bedrijfsgegevens');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  expect(requests.some(request => request.path.endsWith('/settings/company'))).toBe(false);
  expect(errors).toEqual([]);
  await page.screenshot({ path: testInfo.outputPath(`company-language-${width}.png`), fullPage: true });
});
test('mobile help uses the selected subtitles and retains language after reload', async ({ page }) => {
  await fixture(page, true); await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/help?lang=de');
  await expect(page.locator('video track')).toHaveAttribute('srcLang', 'de');
  await selector(page).selectOption('en');
  await expect(page.locator('video track')).toHaveAttribute('srcLang', 'en');
  await expect(page.locator('video track')).toHaveAttribute('src', '/media/wip/product-demo.en.vtt');
  await page.goto('/help');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('video track')).toHaveAttribute('srcLang', 'en');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
