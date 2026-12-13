import { expect, test, type Page } from '@playwright/test';

const filename = 'Project_19432_Constructietekening_Overzicht_BeganeGrond_Revisie_R03.pdf';
const customerId = '00000000-0000-4000-8000-000000000001';

test.beforeEach(async ({ page, baseURL }) => {
  if (!baseURL || !['127.0.0.1', 'localhost', '[::1]'].includes(new URL(baseURL).hostname)) {
    throw new Error('Mobile shell layout fixtures must only run on a local application.');
  }
  // Explicit local response fixtures for UI behavior. Authentication and
  // persistence remain covered by the separate real API/PostgreSQL suite.
  await page.route('**/api/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/v1/auth/me') {
      return route.fulfill({ json: {
        email: 'mobile-layout@example.test', canonical_role: 'platform_admin',
        tenant_id: 'layout-tenant', tenant: 'Layout fixture', name: 'Layout test',
      } });
    }
    if (path === `/api/v1/superadmin/customers/${customerId}`) {
      return route.fulfill({ json: {
        ok: true,
        customer: {
          id: customerId, name: 'Voorbeeld Projectmanagement & Engineering',
          status: 'active', access_mode: 'full_access', plan_code: null,
          created_at: null, trial_ends_at: null, revision: 1,
          contact_person: null, email: 'layout@example.test', users_count: 0,
          active_users_count: 0, projects_count: 0, pending_invitations: 0, attention: [],
        },
        profile: {}, profile_conflicts: [], users: [],
      } });
    }
    if (path === `/api/v1/superadmin/commercial/tenants/${customerId}/subscription`) {
      return route.fulfill({ json: {
        ok: true, subscription: { tenant_id: customerId, status: 'active', amount_cents: null, revision: 1 },
      } });
    }
    if (path === `/api/v1/superadmin/commercial/tenants/${customerId}/limits`) {
      return route.fulfill({ json: { ok: true, tenant_id: customerId, revision: 1, limits: [] } });
    }
    if (path === `/api/v1/superadmin/customers/${customerId}/mail`) {
      return route.fulfill({ json: {
        ok: true, runtime: { provider: null, configured: false, sender: null, status: null },
        invitations: [], checked_at: '2026-12-02T12:00:00Z',
      } });
    }
    if (path.startsWith('/api/v1/superadmin/')) {
      return route.fulfill({ json: { ok: true, revision: 1, items: [], total: 0, limit: 25, offset: 0 } });
    }
    if (path === '/api/v1/documents/layout-document') {
      return route.fulfill({ json: {
        id: 'layout-document', filename, title: filename, mime_type: 'text/plain',
      } });
    }
    if (path.endsWith('/download')) {
      return route.fulfill({ contentType: 'text/plain', body: 'Layout fixture only.' });
    }
    return route.fulfill({ json: { items: [], total: 0, page: 1, limit: 25 } });
  });
});

