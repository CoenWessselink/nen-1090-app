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
  const google = page.getByRole('button', { name: 'Sign in with Google', exact: true });
  const passkey = page.getByRole('button', { name: 'Sign in with passkey', exact: true });
  const retry = page.getByRole('button', { name: 'Reload sign-in options' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/login?lang=nl');
  await page.getByRole('button', { name: 'Sign in with mail', exact: true }).click();
  const email = page.locator('input[type=email]').first();
  await email.fill('reader@example.test');
  await page.getByRole('button', { name: 'Other sign-in options', exact: true }).click();
  await page.getByText('Other sign-in options', { exact: true }).click();
  await expect(google).toHaveCount(0);
  await expect(passkey).toHaveCount(0);
  phase = 'error';
  await retry.click();
  await expect(page.getByText(/Additional sign-in options could not be loaded/)).toBeVisible();
  await expect(google).toHaveCount(0);
  await page.getByRole('button', { name: 'Sign in with mail', exact: true }).click();
  await expect(email).toHaveValue('reader@example.test');
  await page.getByRole('button', { name: 'Other sign-in options', exact: true }).click();
  phase = 'active';
  await retry.click();
  await expect(google).toHaveCount(1);
  await expect(passkey).toHaveCount(1);
  await expect(google).toBeVisible();
  await expect(passkey).toBeVisible();
  await expect(retry).toHaveCount(0);
  await page.getByRole('button', { name: 'Sign in with mail', exact: true }).click();
  await expect(email).toHaveValue('reader@example.test');
});

for (const [provider, label] of [['google', 'Sign in with Google'], ['passkeys', 'Sign in with passkey']]) {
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
    const methods = page.getByRole('group', { name: 'Sign in', exact: true });
    const buttons = ['Sign in with passkey', 'Sign in with mail', 'Sign in with Google'];
    if (process.env.VITE_WELD_LOGIN_CODE === 'true') buttons.push('Sign in with code');
    await expect(methods.getByRole('button')).toHaveText(buttons);
    await expect(page.getByRole('heading', { name: 'Log in to WeldInspectPro' })).toBeVisible();
    await expect(page.getByText('Choose how you want to sign in.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Forgot your password?' })).toBeVisible();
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
