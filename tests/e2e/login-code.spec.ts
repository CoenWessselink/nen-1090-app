import { expect, test, type Page } from '@playwright/test';

const email = 'reader@example.test';
const challenge_id = '09972047-0c1b-4068-bbea-42cf7ff110a6';
const selection_token = 'fixture-only-organisation-proof';
const user = {
  email, role: 'viewer', tenant: 'beta', tenant_id: '13ce74bc-52af-484c-9fec-53a51403dd65',
};

test.beforeEach(({ baseURL }) => {
  if (!baseURL || !['127.0.0.1', 'localhost'].includes(new URL(baseURL).hostname))
    throw new Error('Local email code fixtures only.');
});

async function fixture(page: Page, scenario: 'multiple' | 'single' | 'expired') {
  let signedIn = false;
  const calls: unknown[] = [];
  await page.route('**/api/v1/**', async route => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if (path.endsWith('/auth/login-code/request')) {
      calls.push(req.postDataJSON());
      return route.fulfill({ status: 202, json: { ok: true, challenge_id } });
    }
    if (path.endsWith('/auth/login-code/verify')) {
      const body = req.postDataJSON();
      calls.push(body);
      if (body.code === '11111111' || (body.selection_token && scenario === 'expired'))
        return route.fulfill({ status: 401, json: { detail: 'Invalid or expired sign-in code.' } });
      if (body.code && scenario !== 'single') {
        return route.fulfill({ status: 409, json: { detail: {
          code: 'TENANT_SELECTION_REQUIRED', selection_token,
          tenants: [{ id: '1', name: 'alpha' }, { id: '2', name: 'beta', display_name: 'Beta Works' }],
        } } });
      }
      signedIn = true;
      return route.fulfill({ json: { access_token: 'fixture-only-session', user } });
    }
    if (path.endsWith('/auth/me') && signedIn) return route.fulfill({ json: user });
    return route.fulfill({ status: signedIn ? 200 : 401, json: {} });
  });
  await page.goto('/login?next=%2Fhelp&lang=en');
  const submit = page.locator('button[type=submit]');
  const code = page.locator('input[name=code]');
  const tenant = page.locator('select[name=tenant]');
  await page.getByRole('button', { name: 'Sign in with email code' }).click();
  await page.locator('input[name=email]').fill(email);
  await expect(page.locator('input[name=password]')).toHaveCount(0);
  await submit.click();
  await expect(code).toBeVisible();
  expect(calls).toEqual([{ email }]);
  await expect(page.locator('input[name=email]')).toHaveAttribute('readonly', '');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  return { calls, submit, code, tenant };
}

test('password-only build never advertises unconfigured methods', async ({ page }) => {
  test.skip(process.env.VITE_WELD_LOGIN_CODE === 'true');
  await page.route('**/api/v1/**', route => route.fulfill({ status: 401, json: {} }));
  await page.goto('/login?lang=en');
  await expect(page.getByRole('button', { name: /Sign in with (email code|a passkey|Google)/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Sign in with password', exact: true }).click();
  await expect(page.locator('input[name=password]')).toBeVisible();
  await expect(page.getByRole('button', { name: /Sign in with (email code|a passkey|Google)/ })).toHaveCount(0);
});

test.describe('opt-in email code build', () => {
  test.skip(process.env.VITE_WELD_LOGIN_CODE !== 'true');
  test('leading zero survives and selection uses a separate proof without the code', async ({ page }, info) => {
    const { calls, submit, code, tenant } = await fixture(page, 'multiple');
    await page.screenshot({ path: info.outputPath('code.png'), fullPage: true });
    await code.fill('01234567');
    await submit.click();
    await expect(code).toHaveCount(0);
    await tenant.selectOption('beta');
    expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain(selection_token);
    await page.screenshot({ path: info.outputPath('organisation.png'), fullPage: true });
    await submit.click();
    await expect(page).toHaveURL(/\/help\?lang=en$/);
    expect(calls).toEqual([{ email }, { challenge_id, code: '01234567' }, { challenge_id, selection_token, tenant: 'beta' }]);
  });

  test('length is enforced, a wrong code clears, one organisation signs in directly', async ({ page }) => {
    const { calls, submit, code } = await fixture(page, 'single');
    await code.fill('1234567');
    await submit.click();
    expect(calls).toEqual([{ email }]);
    await code.fill('11111111');
    await submit.click();
    await expect(page.getByRole('alert')).toContainText('incorrect or has expired');
    await expect(code).toHaveValue('');
    await code.fill('00000042');
    await submit.click();
    await expect(page).toHaveURL(/\/help\?lang=en$/);
    expect(calls).toEqual([{ email }, { challenge_id, code: '11111111' }, { challenge_id, code: '00000042' }]);
  });

  test('expired organisation proof returns to request and password is still usable', async ({ page }) => {
    const { calls, submit, code, tenant } = await fixture(page, 'expired');
    await code.fill('12345678');
    await submit.click();
    await tenant.selectOption('beta');
    await submit.click();
    await expect(page.getByRole('alert')).toContainText('Request a new code');
    await expect(tenant).toHaveCount(0);
    await expect(submit).toHaveText('Send code');
    await page.getByRole('button', { name: 'Other sign-in options', exact: true }).click();
    await page.getByRole('button', { name: 'Sign in with password', exact: true }).click();
    await expect(page.locator('input[name=password]')).toHaveValue('');
    expect(calls).toHaveLength(3);
  });
});