test('report download keeps its filename and the print route stays reachable with compact preview controls', async ({ page }, testInfo) => {
  await page.clock.setFixedTime(new Date('2026-12-02T12:00:00Z'));
  await page.addInitScript(() => {
    const state = window as Window & { fixturePrintTitles: string[] };
    state.fixturePrintTitles = [];
    window.print = () => { state.fixturePrintTitles.push(document.title); };
  });
  const reportFilename = 'Test final-Tasche-02-12-2026.pdf';
  const review = {
    project_id: 'report-fixture', revision: 'a'.repeat(64), source_hash: 'a'.repeat(64),
    status: 'draft', requirements: [], blockers: [], latest_review: null, release: null,
  };
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents 4 0 R >>',
    '<< /Length 0 >>\nstream\n\nendstream',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((value, index) => {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${index + 1} 0 obj\n${value}\nendobj\n`;
  });
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 5\n0000000000 65535 f \n${offsets.slice(1).map((value) => `${String(value).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  let pdfRequests = 0;
  await page.route('**/api/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/ce/review')) return route.fulfill({ json: review });
    if (path.endsWith('/ce-aggregate')) return route.fulfill({ json: {
      project: { id: 'report-fixture', name: 'Test final', client_name: 'Tasche', execution_class: 'EXC3' },
      source_hash: review.source_hash, review_state: review,
      attachments: [], welds: [], inspections: [], materials: [], wps: [], welders: [],
    } });
    if (path.endsWith('/settings/company')) return route.fulfill({ json: { company_name: 'Andere fabrikant' } });
    if (path.endsWith('/exports/compliance/pdf')) {
      pdfRequests += 1;
      return route.fulfill({ body: Buffer.from(pdf), headers: {
        'content-type': 'application/pdf',
        'content-disposition': `inline; filename="${reportFilename}"; filename*=UTF-8''${encodeURIComponent(reportFilename)}`,
      } });
    }
    return route.fallback();
  });
  await page.goto('/projecten/report-fixture/pdf-viewer');
  const download = page.getByRole('button', { name: 'Downloaden', exact: true });
  const reload = page.getByRole('button', { name: 'Opnieuw laden', exact: true });
  const printView = page.getByRole('link', { name: 'Afdrukweergave', exact: true });
  await expect(download).toBeEnabled();
  await expect(page.getByTitle('Voorbeeld Las- en inspectierapport')).toHaveAttribute('src', /#toolbar=0&navpanes=0&view=FitH$/);
  await expect(printView).toHaveAttribute('href', '/projecten/report-fixture/ce-report');
  expect(pdfRequests).toBe(1);
  for (const width of [320, 390, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    for (const action of [printView, reload, download]) {
      await expect.poll(() => action.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        const minimumHeight = innerWidth < 1024 ? 44 : 40;
        return rect.height >= minimumHeight && rect.left >= 0 && rect.right <= innerWidth && element.contains(
          document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2),
        );
      })).toBe(true);
      await action.click({ trial: true });
    }
    await page.screenshot({ path: testInfo.outputPath(`report-actions-${width}.png`) });
  }
  const pendingDownload = page.waitForEvent('download');
  await download.click();
  expect((await pendingDownload).suggestedFilename()).toBe(reportFilename);
  expect(pdfRequests).toBe(1);
  await reload.click();
  await expect(download).toBeEnabled();
  expect(pdfRequests).toBe(2);
  await printView.click();
  await expect(page).toHaveURL(/\/projecten\/report-fixture\/ce-report$/);
  await expect(page).toHaveTitle(reportFilename.slice(0, -4));
  await page.getByRole('button', { name: /Concept afdrukken/ }).click();
  await expect.poll(() => page.evaluate(() => (window as Window & { fixturePrintTitles: string[] }).fixturePrintTitles)).toEqual([reportFilename.slice(0, -4)]);
  expect(pdfRequests).toBe(2);
  // This proves app actions and print handoff, not a native OS print dialog.
  // Native PDF toolbar visibility is separately checked in full Chrome.
});

test('mobile drawer excludes hidden controls, traps focus and restores the actual opener', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/help');
  const sidebar = page.locator('.sidebar');
  const opener = page.getByRole('button', { name: 'Navigatie openen' });
  const more = page.getByRole('navigation', { name: 'Mobiele hoofdnavigatie' }).getByRole('button', { name: 'Meer' });
  await expect(opener).toBeVisible();
  await page.getByRole('link', { name: 'Naar inhoud' }).focus();
  await page.keyboard.press('Tab');
  await expect(opener).toBeFocused();
  await expect(sidebar).toBeHidden();

  await opener.click();
  const close = sidebar.getByRole('button', { name: 'Menu sluiten' });
  await expect(close).toBeFocused();
  await expect(page.locator('.topbar [aria-controls="app-navigation"]')).toHaveAttribute('aria-expanded', 'true');
  await sidebar.locator('.sidebar-brand').focus();
  await page.keyboard.press('Shift+Tab');
  await expect(sidebar.getByRole('link', { name: 'Uitloggen' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(sidebar.locator('.sidebar-brand')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(sidebar).toBeHidden();
  await expect(opener).toBeFocused();
  await expect(opener).toHaveAttribute('aria-expanded', 'false');

  await more.click();
  await expect(close).toBeFocused();
  await close.click();
  await expect(more).toBeFocused();
  await more.click();
  await page.locator('.sidebar-backdrop').click({ position: { x: 360, y: 200 } });
  await expect(more).toBeFocused();
  await expect(page.locator('.shell-main')).not.toHaveAttribute('inert');
  expect(await page.evaluate(() => document.body.style.overflow)).not.toBe('hidden');
});

test('drawer changes at 1024px keep desktop links reachable and release mobile focus/scroll locks', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto('/help');
  const sidebar = page.locator('.sidebar');
  await expect(sidebar).toBeVisible();
  await page.getByRole('link', { name: 'Naar inhoud' }).focus();
  await page.keyboard.press('Tab');
  await expect(sidebar.locator('.sidebar-brand')).toBeFocused();

  await page.setViewportSize({ width: 1023, height: 768 });
  const opener = page.getByRole('button', { name: 'Navigatie openen' });
  await expect(sidebar).toBeHidden();
  await expect(opener).toBeFocused();
  await opener.click();
  await expect(sidebar.getByRole('button', { name: 'Menu sluiten' })).toBeFocused();
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(sidebar).toBeVisible();
  await expect(sidebar.locator('.sidebar-brand')).toBeFocused();
  await expect(page.locator('.shell-main')).not.toHaveAttribute('inert');
  expect(await page.evaluate(() => document.body.style.overflow)).not.toBe('hidden');
  await sidebar.locator('.sidebar-brand').focus();
  await expect(sidebar.locator('.sidebar-brand')).toBeFocused();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(sidebar).toBeHidden();
  await expect(opener).toBeFocused();
});

test('long document filenames and both viewer actions remain inside the mobile header', async ({ page }, testInfo) => {
  await page.goto('/projecten/layout-project/documenten/layout-document/viewer');
  const title = page.getByRole('heading', { name: filename, exact: true });
  await expect(title).toBeVisible();
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await expect.poll(() => title.evaluate((heading) => {
      const rect = heading.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(heading);
      return [...range.getClientRects()].every((part) =>
        part.left >= rect.left - 1 && part.right <= rect.right + 1,
      );
    })).toBe(true);
    for (const name of ['Opnieuw laden', 'Downloaden']) {
      const button = page.getByRole('button', { name, exact: true });
      await expect(button).toBeEnabled();
      await expect.poll(() => button.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        return rect.left >= 0 && rect.right <= innerWidth && element.contains(
          document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2),
        );
      })).toBe(true);
      await button.click({ trial: true });
    }
    await page.screenshot({ path: testInfo.outputPath(`document-header-${width}.png`) });
  }
});

