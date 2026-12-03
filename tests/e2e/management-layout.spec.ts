import { test, expect, type Page } from '@playwright/test';

// Explicit display fixtures: these verify responsive rendering and route
// permissions, not real provider credentials, payment settlement or login.
const tenantId = 'c41b1ed3-1d5e-4411-a769-89e70e22bc46';
const quote = {
  billing_cycle: 'monthly', seats: 1, plan_name: 'WeldInspectPro Professional',
  currency: 'EUR', unit_gross_cents: 5900, subtotal_cents: 4876,
  vat_cents: 1024, total_cents: 5900, vat_percent: 21, pricing_basis: 'gross',
};
const paymentSettings = {
  ok: true, editable: false, configuration_source: 'server', checkout_configured: true,
  provider: { name: 'Mollie', mode: 'test', configured: true, verified: false, verification_status: 'not_checked', dashboard_url: 'https://my.mollie.com/dashboard', recovery_mode: false },
  seller: { name: 'Voorbeeldbedrijf · UI-controle', address: 'Voorbeeldstraat 10, 1234 AB Voorbeeldstad', email: 'facturen@example.test', vat_number: null, kvk: null, iban: null },
  urls: { app_url: 'https://app.example.test', api_url: 'https://api.example.test', marketing_url: 'https://www.example.test', terms_url: 'https://www.example.test/voorwaarden/', webhook_url: 'https://api.example.test/api/v1/billing/customer-webhook' },
  terms: { url: 'https://www.example.test/voorwaarden/', version: null, version_recorded: false },
  public_plans: [quote, { ...quote, billing_cycle: 'yearly', unit_gross_cents: 59290, subtotal_cents: 49000, vat_cents: 10290, total_cents: 59290 }],
  tenant_prices: [{ billing_cycle: 'monthly', unit_amount_cents: null, pricing_basis: 'net', pricing_source: 'unavailable' }],
  issues: [], recurring: { implementation_available: true, provider_verified: false, status: 'not_checked' },
};

async function displayFixture(page: Page, role = 'platform_admin') {
  const unexpected: string[] = [];
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    let data: unknown;
    if (url.pathname.endsWith('/auth/me')) data = { email: 'beheer@example.test', name: 'Beheerder', role, tenant_id: tenantId, tenant: 'Voorbeeld Staalbouw · UI-controle' };
    else if (url.pathname.endsWith('/superadmin/billing/settings')) data = paymentSettings;
    else if (url.pathname.endsWith('/superadmin/billing/notices')) data = { ok: true, items: [] };
    else if (url.pathname.endsWith('/settings/company')) data = { ok: true, tenant_id: tenantId, company_name: 'Voorbeeld Staalbouw · UI-controle', revision: 1, contact_person: 'Voorbeeldbeheerder', address_line_1: 'Voorbeeldstraat 10', postal_code: '1234 AB', city: 'Voorbeeldstad', country: 'Nederland', email: 'beheer@example.test', profile_conflicts: [] };
    else if (url.pathname.endsWith('/billing/current')) data = { ok: true, tenant_id: tenantId, tenant_name: 'Voorbeeld Staalbouw · UI-controle', tenant_status: 'trial', access_mode: 'full_access', revision: 1, users_count: 3, subscription: { plan_code: 'professional', plan_name: 'Professional', status: 'trial', seats: 5, amount_cents: null, currency: 'EUR', billing_cycle: 'monthly', current_period_start: null, current_period_end: null, trial_ends_at: null, provider_subscription_id: null, revision: 1 } };
    else if (url.pathname.endsWith('/team/users')) data = { ok: true, users: [{ tenant_user_id: 'membership-test', user_id: 'user-test', email: 'beheer@example.test', name: 'Voorbeeldbeheerder', role: 'tenant_admin', status: 'active', created_at: '2026-12-01T10:00:00Z' }] };
    else {
      unexpected.push(url.pathname);
      return route.fulfill({ status: 501, contentType: 'application/json', body: JSON.stringify({ detail: 'No display fixture for this request' }) });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data) });
  });
  return unexpected;
}

for (const width of [1440, 1080, 390]) {
  test(`payment settings reference layout at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 1000 });
    const unexpected = await displayFixture(page);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/superadmin/betaalinstellingen');
    await expect(page.getByRole('heading', { name: 'Verkoper en factuurgegevens' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Uitloggen', exact: true })).toBeVisible();
    await expect(page.getByText('Mollie-testomgeving ingesteld')).toBeVisible();
    const active = page.getByRole('navigation', { name: 'Beheernavigatie' }).locator('a[aria-current="page"]');
    await expect(active).toHaveText('Betaalinstellingen');
    await expect(active).toBeInViewport();
    await page.evaluate(() => document.fonts.ready);
    const bounds = await page.getByLabel('Bedrijfsnaam verkoper').boundingBox();
    expect(bounds).not.toBeNull();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: testInfo.outputPath(`payment-settings-${width}.png`), fullPage: true });
    expect(errors).toEqual([]);
    expect(unexpected).toEqual([]);
  });
}

test('company navigation remains scoped and all own-company pages open on a phone', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const unexpected = await displayFixture(page, 'tenant_admin');
  await page.goto('/beheer/');
  await expect(page.getByRole('heading', { name: 'Overzicht', exact: true })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Beheernavigatie' }).getByRole('link', { name: 'Betaalinstellingen' })).toHaveCount(0);
  await page.getByRole('navigation', { name: 'Beheernavigatie' }).getByRole('link', { name: 'Bedrijfsgegevens' }).click();
  await expect(page.getByLabel('Bedrijfsnaam', { exact: true })).toHaveValue('Voorbeeld Staalbouw · UI-controle');
  await page.screenshot({ path: testInfo.outputPath('company-settings-mobile.png'), fullPage: true });
  await page.getByRole('navigation', { name: 'Beheernavigatie' }).getByRole('link', { name: 'Gebruikers' }).click();
  await expect(page.getByRole('table')).toContainText('Voorbeeldbeheerder');
  await page.getByRole('navigation', { name: 'Beheernavigatie' }).getByRole('link', { name: 'Support' }).click();
  await expect(page.getByRole('heading', { name: 'Help & ondersteuning' })).toBeVisible();
  await page.goto('/superadmin/betaalinstellingen');
  await expect(page.getByRole('heading', { name: 'Je hebt geen toegang tot dit onderdeel' })).toBeVisible();
  expect(unexpected).toEqual([]);
});
