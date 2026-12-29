// With the disposable scripts.seed_quality_e2e API running, use the same local
// PLAYWRIGHT_API_URL and PLAYWRIGHT_BASE_URL as the approved browser suite.
// Set VITE_API_BASE_URL to PLAYWRIGHT_API_URL, WELD_E2E_ALLOW_MUTATIONS=1, then:
// npx playwright test --config playwright.field.config.ts
import { expect, test, type Page } from '@playwright/test';
import { API, button, createWeld, loopback, newProject } from './field-fixture';

test.beforeAll(() => {
  if (process.env.WELD_E2E_ALLOW_MUTATIONS !== '1' || !loopback(API) ||
      !loopback(process.env.PLAYWRIGHT_BASE_URL || '') || process.env.VITE_API_BASE_URL !== API) {
    throw new Error('Use an isolated loopback API, PostgreSQL fixture and frontend for field tests.');
  }
});

async function pending(page: Page) {
  return page.evaluate(() => new Promise<{
    weldId: string; state: string; note: string; results: string[]; files: number;
  }[]>((resolve, reject) => {
    const open = indexedDB.open('wip-inspection-outbox');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const request = db.transaction('outbox').objectStore('outbox').getAll();
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result.map(row => ({
        weldId: row.weldId, state: row.state, note: row.input.notes,
        results: row.input.results.map((item: {result: string}) => item.result), files: row.files.length,
      })));
      db.close();
    };
  }));
}

// Playwright WebKit's setOffline also disables local FileReader and Blob reads.
// For the photo round-trip block all HTTP(S) traffic and signal the connection
// change separately. Other scenarios still use the native browser outage.
async function photoConnection(page: Page, offline: boolean) {
  if (page.context().browser()?.browserType().name() !== 'webkit') {
    await page.context().setOffline(offline);
    return;
  }
  const network = /^https?:/;
  if (offline) await page.context().route(network, route => route.abort('internetdisconnected'));
  else await page.context().unroute(network);
  await page.evaluate(disconnected => {
    Object.defineProperty(navigator, 'onLine', {configurable: true, value: !disconnected});
    window.dispatchEvent(new Event(disconnected ? 'offline' : 'online'));
  }, offline);
}

async function prepare(page: Page) {
  const project = await newProject(page);
  const target = await createWeld(page, project, 'OFF-01');
  const next = await createWeld(page, project, 'OFF-02');
  await page.reload();
  await button(page, 'Offline voorbereiden').click();
  await expect(page.locator('.wi-prepare')).toContainText('2 van 2');
  const requests: string[] = [];
  page.on('request', request => {
    if (request.url() === target.endpoint || request.url() === API + '/auth/me' || request.url().endsWith(`/welds/${target.weldId}/photos`)) {
      requests.push(request.method() + ' ' + request.url());
    }
  });
  const put = 'PUT ' + target.endpoint;
  const notice = page.getByTestId('inspection-sync');
  const goOffline = async (withPhoto = false) => {
    if (withPhoto) await photoConnection(page, true);
    else await page.context().setOffline(true);
    await expect(notice).toContainText('Offline');
    await page.locator('.wi-prepare').getByRole('link', { name: 'OFF-01', exact: true }).click();
    await expect(page).toHaveURL(url => url.pathname === target.route);
    await expect(button(page, 'Groen bevestigen en opslaan (2)')).toBeEnabled();
  };
  return { target, next, goOffline, notice, requests, put, dossier: `/projecten/${project}/ce-v2` };
}