test.describe('customer dossier tabs', () => {
  test.use({ hasTouch: true });
  for (const width of [320, 390, 1024]) {
    test(`individual labels and touch targets remain reachable at ${width}px`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/superadmin/tenant/${customerId}/profile`);
      const nav = page.getByRole('navigation', { name: 'Klantdossier', exact: true });
      const strip = nav.locator('.customer-tabs');
      const more = nav.locator('.customer-more');
      const summary = more.locator('summary');
      await expect(nav).toBeVisible();
      await nav.scrollIntoViewIfNeeded();
      await page.screenshot({ path: testInfo.outputPath(`customer-tabs-${width}.png`) });

      const assertGeometry = async () => {
        await expect.poll(() => strip.evaluate((element) =>
          [...element.querySelectorAll('button')].every((button) => {
            const box = button.getBoundingClientRect();
            const text = document.createRange();
            text.selectNodeContents(button);
            return box.width >= 44 && box.height >= 44 && [...text.getClientRects()].every((part) =>
              part.left >= box.left - 1 && part.right <= box.right + 1,
            );
          }),
        )).toBe(true);
        await expect.poll(() => nav.evaluate((element) => {
          const tabs = element.querySelector('.customer-tabs')!.getBoundingClientRect();
          const details = element.querySelector('.customer-more')!.getBoundingClientRect();
          return tabs.right <= details.left + 1 && Math.abs(tabs.top - details.top) <= 1
            && details.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth;
        })).toBe(true);
      };
      await assertGeometry();

      for (const [key, name] of [
        ['overview', 'Overzicht'], ['users', 'Gebruikers'], ['subscription', 'Abonnement'],
        ['invoices', 'Facturen'], ['usage', 'Gebruik'], ['history', 'Historie'],
      ]) {
        const tab = strip.getByRole('button', { name, exact: true });
        await tab.scrollIntoViewIfNeeded();
        await expect.poll(() => tab.evaluate((element) => {
          const box = element.getBoundingClientRect();
          const clip = element.parentElement!.getBoundingClientRect();
          return box.left >= clip.left - 1 && box.right <= clip.right + 1
            && element.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
        })).toBe(true);
        if (width < 1024) await tab.tap();
        else await tab.click();
        await expect(page).toHaveURL(new RegExp(`[?&]tab=${key}(?:&|$)`));
        await expect(tab).toHaveAttribute('aria-current', 'page');
        await assertGeometry();
      }

      // Focusing the first tab must scroll it back into view without changing
      // the page's horizontal position. Enter selects it through the real UI.
      const first = strip.getByRole('button', { name: 'Overzicht', exact: true });
      await first.focus();
      await expect(first).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(first).toHaveAttribute('aria-current', 'page');

      for (const [key, name] of [
        ['company', 'Bedrijfsgegevens'], ['features', 'Functies'], ['projects', 'Projecten'],
        ['mail', 'Mailstatus'], ['support', 'Ondersteuning'],
      ]) {
        await summary.click();
        const link = more.getByRole('link', { name, exact: true });
        await expect(link).toBeVisible();
        await expect.poll(() => link.evaluate((element) => {
          const box = element.getBoundingClientRect();
          return box.height >= 44 && box.left >= 0 && box.right <= innerWidth;
        })).toBe(true);
        if (width < 1024) await link.tap();
        else await link.click();
        await expect(page).toHaveURL(new RegExp(`[?&]tab=${key}(?:&|$)`));
        await expect(more).not.toHaveAttribute('open');
        await expect(summary).toHaveText(name);
        await assertGeometry();
      }
      await first.focus();
      await page.keyboard.press('Enter');
      await expect(summary).toHaveText('Meer');
      await expect(first).toHaveAttribute('aria-current', 'page');
      await expect(page.getByRole('alert')).toHaveCount(0);
      await page.screenshot({ path: testInfo.outputPath(`customer-tabs-${width}-verified.png`) });
    });
  }
});

test.describe('inspection photo leave protection', () => {
  const projectId = 'upload-guard-project';
  const weldId = 'upload-guard-weld';
  const nextWeldId = 'upload-guard-next-weld';
  const inspectionPath = `/projecten/${projectId}/lassen/${weldId}/inspectie`;
  const nextInspectionPath = `/projecten/${projectId}/lassen/${nextWeldId}/inspectie`;
  const listPath = `/projecten/${projectId}/lassen`;
  const photo = {
    name: 'mobiele-inspectie.png',
    mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6SAAAAABJRU5ErkJggg==', 'base64'),
  };

  async function openInspection(page: Page, mode: 'success' | 'fail-once' | 'hold' = 'success') {
    const uploads: Buffer[] = [];
    const saves: unknown[] = [];
    const attachments: Array<{ id: string; filename: string; mime_type: string }> = [];
    let releaseUpload = () => {};
    const uploadGate = mode === 'hold'
      ? new Promise<void>((resolve) => { releaseUpload = resolve; })
      : Promise.resolve();
    const project = { id: projectId, name: 'Mobiele inspectie fixture', execution_class: 'EXC2' };
    const weld = { id: weldId, project_id: projectId, weld_no: 'LAS-MOBIEL', status: 'conform', inspection_status: 'conform' };
    const nextWeld = { id: nextWeldId, project_id: projectId, weld_no: 'LAS-VOLGEND', status: 'niet_gecontroleerd', inspection_status: null };
    let inspection = {
      id: 'upload-guard-inspection', project_id: projectId, weld_id: weldId,
      persisted: true, revision: 'upload-guard-r1', notes: '', status: 'conform',
      template_id: 'photo-template', template_name: 'Mobiele visuele controle', template_version: 2,
      updated_at: '2026-12-03T12:00:00Z', inspector: { name: 'Fixture inspecteur' },
      results: [{ code: 'VT1', criterion_key: 'VT:VT1', label: 'Lasoppervlak',
        result: 'conform', required: true, evidence_attachment_ids: [] }],
    };
    // The real app page runs at 390px. Only its HTTP responses are fixtures;
    // this does not establish real authentication, persistence or device behavior.
    await page.route('**/*', (route) => {
      const host = new URL(route.request().url()).hostname;
      return ['127.0.0.1', 'localhost', '[::1]'].includes(host) ? route.fallback() : route.abort();
    });
    await page.route('**/api/v1/**', async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      const prefix = `/api/v1/projects/${projectId}`;
      if (path === `${prefix}/welds/${weldId}/photos` && request.method() === 'POST') {
        uploads.push(request.postDataBuffer() || Buffer.alloc(0));
        if (mode === 'fail-once' && uploads.length === 1) return route.abort('failed');
        await uploadGate;
        const attachment = { id: 'uploaded-photo', filename: photo.name, mime_type: photo.mimeType };
        attachments.push(attachment);
        return route.fulfill({ json: attachment });
      }
      if (path === `${prefix}/welds/${weldId}/inspection`) {
        if (request.method() === 'PUT') {
          const body = request.postDataJSON();
          saves.push(body);
          inspection = { ...inspection, notes: body.notes, results: body.results, revision: 'upload-guard-r2' };
        }
        return route.fulfill({ json: inspection });
      }
      if (path === `${prefix}/welds/${nextWeldId}/inspection`) return route.fulfill({ json: {
        ...inspection, id: 'next-inspection', weld_id: nextWeldId, persisted: false, revision: null, notes: '',
        results: [{ ...inspection.results[0], result: 'uninspected', evidence_attachment_ids: [] }],
      } });
      if (path === prefix) return route.fulfill({ json: project });
      if (path === `${prefix}/welds/${weldId}`) return route.fulfill({ json: weld });
      if (path === `${prefix}/welds/${nextWeldId}`) return route.fulfill({ json: nextWeld });
      if (path === `${prefix}/welds`) return route.fulfill({ json: [weld, nextWeld] });
      if (path === `${prefix}/welds/${weldId}/attachments`) return route.fulfill({ json: attachments });
      return route.fallback();
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(inspectionPath);
    await expect(page.getByRole('heading', { name: 'Lasoppervlak', exact: true })).toBeVisible();
    const remarks = page.getByRole('textbox', { name: 'Algemene opmerkingen', exact: true });
    await expect(remarks).toHaveValue('');
    await expect(remarks).toBeEditable();
    await remarks.click({ trial: true });
    const details = page.locator('.wi-inspection-source-details');
    await expect(details).not.toHaveAttribute('open');
    await details.locator('summary').click();
    await expect(details).toHaveAttribute('open');
    await expect(details.getByText('Mobiele visuele controle', { exact: true })).toBeVisible();
    await expect(details.getByText('2', { exact: true })).toBeVisible();
    await expect(details.getByText('Fixture inspecteur', { exact: true })).toBeVisible();
    await expect(details.getByText('upload-guard-r1', { exact: true })).toBeVisible();
    await details.locator('summary').click();
    return { uploads, saves, releaseUpload };
  }

  function uploadRow(page: Page) {
    return page.locator('.wi-capture-queue > div').filter({ has: page.getByText(photo.name, { exact: true }) });
  }

  async function cancelRouteChange(page: Page) {
    await page.getByRole('button', { name: /Terug/ }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog, 'An unfinished photo alone must protect route navigation').toBeVisible({ timeout: 3000 });
    await expect(dialog).toContainText(/upload|bestand/i);
    await dialog.getByRole('button', { name: 'Annuleren', exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${inspectionPath}$`));
    await expect(uploadRow(page)).toContainText(photo.name);
  }

  async function cancelRefresh(page: Page) {
    const warning = page.waitForEvent('dialog', { timeout: 3000 });
    const reload = page.reload({ timeout: 5000 }).catch(() => null);
    try {
      const dialog = await warning;
      try {
        expect(dialog.type(), 'Unfinished photo must trigger the browser refresh warning').toBe('beforeunload');
      } finally {
        await dialog.dismiss();
      }
    } finally {
      await reload;
    }
    await expect(page).toHaveURL(new RegExp(`${inspectionPath}$`));
    await expect(uploadRow(page)).toContainText(photo.name);
  }

  test('automatically uploading photo alone protects route and refresh; cancelling retains it and explicit discard leaves', async ({ page }, testInfo) => {
    const state = await openInspection(page, 'hold');
    try {
      await page.getByLabel('Foto bij dit controlepunt', { exact: true }).setInputFiles(photo);
      await expect(uploadRow(page)).toContainText('Uploaden…');
      await cancelRouteChange(page);
      await cancelRefresh(page);
      await expect(uploadRow(page)).toContainText('Uploaden…');
      expect(state.uploads).toHaveLength(1);
      expect(state.uploads[0].includes(photo.buffer)).toBe(true);
      expect(state.saves).toHaveLength(0);
      await page.getByRole('button', { name: /Terug/ }).click();
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath('pending-photo-leave-warning-390.png') });
      await dialog.getByRole('button', { name: 'Verlaten zonder opslaan' }).click();
      await expect(page).toHaveURL(new RegExp(`${listPath}$`));
      await expect(dialog).toHaveCount(0);
    } finally {
      state.releaseUpload();
    }
  });

  test('failed photo alone protects refresh and route; cancelling retains the file for retry', async ({ page }, testInfo) => {
    const state = await openInspection(page, 'fail-once');
    await page.getByLabel('Foto bij dit controlepunt', { exact: true }).setInputFiles(photo);
    await expect(uploadRow(page).getByRole('button', { name: 'Upload hervatten', exact: true })).toBeEnabled();
    await cancelRefresh(page);
    await cancelRouteChange(page);
    await expect(uploadRow(page).getByRole('button', { name: 'Upload hervatten', exact: true })).toBeEnabled();
    await page.screenshot({ path: testInfo.outputPath('failed-photo-retained-390.png') });
    await page.getByRole('button', { name: 'Upload hervatten', exact: true }).click();
    await expect(uploadRow(page)).toContainText('Geüpload en geselecteerd');
    await expect(page.getByRole('button', { name: 'Upload hervatten', exact: true })).toHaveCount(0);
    expect(state.uploads).toHaveLength(2);
    expect(state.uploads.every((body) => body.includes(photo.buffer))).toBe(true);
    expect(state.saves).toHaveLength(0);
    expect(await page.evaluate(() => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    })).toBe(true);
    await cancelRouteChange(page);
    await page.getByRole('button', { name: 'Tussentijds opslaan', exact: true }).click();
    await expect(page.getByText('Opgeslagen versie', { exact: true })).toBeVisible();
    expect(state.saves).toEqual([expect.objectContaining({
      expected_revision: 'upload-guard-r1',
      results: [expect.objectContaining({ criterion_key: 'VT:VT1', evidence_attachment_ids: ['uploaded-photo'] })],
    })]);
    expect(await page.evaluate(() => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    })).toBe(false);
    await page.getByRole('button', { name: /Terug/ }).click();
    await expect(page).toHaveURL(new RegExp(`${listPath}$`));
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('in-flight photo protects leaving; its confirmed upload still requires an inspection save before refresh', async ({ page }) => {
    const state = await openInspection(page, 'hold');
    try {
      await page.getByLabel('Foto bij dit controlepunt', { exact: true }).setInputFiles(photo);
      await expect(uploadRow(page)).toContainText('Uploaden…');
      await expect(page.getByRole('button', { name: 'Tussentijds opslaan', exact: true })).toBeDisabled();
      await expect(page.getByRole('button', { name: 'Opslaan en volgende las', exact: true })).toBeDisabled();
      await expect(page.getByRole('button', { name: 'Conform', exact: true })).toBeDisabled();
      await cancelRouteChange(page);
      await expect(uploadRow(page)).toContainText('Uploaden…');
    } finally {
      state.releaseUpload();
    }
    await expect(uploadRow(page)).toContainText('Geüpload en geselecteerd');
    await cancelRefresh(page);
    await page.getByRole('button', { name: 'Tussentijds opslaan', exact: true }).click();
    await expect(page.getByText('Opgeslagen versie', { exact: true })).toBeVisible();
    let warnings = 0;
    page.on('dialog', async (dialog) => { warnings += 1; await dialog.dismiss(); });
    await page.reload({ timeout: 5000 });
    await expect(page.getByRole('heading', { name: 'Lasoppervlak', exact: true })).toBeVisible();
    expect(warnings).toBe(0);
    expect(state.uploads).toHaveLength(1);
    expect(state.saves).toEqual([expect.objectContaining({
      results: [expect.objectContaining({ criterion_key: 'VT:VT1', evidence_attachment_ids: ['uploaded-photo'] })],
    })]);
    await page.locator('details').filter({ has: page.locator('summary', { hasText: 'Bestaand bewijs kiezen' }) }).locator('summary').click();
    await expect(page.getByLabel(photo.name, { exact: true })).toBeChecked();
  });

  test('uploaded and selected photos retain unsaved notes; save and next weld persists both without a stale warning', async ({ page }) => {
    const state = await openInspection(page);
    await page.getByLabel('Foto bij dit controlepunt', { exact: true }).setInputFiles(photo);
    await expect(uploadRow(page)).toContainText('Geüpload en geselecteerd');
    await page.getByRole('textbox', { name: 'Algemene opmerkingen', exact: true }).fill('Lokale inspectiewaarneming');
    await page.getByRole('button', { name: /Terug/ }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Annuleren', exact: true }).click();
    await expect(page.getByRole('textbox', { name: 'Algemene opmerkingen', exact: true })).toHaveValue('Lokale inspectiewaarneming');
    await page.getByRole('button', { name: 'Opslaan en volgende las', exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${nextInspectionPath}$`));
    await expect(page.getByRole('heading', { name: 'Inspectie LAS-VOLGEND', exact: true })).toBeVisible();
    await expect(dialog).toHaveCount(0);
    expect(state.saves).toEqual([expect.objectContaining({
      expected_revision: 'upload-guard-r1', notes: 'Lokale inspectiewaarneming',
      results: [expect.objectContaining({ criterion_key: 'VT:VT1', evidence_attachment_ids: ['uploaded-photo'] })],
    })]);
    expect(state.uploads).toHaveLength(1);
    await expect(page.getByRole('textbox', { name: 'Algemene opmerkingen', exact: true })).toHaveValue('');
  });
});

test('desktop CWS bar keeps navigation, search and logout accessible above a white workspace', async ({ page }, info) => {
  for (const width of [1440, 1024, 1280, 1920]) {
    await page.setViewportSize({width, height: 900});
    await page.goto('/help?lang=' + (width === 1024 ? 'de' : 'nl'));
    const navigation = page.locator('#app-navigation');
    await expect(navigation).toBeVisible();
    await expect(navigation.locator('a[href="/projecten"]')).toBeInViewport();
    await expect(navigation.locator('a[href="/logout"]')).toBeInViewport();
    await expect(navigation.locator('.sidebar-brand img')).toHaveAttribute('src', '/weldinspect-logo.svg');
    await page.evaluate(() => document.fonts.ready);
    const metrics = await page.evaluate(() => {
      const nav = document.getElementById('app-navigation')!;
      const body = document.getElementById('app-content')!;
      return {
        navigationWidth: nav.offsetWidth, navigationHeight: nav.offsetHeight,
        navigationBottom: nav.getBoundingClientRect().bottom,
        workspaceLeft: body.getBoundingClientRect().left,
        workspaceTop: body.getBoundingClientRect().top,
        background: getComputedStyle(body).backgroundColor,
        horizontalOverflow: nav.scrollWidth - nav.clientWidth,
      };
    });
    await page.screenshot({path: info.outputPath('workspace-' + width + '.png')});
    expect(metrics.navigationWidth).toBe(width);
    expect(metrics.navigationHeight).toBeLessThanOrEqual(64);
    expect(metrics.navigationBottom).toBeLessThanOrEqual(metrics.workspaceTop);
    expect(metrics.workspaceLeft).toBe(0);
    expect(metrics.background).toBe('rgb(255, 255, 255)');
    expect(metrics.horizontalOverflow).toBeLessThanOrEqual(1);
    await page.keyboard.press('Control+k');
    await expect(page.locator('.topbar input')).toBeFocused();
    await page.emulateMedia({media:'print'});
    await expect(navigation).toBeHidden();
    await page.emulateMedia({media:'screen'});
  }
});

for (const width of [1440, 390]) {
  test(`dashboard project picker searches the server and only opens an explicit selection at ${width}px`, async ({ page }, info) => {
    const rows = [
      { id: 'p1', code: 'P-501', name: 'Havenkraan', client_name: 'Voorbeeldwerf' },
      { id: 'p2', code: 'P-502', name: 'Kademuur', client_name: 'Voorbeeldwerf' },
      { id: 'p3', code: 'P-503', name: 'Werkplaats', client_name: 'Machinebouw' },
    ];
    const queries: string[] = [];
    const writes: string[] = [];
    await page.route('**/api/v1/**', route => {
      const request = route.request();
      const { pathname, searchParams } = new URL(request.url());
      if (request.method() !== 'GET') writes.push(request.method() + ' ' + pathname);
      if (pathname.endsWith('/auth/me')) return route.fulfill({ json: {
        email: 'viewer@example.test', name: 'Projectlezer', canonical_role: 'viewer',
        tenant_id: 'layout-tenant', tenant: 'Voorbeeldwerf',
      } });
      if (pathname.endsWith('/dashboard/work-queue')) return route.fulfill({ json: {
        items: [], last_saved_inspection: null,
        counts: { open_inspections: 0, nonconformities: 0, documents_to_review: 0, draft_dossiers: 0 },
      } });
      if (pathname.endsWith('/p2/ce/review')) return route.fulfill({ json: {
        project_id: 'p2', revision: 'r1', source_hash: 'a'.repeat(64), status: 'draft',
        requirements: [], blockers: [], latest_review: null, release: null,
      } });
      if (pathname.endsWith('/p2/ce-aggregate')) return route.fulfill({ json: {
        project: rows[1], welds: [], inspections: [], attachments: [],
        materials: [], wps: [], welders: [], completeness: {}, status: { label: 'Concept' },
      } });
      if (pathname.endsWith('/projects')) {
        const query = searchParams.get('search') || '';
        queries.push(query);
        const items = query ? rows.filter(row => Object.values(row).join(' ').toLowerCase().includes(query.toLowerCase())) : rows.slice(0, 2);
        return route.fulfill({ json: { items, total: items.length, page: 1, limit: 20 } });
      }
      const project = rows.find(row => pathname.endsWith('/projects/' + row.id));
      if (project) return route.fulfill({ json: project });
      return route.fallback();
    });
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/dashboard?lang=nl');
    const picker = page.locator('cws-project-search');
    const field = picker.getByRole('combobox', { name: 'Project zoeken' });
    await expect(field).toBeInViewport();
    await field.fill('P-503');
    await expect(picker.getByRole('option', { name: /Werkplaats/ })).toBeVisible();
    expect(queries).toContain('P-503');
    await field.press('Escape');
    await expect(field).toHaveValue('');
    await expect(page).toHaveURL(/\/dashboard/);
    await field.fill('onbekend');
    await expect(page.getByText('Geen projecten gevonden.')).toBeVisible();
    await picker.getByRole('button', { name: 'Zoekopdracht wissen' }).click();
    await expect(field).toHaveValue('');
    await field.fill(width === 1440 ? 'Voorbeeldwerf' : 'Kademuur');
    await expect.poll(() => queries.at(-1)).toBe(width === 1440 ? 'Voorbeeldwerf' : 'Kademuur');
    const option = picker.getByRole('option', { name: /Kademuur/ });
    await expect(option).toBeInViewport({ ratio: 1 });
    if (width === 1440) {
      await field.press('ArrowDown');
      await field.press('ArrowDown');
      await expect(option).toHaveAttribute('aria-selected', 'true');
    }
    await page.screenshot({path: info.outputPath('project-picker-' + width + '.png')});
    await expect(page).toHaveURL(/\/dashboard/);
    if (width === 1440) await field.press('Enter');
    else await option.click();
    await expect(page).toHaveURL(/\/projecten\/p2\/overzicht/);
    await expect(page.getByRole('heading', {name: /P-502.*Kademuur/})).toBeVisible();
    await expect(page.getByRole('button', {name: /Projectgegevens wijzigen|Las toevoegen/})).toHaveCount(0);
    await page.locator('.wi-back').first().click();
    await expect(page).toHaveURL(/\/dashboard/);

    // Use the same picker in the project list, including its filtered return path.
    await page.goto('/projecten?lang=nl&status=concept');
    const listField = picker.getByRole('combobox', { name: 'Zoeken' });
    await expect(listField).toBeVisible();
    await listField.fill('Kademuur');
    await expect(page).toHaveURL(/q=Kademuur/);
    await expect(option).toBeInViewport({ ratio: 1 });
    await listField.press('ArrowDown');
    await expect(option).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('link', { name: /P-501/ })).toHaveCount(0);
    await expect(page.getByRole('link', { name: /P-502/ }).first()).toBeVisible();
    await expect(option).toHaveAttribute('aria-selected', 'true');
    await page.screenshot({path: info.outputPath('project-list-picker-' + width + '.png')});
    await listField.press('Enter');
    await expect(page.getByRole('heading', {name: /P-502.*Kademuur/})).toBeVisible();
    await page.locator('.wi-back').first().click();
    await expect(page).toHaveURL(/\/projecten\?/);
    await expect(listField).toHaveValue('Kademuur');
    expect(new URL(page.url()).searchParams.get('status')).toBe('concept');
    await expect(page.getByRole('button', {name: /Bewerk|Verwijder/})).toHaveCount(0);
    expect(writes).toEqual([]);
  });
}

test('weld list opens the remaining work and honours an explicitly empty filter', async ({ page }) => {
  const project = { id: 'list-focus', name: 'Laslijst test', execution_class: 'EXC2' };
  const path = '/projecten/list-focus/lassen';
  let outcome = 'not_conform';
  await page.route('**/api/v1/projects/**', route => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname.endsWith('/list-focus')) return route.fulfill({ json: project });
    if (pathname.endsWith('/welds')) return route.fulfill({ json: [
      { id: 'done', project_id: project.id, weld_no: 'W-001', inspection_status: 'conform' },
      { id: 'open', project_id: project.id, weld_no: 'W-002', inspection_status: outcome },
    ] });
    return route.fallback();
  });
  const selected = page.locator('.wi-worklist-views button[aria-pressed=true]');
  await page.goto(path);
  await expect(selected).toContainText('Afwijkingen');
  await expect(page.getByRole('link', { name: 'W-002', exact: true })).toBeVisible();
  await page.getByRole('button', { name: /^Te controleren/ }).click();
  await expect(selected).toContainText('Te controleren');
  await expect(page.getByRole('link', { name: 'W-002', exact: true })).toHaveCount(0);
  outcome = 'in_control';
  await page.goto(path);
  await expect(selected).toContainText('Herinspectie');
  await expect(page.getByRole('link', { name: 'W-002', exact: true })).toBeVisible();
  outcome = 'conform';
  await page.reload();
  await expect(selected).toContainText('Alle lassen');
  await expect(page.getByRole('link', { name: 'W-001', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'W-002', exact: true })).toBeVisible();
});
