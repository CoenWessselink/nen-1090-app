/** Actual compiled SPA + native API + PostgreSQL. External IdP assertions are RSA fixtures. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
const require = createRequire(process.env.WELD_PLAYWRIGHT_PACKAGE || new URL('../package.json', import.meta.url));
const { chromium, expect } = require('@playwright/test');
const baseURL = process.env.WELD_ACCESS_BROWSER_URL;
if (process.env.WELD_ACCESS_BROWSER_FIXTURE !== '1' || baseURL !== 'http://127.0.0.1:8962') throw new Error('Loopback fixture only');
const browser = await chromium.launch({ ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {}), headless: true });
const output = process.env.WELD_ACCESS_BROWSER_OUTPUT || 'test-results/access-native';
await mkdir(output, { recursive: true });
try {
  for (const width of [1440, 390]) {
    const context = await browser.newContext({ viewport: { width, height: 900 } });
    const page = await context.newPage();
    const providerErrors = [];
    page.on('pageerror', error => providerErrors.push(error.message));
    for (const method of ['google', 'passkeys', 'password', 'code']) {
      await context.clearCookies();
      await page.goto(baseURL + '/login?next=%2Fhelp&lang=en');
      await expect(page.getByRole('button', { name: 'Sign in with Google', exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Sign in with a passkey', exact: true })).toBeVisible();
      if (method === 'google' || method === 'passkeys') {
        await page.getByRole('button', { name: method === 'google' ? 'Sign in with Google' : 'Sign in with a passkey', exact: true }).click();
      } else {
        await page.getByRole('button', { name: method === 'password' ? 'Sign in with password' : 'Sign in with email code', exact: true }).click();
        await page.locator('input[name=email]').fill('browser-member@example.com');
        if (method === 'password') {
          await page.locator('input[name=password]').fill('BrowserFixture!2026');
        }
        await page.locator('button[type=submit]').click();
        if (method === 'code') {
          await expect(page.locator('input[name=code]')).toBeVisible();
          const code = (await (await context.request.get(baseURL + '/__fixture/code')).json()).code;
          assert.match(code, /^[0-9]{8}$/);
          await page.locator('input[name=code]').fill(code);
          await page.locator('button[type=submit]').click();
        }
      }
      await expect(page.locator('select[name=tenant]')).toBeVisible();
      await page.locator('select[name=tenant]').selectOption('steel');
      await page.screenshot({ path: `${output}/${method}-${width}-choice.png`, fullPage: true });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      await page.locator('button[type=submit]').click();
      await expect(page).toHaveURL(baseURL + '/help?lang=en');
      const current = await context.request.get(baseURL + '/api/v1/auth/me');
      assert.equal(current.status(), 200);
      const user = await current.json();
      assert.equal(user.email, 'browser-member@example.com');
      assert.equal(user.tenant, 'steel');
      assert.equal(user.role, 'tenant_user');
      const cookies = await context.cookies();
      assert(cookies.some(cookie => cookie.name === 'wip_access' && cookie.httpOnly));
      assert(cookies.some(cookie => cookie.name === 'wip_refresh' && cookie.httpOnly));
      assert(!cookies.some(cookie => cookie.name === 'wip_federation_state'));
      assert(!await page.evaluate(() => /eyJ|browser-human/.test(JSON.stringify([localStorage, sessionStorage]) + document.cookie)));
      await page.reload();
      await expect(page).toHaveURL(baseURL + '/help?lang=en');
      assert.equal((await context.request.get(baseURL + '/api/v1/auth/me')).status(), 200);
      const loggedOut = await context.request.post(baseURL + '/api/v1/auth/logout', { data: {}, headers: { Origin: baseURL } });
      assert.equal(loggedOut.status(), 200);
      assert.equal((await context.request.get(baseURL + '/api/v1/auth/me')).status(), 401);
      console.log(`PASS ${method} ${width}px: native session, current company/role, cookies, reload and logout`);
    }
    assert.deepEqual(providerErrors, []);
    await context.close();
  }
  const evidence = await (await fetch(baseURL + '/__fixture/evidence')).json();
  assert.equal(evidence.users, 1);
  assert.equal(evidence.memberships, 2);
  assert.equal(evidence.logins.length, 8);
  assert.equal(evidence.logins.filter(entry => entry.method === 'cloudflare_access').length, 4);
  assert.equal(evidence.logins.filter(entry => entry.method === 'email_code').length, 2);
  console.log('PASS real PostgreSQL audit: 8 logins, existing user and memberships only; no external IdP completion claimed');
} finally {
  await browser.close();
  await fetch(baseURL + '/__fixture/close', { method: 'POST' }).catch(() => undefined);
}