for (const [mode, viewport] of [
  ['desktop', { width: 1440, height: 1000 }],
  ['mobile', { width: 390, height: 844 }],
] as const) test.describe(mode, () => {
  test.use({ viewport });
  test('prepared weld saves locally, advances offline and synchronizes exactly once after reconnect', async ({ page }) => {
    const { target, next, goOffline, notice, requests, put, dossier } = await prepare(page);
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await goOffline(true);
    await page.getByLabel('Algemene opmerkingen', { exact: true }).fill('Lokale controle');
    const image = await page.screenshot({ clip: { x: 0, y: 0, width: 20, height: 20 } });
    await page.getByLabel('Foto bij dit controlepunt', { exact: true }).setInputFiles({
      name: 'offline-voorbeeld.png', mimeType: 'image/png', buffer: image,
    });
    await expect(page.getByText('Lokaal geselecteerd', { exact: true })).toBeVisible();
    const confirm = button(page, 'Groen bevestigen en opslaan (2)');
    await expect(confirm).toBeEnabled();
    await confirm.click();
    await expect(page).toHaveURL(url => url.pathname === next.route);
    await expect(notice).toContainText('Op dit apparaat opgeslagen (1)');
    await expect(button(page, 'Groen bevestigen en opslaan (2)')).toBeEnabled();
    expect(await pending(page)).toEqual([{
      weldId: target.weldId, state: 'pending', note: 'Lokale controle', results: ['conform', 'conform'], files: 1,
    }]);
    expect(requests).not.toContain(put);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const [photos, saved] = await Promise.all([
      page.waitForResponse(r => r.url().endsWith(`/welds/${target.weldId}/photos`) && r.request().method() === 'POST'),
      page.waitForResponse(r => r.url() === target.endpoint && r.request().method() === 'PUT'),
      photoConnection(page, false),
    ]);
    expect(photos.ok()).toBe(true);
    expect(saved.ok()).toBe(true);
    await expect(notice).toContainText('Inspecties gesynchroniseerd.');
    expect(await pending(page)).toEqual([]);
    const auth = requests.indexOf('GET ' + API + '/auth/me');
    expect(auth).toBeGreaterThanOrEqual(0);
    expect(auth).toBeLessThan(requests.indexOf(put));
    expect(requests.slice(0, requests.indexOf(put))).toContain('GET ' + target.endpoint);
    const [photo] = await photos.json();
    expect(photo.id).toBeTruthy();
    expect(await target.read()).toMatchObject({ persisted: true, overall_status: 'conform',
      checks: expect.arrayContaining([
        expect.objectContaining({ criterion_key: 'IDENT', evidence_attachment_ids: [photo.id] }),
        expect.objectContaining({ criterion_key: 'SURFACE', evidence_attachment_ids: [] }),
      ]),
    });
    expect(await next.read()).toMatchObject({ persisted: false });
    // Another offline/online cycle must not replay a successful entry.
    await photoConnection(page, true);
    await expect(notice).toContainText('Offline');
    await photoConnection(page, false);
    await expect(notice).not.toContainText('Offline');
    await page.reload();
    await expect(button(page, 'Groen bevestigen en opslaan (2)')).toBeEnabled();
    expect(requests.filter(r => r === put)).toHaveLength(1);
    expect(requests.filter(r => r.startsWith('POST ') && r.endsWith('/photos'))).toHaveLength(1);
    expect(await pending(page)).toEqual([]);
    await page.goto(dossier);
    // The local-only guard clears after sync. Normal dossier rules still apply:
    // OFF-02 is open, so release must remain unavailable.
    await expect(button(page, 'Formeel vrijgeven')).toBeDisabled();
    await expect(page.getByText(/Synchroniseer eerst de lokale inspecties/)).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('unreadable local photo keeps the draft intact for an explicit retry', async ({page}) => {
    const { target, goOffline, notice, requests, put } = await prepare(page);
    await goOffline();
    const notes = page.getByLabel('Algemene opmerkingen', {exact:true});
    await notes.fill('Bewaar bij leesfout');
    const image = await page.screenshot({clip:{x:0,y:0,width:20,height:20}});
    await page.getByLabel('Foto bij dit controlepunt',{exact:true}).setInputFiles({
      name:'retry.png',mimeType:'image/png',buffer:image,
    });
    await expect(page.getByText('Lokaal geselecteerd',{exact:true})).toBeVisible();
    await page.evaluate(() => {
      Object.defineProperty(File.prototype,'arrayBuffer',{configurable:true,value() {
        return Promise.reject(new DOMException('Unavailable','NotReadableError'));
      }});
    });
    const confirm = button(page,'Groen bevestigen en opslaan (2)');
    await confirm.click();
    await expect(page.getByText(/Dit apparaat kan de bijlage nu niet lezen/)).toBeVisible();
    await expect(page).toHaveURL(url => url.pathname === target.route);
    await expect(notes).toHaveValue('Bewaar bij leesfout');
    expect(await pending(page)).toEqual([]);
    expect(requests).not.toContain(put);
    await page.evaluate(() => { Reflect.deleteProperty(File.prototype,'arrayBuffer'); });
    await page.context().setOffline(false);
    await expect(notice).not.toContainText('Offline');
    await confirm.click();
    await expect(notice).toContainText('Inspecties gesynchroniseerd.');
    expect(requests.filter(r => r === put)).toHaveLength(1);
    expect(requests.filter(r => r.startsWith('POST ') && r.endsWith('/photos'))).toHaveLength(1);
    expect(await pending(page)).toEqual([]);
    expect(await target.read()).toMatchObject({persisted:true,overall_status:'conform',notes:'Bewaar bij leesfout'});
  });

  test('a save in a second session blocks stale offline writes and allows comparison', async ({ page, browser }) => {
    const { target, next, goOffline, notice, requests, put, dossier } = await prepare(page);
    const colleague = await browser.newContext({
      baseURL: process.env.PLAYWRIGHT_BASE_URL, storageState: await page.context().storageState(),
    });
    try {
      await goOffline();
      await page.getByLabel('Algemene opmerkingen', { exact: true }).fill('Lokale versie');
      await button(page, 'Groen bevestigen en opslaan (2)').click();
      await expect(page).toHaveURL(url => url.pathname === next.route);
      await expect(notice).toContainText('Op dit apparaat opgeslagen (1)');
      const other = await colleague.newPage();
      await other.goto(target.route);
      await other.getByLabel('Algemene opmerkingen', { exact: true }).fill('Versie op de server');
      await button(other, 'Tussentijds opslaan').click();
      await expect(other.getByText('Opgeslagen versie', { exact: true })).toBeVisible();
    } finally {
      await colleague.close();
    }
    await page.context().setOffline(false);
    await expect(notice).toContainText('Controleer de lokale inspectie');
    // While online, the same rights would normally expose the release action.
    // Reopen the dossier to verify the persisted local conflict blocks review.
    await page.goto(dossier);
    await expect(page.getByText(/Synchroniseer eerst de lokale inspecties/)).toBeVisible();
    await expect(page.locator('.wi-report-action-caption')).toBeVisible();
    await expect(button(page, 'Beoordeling goedkeuren')).toHaveCount(0);
    await expect(button(page, 'Aanvulling vragen')).toHaveCount(0);
    await expect(button(page, 'Formeel vrijgeven')).toHaveCount(0);
    await expect(notice).toContainText('Controleer de lokale inspectie');
    await notice.locator('summary').click();
    await notice.getByRole('link', { name: /OFF-01.*Versie vergelijken/ }).click();
    await expect(page.locator('.wi-local-card')).toContainText('Lokale versie');
    await expect(page.locator('.wi-local-card')).toContainText('niets overschreven');
    expect(await pending(page)).toEqual([{
      weldId: target.weldId, state: 'conflict', note: 'Lokale versie', results: ['conform', 'conform'], files: 0,
    }]);
    await button(page, 'Versie vergelijken').click();
    await expect(page.getByRole('heading', { name: 'Wijzigingen vergelijken' })).toBeVisible();
    await expect(page.getByText(/Actuele algemene opmerkingen:.*Versie op de server/)).toBeVisible();
    await expect(page.getByRole('checkbox', { name: /Mijn algemene opmerkingen behouden.*Lokale versie/ })).not.toBeChecked();
    await expect(page.getByRole('button', { name: /Groen bevestigen en opslaan/ })).toHaveCount(0);
    expect((await target.read()).overall_status).toBe('niet_gecontroleerd');
    expect(requests).not.toContain(put);
  });
});
