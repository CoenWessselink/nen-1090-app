// Isolated PostgreSQL + FastAPI + production bundle. Only email transport is local.
import {chromium, expect} from '@playwright/test';
import {preview} from 'vite';
import {readFileSync, readdirSync, unlinkSync} from 'node:fs';
import {join, isAbsolute} from 'node:path';

const baseURL = process.env.PLAYWRIGHT_BASE_URL;
const api = process.env.PLAYWRIGHT_API_URL;
const mail = process.env.WELD_E2E_MAIL_DIR;
const recipient = 'e2e-recipient@example.com';
const admin = 'e2e-admin@example.com';
const project = '00000000-0000-4000-8000-000000000200';
const loopback = value => new URL(value).hostname === '127.0.0.1' && new URL(value).protocol === 'http:';
if (process.env.WELD_E2E_ALLOW_MUTATIONS !== '1' || !loopback(baseURL) || !loopback(api) || !mail || !isAbsolute(mail))
  throw Error('Run with a dedicated loopback API, browser build and synthetic outbox.');

async function receive(email, pattern) {
  let answer;
  await expect.poll(() => {
    for (const name of readdirSync(mail).filter(name => /^[a-f0-9-]{36}\.json$/.test(name))) {
      const file = join(mail, name);
      const message = JSON.parse(readFileSync(file, 'utf8'));
      if (message.to?.[0] !== email) continue;
      const match = message.text.match(pattern);
      if (!match) continue;
      answer = match[1];
      unlinkSync(file);
      return true;
    }
    return false;
  }, {timeout: 10000, message: 'Expected locally captured fixture email'}).toBe(true);
  return answer;
}

async function makePage(browser, width = 1366) {
  const page = await browser.newPage({baseURL, viewport: {width,height:860}, extraHTTPHeaders: {Origin: baseURL}});
  page.setDefaultTimeout(10000);
  await page.route('**/*', route =>
    [baseURL, new URL(api).origin].includes(new URL(route.request().url()).origin) ? route.continue() : route.abort());
  return page;
}

async function signIn(page, email, path, organisation) {
  await page.goto(path);
  await page.getByRole('button',{name:/^(Inloggen met e-mailcode|Sign in with email code|Mit E-Mail-Code anmelden)$/}).click();
  await page.locator('input[name=email]').fill(email);
  const submit = page.locator('button[type=submit]');
  await submit.click();
  const field = page.locator('input[name=code]');
  await expect(field).toBeVisible();
  const code = await receive(email, /(?:^|\s)([0-9]{8})(?:\s|$)/);
  await field.fill(code);
  const first = page.waitForResponse(r => r.url() === api + '/auth/login-code/verify' && r.request().method() === 'POST');
  await submit.click();
  const result = await first;
  if (organisation) {
    expect(result.status()).toBe(409);
    const detail = (await result.json()).detail;
    expect(detail.code).toBe('TENANT_SELECTION_REQUIRED');
    expect(detail.tenants.map(t => t.name).sort()).toEqual(['e2e-alpha','e2e-beta']);
    const select = page.locator('select[name=tenant]');
    await expect(select).toHaveValue('');
    expect(await page.evaluate(token => JSON.stringify([localStorage,sessionStorage]).includes(token), detail.selection_token)).toBe(false);
    await select.selectOption(organisation);
    await submit.click();
  } else {
    expect(result.status()).toBe(200);
  }
  await expect(page.locator('.app-shell')).toBeVisible();
  const me = await page.request.get(api + '/auth/me');
  expect(me.status()).toBe(200);
  const profile = await me.json();
  expect(profile.email).toBe(email);
  expect(profile.tenant).toBe(organisation || 'quality-e2e');
  expect((await page.context().cookies(api)).some(c => c.httpOnly)).toBe(true);
  expect(page.url().includes(code)).toBe(false);
}

