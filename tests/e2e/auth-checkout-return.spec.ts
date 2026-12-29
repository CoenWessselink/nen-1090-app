import { expect, test, type Page } from '@playwright/test';
import { legalFixture } from '../fixtures/legal';

// Real production SPA/router; API responses below are explicitly simulated.
// These tests prove continuation and guard behaviour, not a provider payment.
const tenant = 'c41b1ed3-1d5e-4411-a769-89e70e22bc46';
const payment = '164f739d-0181-4261-8c43-e43693712dc0';
async function fixture(page: Page) {
  let signedIn = false;
  await page.route('**/api/v1/**', async route => {
    const path = new URL(route.request().url()).pathname;
    const user = { email: 'route@example.test', name: 'Route fixture', role: 'tenant_owner', tenant_id: tenant, tenant: 'Routebedrijf' };
    if (path.endsWith('/auth/login')) { signedIn = true; return route.fulfill({ json: { access_token: 'fixture-only-not-a-real-token', user } }); }
    if (path.endsWith('/auth/me')) return route.fulfill({ status: signedIn ? 200 : 401, json: signedIn ? user : { detail: 'Not authenticated' } });
    if (path.endsWith('/auth/refresh')) return route.fulfill({ status: 401, json: { detail: 'Not authenticated' } });
    if (!signedIn) return route.fulfill({ status: 401, json: { detail: 'Not authenticated' } });
    if (path.endsWith('/billing/current')) return route.fulfill({ json: { ok: true, tenant_id: tenant, tenant_name: 'Routebedrijf', tenant_status: 'trial', access_mode: 'full_access', revision: 1, users_count: 1, subscription: { plan_code: 'professional', plan_name: 'Professional', status: 'trial', seats: 1, amount_cents: null, currency: 'EUR', billing_cycle: 'monthly', current_period_start: null, current_period_end: null, trial_ends_at: null, provider_subscription_id: null, revision: 1 } } });
    if (path.endsWith('/billing/customer/plans')) return route.fulfill({ json: { ok: true, plans: [{ billing_cycle: 'monthly', unit_amount_cents: 4876, pricing_source: 'configured' }, { billing_cycle: 'yearly', unit_amount_cents: 49000, pricing_source: 'configured' }], terms_url: 'https://weldinspectpro.com/legal/versions/2026-12-03.1/terms.html', checkout_configured: true, revision: 1, legal: legalFixture() } });
    if (path.includes('/billing/payment-status/')) return route.fulfill({ json: { ok: true, payment_id: payment, status: 'paid', checkout_url: null, amount_cents: 5900, currency: 'EUR', seats: 1, billing_cycle: 'monthly', error_code: null, provider_subscription_ready: true } });
    return route.fulfill({ status: 501, json: { detail: 'Not part of this routing fixture' } });
  });
}
async function login(page: Page, method = 'Mit Passwort anmelden') {
  await page.getByRole('button', { name: method, exact: true }).click();
  await page.locator('input[name=email]').fill('route@example.test');
  await page.locator('input[name=password]').fill('Fixture-Password-123!');
  await page.locator('button[type=submit]').click();
}
test.beforeEach(async ({ page, baseURL }) => {
  if (!baseURL || !['127.0.0.1', 'localhost'].includes(new URL(baseURL).hostname)) throw new Error('Routing fixtures require loopback.');
  await fixture(page);
});
test('login retains checkout selection and language through a full navigation', async ({ page }) => {
  const target = '/billing?billing_cycle=yearly&seats=3&lang=de';
  await page.goto('/login?next=' + encodeURIComponent(target) + '&lang=de');
  await login(page);
  await expect(page).toHaveURL(new RegExp('/billing\\?billing_cycle=yearly&seats=3&lang=de$'));
  await expect(page.locator('[data-page=billing]')).toBeVisible();
  await expect(page.locator('input[type=number]')).toHaveValue('3');
  await expect(page.locator('input[type=radio][value=yearly]')).toBeChecked();
  await expect(page.getByRole('checkbox')).toHaveCount(0);
});
test('public checkout return uses the marketing host, preserving the receipt identifier', async ({ page }) => {
  await page.route('https://weldinspectpro.com/**', route => route.fulfill({ contentType: 'text/html', body: '<h1 style="font-family:Inter,Arial,sans-serif">Public checkout fixture</h1>' }));
  await page.goto('/login?next=' + encodeURIComponent(`/de/checkout/?payment_id=${payment}`) + '&lang=de');
  await login(page);
  await expect(page).toHaveURL(`https://weldinspectpro.com/de/checkout/?payment_id=${payment}&lang=de`);
  await expect(page.getByRole('heading', { name: 'Public checkout fixture' })).toBeVisible();
});
test('an expired session resumes the authenticated payment receipt after login', async ({ page }) => {
  await page.goto(`/billing/success?payment_id=${payment}&lang=en`);
  await expect(page).toHaveURL(/\/login(?:\?|$)/);
  await login(page, 'Sign in with password');
  await expect(page).toHaveURL(`/billing/success?payment_id=${payment}&lang=en`);
  await expect(page.getByRole('heading', { name: /Betaling bevestigd|Payment confirmed/ })).toBeVisible();
});
