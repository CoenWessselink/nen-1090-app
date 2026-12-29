import { expect, test } from '@playwright/test';

test('Login only offers confirmed methods and keeps email across provider retries', async ({ page, baseURL }) => {
  if (!baseURL || !['127.0.0.1', 'localhost'].includes(new URL(baseURL).hostname))
    throw new Error('Requires local fixtures');
  let phase = 'empty';
  await page.route('**/api/v1/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/auth/access/methods')) {
      if (phase === 'error') return route.fulfill({ status: 503, json: {} });
      return route.fulfill({ json: { methods: phase === 'empty' ? [] : [
        { type: 'google' }, { type: 'passkeys' }, { type: 'google' }, { type: 'unknown' },
      ] } });
    }
    return route.fulfill({ status: 401, json: {} });
  });
  const google = page.getByRole('button', { name: 'Inloggen met Google', exact: true });
  const passkey = page.getByRole('button', { name: 'Inloggen met passkey', exact: true });
  const retry = page.getByRole('button', { name: 'Inlogopties opnieuw laden' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/login?lang=nl');
  await page.getByRole('button', { name: 'Inloggen met wachtwoord', exact: true }).click();
  const email = page.locator('input[type=email]').first();
  await email.fill('reader@example.test');
  await page.getByRole('button', { name: 'Andere inlogmogelijkheden', exact: true }).click();
  await page.getByText('Andere inlogmogelijkheden', { exact: true }).click();
  await expect(google).toHaveCount(0);
  await expect(passkey).toHaveCount(0);
  phase = 'error';
  await retry.click();
  await expect(page.getByText(/Extra inlogopties konden niet worden geladen/)).toBeVisible();
  await expect(google).toHaveCount(0);
  await page.getByRole('button', { name: 'Inloggen met wachtwoord', exact: true }).click();
  await expect(email).toHaveValue('reader@example.test');
  await page.getByRole('button', { name: 'Andere inlogmogelijkheden', exact: true }).click();
  phase = 'active';
  await retry.click();
  await expect(google).toHaveCount(1);
  await expect(passkey).toHaveCount(1);
  await expect(google).toBeVisible();
  await expect(passkey).toBeVisible();
  await expect(retry).toHaveCount(0);
  await page.getByRole('button', { name: 'Inloggen met wachtwoord', exact: true }).click();
  await expect(email).toHaveValue('reader@example.test');
});

for (const [provider, label] of [['google', 'Mit Google anmelden'], ['passkeys', 'Mit einem Passkey anmelden']]) {
  test(`WeldInspectPro chooser keeps the requested destination for ${provider}`, async ({ page, baseURL }, info) => {
    if (!baseURL || !['127.0.0.1', 'localhost'].includes(new URL(baseURL).hostname))
      throw new Error('Requires local fixtures');
    const starts: unknown[] = [];
    const callback = '/auth/access/' + provider;
    await page.route('**/api/v1/**', async route => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      if (path.endsWith('/auth/access/methods')) return route.fulfill({ json: {
        methods: [{ type: 'google' }, { type: 'passkeys' }, { type: 'google' }],
      } });
      if (path.endsWith('/auth/access/start')) {
        starts.push(request.postDataJSON());
        return route.fulfill({ json: { state: 'x'.repeat(43), login_path: callback } });
      }
      return route.fulfill({ status: 401, json: {} });
    });
    await page.route('**/auth/access/' + provider + '?*', route => route.fulfill({ contentType: 'text/plain', body: 'Local callback' }));
    await page.goto('/login?lang=de&next=%2Fhelp');
    const methods = page.getByRole('group', { name: 'Anmelden', exact: true });
    const buttons = ['Mit einem Passkey anmelden', 'Mit Passwort anmelden', 'Mit Google anmelden'];
    if (process.env.VITE_WELD_LOGIN_CODE === 'true') buttons.push('Mit E-Mail-Code anmelden');
    await expect(methods.getByRole('button')).toHaveText(buttons);
    await expect(page.getByRole('heading', { name: 'Bei WeldInspectPro anmelden' })).toBeVisible();
    await expect(page.getByText('Wähle deine Anmeldemethode.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Passwort vergessen?' })).toBeVisible();
    await expect(page.locator('.wi-auth-brand img')).toHaveAttribute('src', '/favicon.svg');
    await expect(page.locator('form')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath('login.png'), fullPage: true });
    await methods.getByRole('button', { name: label, exact: true }).click();
    await expect(page).toHaveURL(url => url.pathname === callback);
    expect(starts).toEqual([{ method: provider }]);
    expect(new URL(page.url()).searchParams.get('next')).toBe('/help?lang=de');
  });
}