async function chooseProject(page, start, width) {
  await page.setViewportSize({width,height:860});
  await page.goto(start);
  const picker = page.locator('cws-project-search').first();
  const input = picker.getByRole('combobox');
  await input.focus();
  await page.keyboard.type('E2E-001');
  await expect(picker.getByRole('option')).toHaveCount(1);
  await input.press('ArrowDown');
  await expect(picker.getByRole('option',{selected:true})).toContainText('E2E-001');
  await input.press('Enter');
  await expect(page).toHaveURL(new RegExp('/projecten/' + project + '/overzicht'));
  await expect(page.getByRole('heading', {name:/E2E-001/}).first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

const web = await preview({build:{outDir:process.env.WELD_E2E_DIST || 'dist'}, preview: {host:'127.0.0.1',port:Number(new URL(baseURL).port),strictPort:true}});
let browser;
try {
  browser = await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH});
  const owner = await makePage(browser);
  await signIn(owner, admin, '/login');
  console.log('Email code, local delivery and HTTP-only session passed.');
  for (const width of [1366,390]) {
    for (const path of ['/dashboard','/projecten']) await chooseProject(owner, path, width);
    console.log('Authorized keyboard picker on dashboard and project list passed at', width);
  }
  // An independent browser context has a fresh cache, as on a second device.
  const secondDevice = await makePage(browser, 1366);
  await secondDevice.context().addCookies(await owner.context().cookies());
  async function preferences(page, path) {
    const loaded = page.waitForResponse(r => r.url().startsWith(api + '/preferences?') && r.request().method() === 'GET');
    await page.goto(path);
    expect((await loaded).status()).toBe(200);
    const panel = page.locator('.wi-personal-list');
    await panel.locator('summary').click();
    return panel;
  }
  async function save(page, panel, expected = 200) {
    const response = page.waitForResponse(r => r.url().startsWith(api + '/preferences?') && r.request().method() === 'PUT');
    await panel.getByRole('button',{name:'Weergave en filters bewaren'}).click();
    expect((await response).status()).toBe(expected);
  }
  const mobile = await preferences(owner, '/projecten?q=E2E-001');
  const stale = await preferences(secondDevice, '/projecten');
  await mobile.getByLabel('Opdrachtgever').uncheck();
  await mobile.getByLabel('Tekstgrootte').selectOption('110');
  await save(owner, mobile);
  await expect(mobile.getByRole('status')).toBeVisible();
  expect(await owner.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await save(secondDevice, stale, 409);
  await expect(stale.getByRole('alert')).toContainText('elders gewijzigd');
  await stale.getByRole('button',{name:'Opnieuw laden'}).click();
  await expect(stale.getByLabel('Opdrachtgever')).not.toBeChecked();
  await expect(stale.getByLabel('Tekstgrootte')).toHaveValue('110');
  await expect(secondDevice.locator('cws-project-search input')).toHaveValue('E2E-001');
  await expect(secondDevice.getByRole('columnheader',{name:'Opdrachtgever'})).toHaveCount(0);
  const explicit = await preferences(secondDevice, '/projecten?q=ander');
  await expect(secondDevice.locator('cws-project-search input')).toHaveValue('ander');
  await explicit.getByRole('button',{name:'Standaard herstellen'}).click();
  await expect(explicit.getByLabel('Opdrachtgever')).toBeChecked();
  await expect(explicit.getByLabel('Tekstgrootte')).toHaveValue('100');
  const weldPrefs = await preferences(owner, '/projecten/' + project + '/lassen?view=all');
  await weldPrefs.getByLabel('WPS / lasser').uncheck();
  await save(owner, weldPrefs);
  const restored = await preferences(secondDevice, '/projecten/' + project + '/lassen');
  await expect(restored.getByLabel('WPS / lasser')).not.toBeChecked();
  await expect(secondDevice.getByRole('button', {name:/Alle lassen/}).first()).toHaveAttribute('aria-pressed','true');
  await secondDevice.close();
  await owner.goto('/projecten/' + project + '/overzicht');
  console.log('Personal filters, columns, worklist, zoom, stale write and reset passed in two browser contexts.');
  // A colleague receives a link to a project in an existing membership. It is
  // separate from the external, organization-bound read-only summary below.
  const inspector = 'e2e-inspector@example.com';
  await owner.getByRole('button',{name:'Collega uitnodigen'}).click();
  const modal = owner.getByRole('dialog');
  await expect(modal.locator('option')).toHaveCount(2);
  await modal.locator('select').selectOption({index:1});
  await expect(modal.locator('#wi-invitation-recipient')).toContainText(inspector);
  await modal.locator('textarea').fill('Inspect the current assembly.');
  const delivered = owner.waitForResponse(r => r.url() === api + '/projects/' + project + '/invitations' && r.request().method() === 'POST');
  await modal.locator('button[type=submit]').click();
  expect((await delivered).status()).toBe(202);
  await expect(modal.getByRole('status')).toBeVisible();
  await owner.keyboard.press('Escape');
  const internal = new URL(await receive(inspector, /(https?:\/\/\S+\/projecten\/uitnodiging\/[a-f0-9-]{36})/));
  expect(internal.origin).toBe(baseURL);
  const reference = internal.pathname.split('/').pop();
  expect((await owner.request.get(api + '/project-invitations/' + reference)).status()).toBe(404);
  const colleague = await makePage(browser, 390);
  await signIn(colleague, inspector, internal.pathname);
  await expect(colleague).toHaveURL(new RegExp('/projecten/' + project + '/overzicht'));
  await expect(colleague.getByRole('heading', {name:/E2E-001/}).first()).toBeVisible();
  await expect(colleague.getByRole('button',{name:/Collega uitnodigen|Projectkaart extern delen/})).toHaveCount(0);
  expect((await (await colleague.request.get(api + '/auth/me')).json()).role).toBe('tenant_user');
  console.log('Internal invitation opens for the intended colleague without adding privileges.');
  await owner.getByRole('button', {name:'Projectkaart extern delen'}).click();
  await owner.getByLabel('E-mailadres van de ontvanger').fill(recipient);
  await owner.getByLabel('Persoonlijke toelichting (optioneel)').fill('Please check the test project.');
  const sending = owner.waitForResponse(r => r.url() === api + '/project-invitations' && r.request().method() === 'POST');
  await owner.getByRole('button', {name:'Uitnodigen',exact:true}).click();
  const response = await sending;
  expect(response.ok(), 'send project invitation').toBe(true);
  const id = (await response.json()).item.id;
  const invitation = new URL(await receive(recipient, /(https?:\/\/\S+\/login\?\S+)/));
  expect(invitation.origin).toBe(baseURL);
  expect(invitation.pathname).toBe('/login');
  expect(invitation.searchParams.get('next')).toBe('/projecten/uitnodigingen?invitation=' + id);
  // Follow the path only on the local Vite origin, never on the published host.
  const guest = await makePage(browser, 390);
  await signIn(guest, recipient, invitation.pathname + invitation.search, 'e2e-beta');
  await expect(guest.getByText('Je werkt namens E2E Beta.')).toBeVisible();
  const card = api + '/project-invitations/' + id + '/project';
  expect([403,404,409]).toContain((await guest.request.get(card)).status());
  await guest.getByRole('button',{name:'Uitnodiging accepteren'}).click();
  await expect(guest.getByRole('dialog')).toContainText('E2E Beta');
  await guest.getByRole('dialog').getByRole('button',{name:'Bevestigen'}).click();
  await guest.getByRole('button',{name:'Projectkaart openen'}).click();
  await expect(guest.locator('.wi-shared-project')).toContainText('EXC2');
  await expect(guest.getByRole('button',{name:'Projectkaart extern delen'})).toHaveCount(0);
  if (process.env.WELD_E2E_SCREENSHOTS) await guest.screenshot({
    path: join(process.env.WELD_E2E_SCREENSHOTS, 'project-card-mobile.png'), fullPage:true,
  });
  expect(await guest.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect([403,404]).toContain((await guest.request.get(api + '/projects/' + project)).status());
  const second = await makePage(browser);
  await signIn(second, recipient, invitation.pathname + invitation.search, 'e2e-alpha');
  await expect(second.getByText(/Deze uitnodiging is niet beschikbaar/)).toBeVisible();
  expect([403,404,409]).toContain((await second.request.get(card)).status());
  console.log('Two-company choice, explicit acceptance and scoped project summary passed.');
  await owner.getByRole('button',{name:'Uitnodiging intrekken'}).click();
  await owner.getByRole('dialog').getByRole('button',{name:'Bevestigen'}).click();
  await expect(owner.getByText('Uitnodiging ingetrokken.')).toBeVisible();
  expect([403,404,409,410]).toContain((await guest.request.get(card)).status());
  await guest.reload();
  await expect(guest.getByText(/Deze uitnodiging is niet beschikbaar/)).toBeVisible();
  await expect(guest.locator('.wi-shared-project')).toHaveCount(0);
  const revoked = new URL(await receive(recipient, /(https?:\/\/\S+\/login\?\S+)/));
  expect(revoked.origin).toBe(baseURL);
  expect(revoked.searchParams.get('next')).toBe('/projecten/uitnodigingen');
  console.log('Revocation, local notification and browser state after reload passed.');
} finally {
  await browser?.close();
  await web.close();
}
