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
  await page.getByText('Andere inlogmogelijkheden', { exact: true }).click();
  await expect(google).toHaveCount(0);
  await expect(passkey).toHaveCount(0);
  const email = page.locator('input[type=email]').first();
  await email.fill('reader@example.test');
  phase = 'error';
  await retry.click();
  await expect(page.getByText(/Extra inlogopties konden/)).toBeVisible();
  await expect(google).toHaveCount(0);
  await expect(email).toHaveValue('reader@example.test');
  phase = 'active';
  await retry.click();
  await expect(google).toHaveCount(1);
  await expect(passkey).toHaveCount(1);
  await expect(google).toBeVisible();
  await expect(passkey).toBeVisible();
  await expect(email).toHaveValue('reader@example.test');
  await expect(retry).toHaveCount(0);
});
