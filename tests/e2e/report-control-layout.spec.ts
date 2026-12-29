import { expect, test, type Page } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import postgres from '../fixtures/builtin-template-postgres.json' with { type: 'json' };

// Real production SPA/CSS on loopback; API responses are explicit synthetic
// fixtures. This verifies report layout and preserved text, not backend storage.
const projectId = postgres.saved.project_id;
const weldId = postgres.saved.weld_id;
const note = 'SOFTWARETEST: fictieve beoordelingswaarde om de applicatie te controleren. Geen beoordeling van een echte las.';
const image = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="#dbeafe"/><text x="50" y="190" font-size="40" font-family="Inter, Arial, sans-serif" fill="#10233d">SOFTWARETEST</text></svg>')}`;

async function reportFixture(page: Page, withDocument = false, verdict = "conform") {
  const writes: string[] = [];
  const checks = postgres.saved.checks.map(check => ({
    ...check, measured_value: '', unit: '', comment: check.code === 'vt_completed' ? note : '',
    result: check.code === 'vt_completed' ? verdict : 'niet_gecontroleerd',
    status: check.code === 'vt_completed' ? verdict : 'niet_gecontroleerd',
    evidence_attachment_ids: check.code === 'vt_completed' ? ['test-photo'] : [],
  }));
  const aggregate = {
    source_hash: 'a'.repeat(64),
    project: { id: projectId, name: 'SOFTWARETEST rapport', code: 'TEST-001', execution_class: 'EXC2' },
    welds: [{ id: weldId, weld_no: 'TEST-L001' }],
    inspections: [{ ...postgres.saved, checks, results: checks, notes: '' }],
    inspection_template_presentations: { [postgres.saved.id]: postgres.saved.template_presentation },
    attachments: [{ id: 'test-photo', filename: 'SOFTWARETEST.svg', mime_type: 'image/svg+xml', scope_type: 'weld', scope_id: weldId, url: image }],
    materials: [], wps: [], welders: [], completeness: {}, status: { label: 'Concept' },
  };
  if (withDocument) aggregate.attachments.push({
    id: 'test-document', filename: 'SOFTWARETEST.pdf', mime_type: 'application/pdf',
    scope_type: 'project', scope_id: projectId, url: '/api/v1/attachments/test-document/download',
  });
  const original = JSON.stringify(aggregate);
  await page.route('**/api/v1/**', async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (!['GET', 'HEAD'].includes(request.method())) writes.push(`${request.method()} ${path}`);
    if (path.endsWith('/auth/me')) return route.fulfill({ json: { email: 'report@example.test', name: 'Voorbeeldbeheerder', role: 'tenant_admin', tenant_id: 'c41b1ed3-1d5e-4411-a769-89e70e22bc46', tenant: 'Presentatiecontrole' } });
    if (path.endsWith('/billing/current')) return route.fulfill({ json: { ok: true, tenant_status: 'trial', access_mode: 'full_access', revision: 1, subscription: { plan_code: 'professional', status: 'trial', seats: 1, revision: 1 } } });
    if (path.endsWith(`/projects/${projectId}/ce-aggregate`)) return route.fulfill({ json: aggregate });
    if (path.endsWith(`/projects/${projectId}/ce/review`)) return route.fulfill({ json: { project_id: projectId, revision: aggregate.source_hash, source_hash: aggregate.source_hash, status: 'draft', requirements: [], blockers: [], latest_review: null, release: null } });
    if (path.endsWith('/settings/company')) return route.fulfill({ json: { company_name: 'SOFTWARETEST bedrijf' } });
    return route.fulfill({ json: { items: [] } });
  });
  return { writes, aggregate, original };
}

test.beforeEach(({ baseURL }) => {
  if (!baseURL || !['127.0.0.1', 'localhost'].includes(new URL(baseURL).hostname)) throw new Error('Report layout fixtures require loopback.');
});
test.use({ viewport: { width: 1440, height: 1000 } });

for (const viewport of [{ width: 1440, height: 1000 }, { width: 393, height: 851 }]) {
test(`the report print control leaves the header language selector pointer-accessible at ${viewport.width}px`, async ({ page }, info) => {
  const fixture = await reportFixture(page);
  await page.setViewportSize(viewport);
  await page.goto(`/projecten/${projectId}/ce-report?lang=nl`);
  await expect(page.locator('.rpt-toc')).toBeVisible();
  const language = page.locator('.wip-language-select select').first();
  for (const [position, nextLanguage] of [['initial', 'de'], ['photo', 'en']]) {
    if (position === 'photo') await page.locator('.rpt-toc a[href="#photo-evidence"]').click();
    const geometry = await language.evaluate(select => {
      const box = select.getBoundingClientRect();
      const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      return { select: box.toJSON(), hitTag: hit?.tagName, hitClass: hit?.className, hitIsSelect: hit === select, print: document.querySelector('.rpt-print-btn')!.getBoundingClientRect().toJSON() };
    });
    const geometryPath = info.outputPath(`language-pointer-${position}.json`);
    await writeFile(geometryPath, JSON.stringify(geometry, null, 2));
    await info.attach(`language-pointer-${position}.json`, { path: geometryPath, contentType: 'application/json' });
    await language.click({ timeout: 4000 });
    expect(geometry.hitIsSelect).toBe(true);
    await expect(language).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(language).toHaveValue(nextLanguage);
    await expect(page).toHaveURL(new RegExp(`[?&]lang=${nextLanguage}(?:&|#|$)`));
    await expect(page.locator('.rpt-toc')).toBeVisible();
  }
  await expect(page.locator('.rpt-print-btn')).toContainText('Print draft');
  await page.screenshot({ path: info.outputPath('report-header-language-access.png') });
  expect(fixture.writes).toEqual([]);
  expect(JSON.stringify(fixture.aggregate)).toBe(fixture.original);
});
}

test('all six control columns give the original note usable screen and A4 print width', async ({ page }, info) => {
  const fixture = await reportFixture(page);
  await page.goto(`/projecten/${projectId}/ce-report?lang=nl`);
  await page.locator('.rpt-toc a[href="#weld-inspections"]').click();
  const cell = page.locator('.rpt-control-table-simplified tbody tr').filter({ hasText: note }).locator('td').last();
  await expect(cell).toContainText(note);
  const measurements: Record<string, unknown>[] = [];
  for (const language of ['nl', 'de', 'en']) {
    await page.locator('.wip-language-select select').first().selectOption(language);
    await cell.scrollIntoViewIfNeeded();
    await expect(cell).toBeInViewport({ ratio: 1 });
    const dimensions = await cell.evaluate(td => {
      const box = td.getBoundingClientRect();
      const row = td.parentElement!.getBoundingClientRect();
      return { width: box.width, height: row.height, tableWidth: td.closest('table')!.getBoundingClientRect().width, text: td.textContent, overflow: td.scrollWidth - td.clientWidth };
    });
    measurements.push({ language, media: 'screen', ...dimensions });
    await info.attach(`note-${language}-screen.json`, { body: JSON.stringify(dimensions), contentType: 'application/json' });
    expect(dimensions.width).toBeGreaterThan(140);
    expect(dimensions.height).toBeLessThan(180);
    expect(dimensions.overflow).toBeLessThanOrEqual(1);
    expect(dimensions.text).toContain(note);
  }
  await expect(page.locator('.rpt-toc a[href="#document-attachments"]')).toHaveCount(0);
  expect(await page.locator('.rpt-toc a').evaluateAll(anchors =>
    anchors.every(anchor => document.getElementById((anchor as HTMLAnchorElement).hash.slice(1))),
  )).toBe(true);
  await page.screenshot({ path: info.outputPath('report-note-screen.png') });
  await page.setViewportSize({ width: 794, height: 1123 });
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.rpt-print-btn')).toBeHidden();
  await expect(page.locator('.rpt-footer').first()).toBeHidden();
  await expect(page.locator('.rpt-page').first().locator('.rpt-weld-logo')).toBeVisible();
  expect(await page.locator('.rpt-page').evaluateAll(sheets => sheets.every(sheet => {
    const logo = sheet.querySelector<HTMLImageElement>('.rpt-weld-logo');
    return logo && logo.getAttribute('src') === '/weldinspect-logo.svg' && logo.naturalWidth > 0;
  }))).toBe(true);
  expect(await page.evaluate(() => getComputedStyle(document.documentElement)
    .getPropertyValue('--weld-sheet-label'))).toContain('TEST-001');
  const printed = await cell.evaluate(td => ({ width: td.getBoundingClientRect().width, height: td.parentElement!.getBoundingClientRect().height, text: td.textContent, overflow: td.scrollWidth - td.clientWidth }));
  measurements.push({ media: 'print', ...printed });
  expect(printed.width).toBeGreaterThan(140);
  expect(printed.height).toBeLessThan(180);
  expect(printed.overflow).toBeLessThanOrEqual(1);
  expect(printed.text).toContain(note);
  await page.pdf({ path: info.outputPath('report-layout.pdf'), format: 'A4', preferCSSPageSize: true, printBackground: true });
  for (const language of ['nl', 'de']) {
    await page.emulateMedia({ media: 'screen' });
    await page.locator('.wip-language-select select').first().selectOption(language);
    await expect(page).toHaveURL(new RegExp('[?&]lang=' + language));
    await expect(cell).toContainText(note);
    await page.emulateMedia({ media: 'print' });
    await page.pdf({ path: info.outputPath('report-layout-' + language + '.pdf'), format: 'A4', preferCSSPageSize: true, printBackground: true });
  }
  const measurementsPath = info.outputPath('layout-measurements.json');
  await writeFile(measurementsPath, JSON.stringify(measurements, null, 2));
  await info.attach('layout-measurements.json', { path: measurementsPath, contentType: 'application/json' });
  expect(fixture.writes).toEqual([]);
  expect(JSON.stringify(fixture.aggregate)).toBe(fixture.original);
});

test('a document adds an appendix link and describes its original as a separate download', async ({ page }) => {
  const fixture = await reportFixture(page, true);
  await page.goto(`/projecten/${projectId}/ce-report?lang=en`);
  await page.locator('.rpt-toc a[href="#document-attachments"]').click();
  const appendix = page.locator('#document-attachments');
  await expect(appendix.locator('h2')).toBeInViewport();
  await expect(appendix.locator('h2')).toContainText('8.1');
  await expect(appendix.getByRole('link', { name: 'Open original attachment' })).toHaveAttribute('href', '/api/v1/attachments/test-document/download');
  await expect(appendix.getByRole('link', { name: 'APP-002' })).toHaveAttribute('href', '#register-APP-002');
  await expect(page.locator('#register-APP-002 a[href="#attachment-APP-002"]')).toContainText('APP-002');
  await expect(appendix.locator('.rpt-attachment-note')).toContainText('Download the original separately');
  await expect(page.locator('#attachments-appendix .rpt-attachment-note')).not.toContainText('fully included');
  expect(fixture.writes).toEqual([]);
  expect(JSON.stringify(fixture.aggregate)).toBe(fixture.original);
});

for (const target of ['weld-inspections', 'photo-evidence', 'audit-trail']) {
test(`the existing ${target} table-of-contents link reaches its section on a fresh report`, async ({ page }, info) => {
  const fixture = await reportFixture(page);
  await page.goto(`/projecten/${projectId}/ce-report?lang=nl`);
  await page.locator(`.rpt-toc a[href="#${target}"]`).click();
  await expect(page).toHaveURL(new RegExp(`#${target}$`));
  const section = page.locator(`#${target}`);
  const heading = section.locator('h2').first();
  try {
    await expect(heading).toBeInViewport();
    // Give native scrolling and content-visibility layout two paint frames;
    // do not scroll the target from the test and mask a broken TOC link.
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    const top = await heading.evaluate(element => element.getBoundingClientRect().top);
    expect(top).toBeGreaterThanOrEqual(60); // Below the fixed application header.
    expect(top).toBeLessThan(250);
    await expect(heading).toBeInViewport({ ratio: 1 });
    if (target === 'photo-evidence') {
      await expect(section).toContainText('6. Fotobewijs');
      const photo = section.locator('.rpt-photo-evidence-card img');
      await expect(photo).toBeInViewport({ ratio: 1 });
      await expect.poll(() => photo.evaluate(img => (img as HTMLImageElement).naturalWidth)).toBe(640);
    }
    await page.screenshot({ path: info.outputPath(`report-${target}-toc.png`) });
  } finally {
    const geometry = await section.evaluate(section => {
      const rect = (element: Element | null) => element?.getBoundingClientRect().toJSON();
      return { hash: location.hash, scrollY, scrollBehavior: getComputedStyle(document.scrollingElement!).scrollBehavior, bodyScrollBehavior: getComputedStyle(document.body).scrollBehavior, overflowAnchor: getComputedStyle(document.body).overflowAnchor, section: rect(section), heading: rect(section.querySelector('h2')), photo: rect(section.querySelector('.rpt-photo-evidence-card img')), previous: rect(section.previousElementSibling) };
    });
    const geometryPath = info.outputPath('toc-geometry.json');
    await writeFile(geometryPath, JSON.stringify(geometry, null, 2));
    await info.attach('toc-geometry.json', { path: geometryPath, contentType: 'application/json' });
  }
  expect(fixture.writes).toEqual([]);
  expect(JSON.stringify(fixture.aggregate)).toBe(fixture.original);
});
}

test('the summary is a separate print choice and evidence is shown once in the dossier', async ({ page }, info) => {
  const fixture = await reportFixture(page, true, 'not_conform');
  await page.goto(`/projecten/${projectId}/ce-report?lang=nl`);
  const version = page.getByRole('combobox', { name: 'Afdrukversie' });
  await expect(version).toHaveValue('full');
  await expect(page.locator('.rpt-photo-evidence-card img')).toHaveCount(1);
  await expect(page.locator('.rpt-control-refs a')).toHaveAttribute('href', '#photo-APP-001');
  await expect(page.locator('.rpt-repeat-weld')).toContainText('TEST-L001');
  await page.locator('.rpt-control-refs a').click();
  await expect(page.locator('#photo-APP-001 img')).toBeInViewport();
  await version.selectOption('short');
  await expect(page.locator('.rpt-summary')).toContainText('TEST-L001');
  await expect(page.locator('.rpt-summary')).toContainText('Niet conform · niet vrijgegeven');
  await expect(page.locator('.rpt-summary-findings')).toContainText(note);
  await expect(page.locator('.rpt-size')).toContainText('A4');
  await expect(page.locator('.rpt-page')).toHaveCount(1);
  await expect(page.locator('.rpt-control-table, .rpt-photo-evidence-card')).toHaveCount(0);
  await page.pdf({ path: info.outputPath('summary.pdf'), format: 'A4', preferCSSPageSize: true, printBackground: true });
  await version.selectOption('full');
  await expect(page.locator('.rpt-control-table')).toContainText(note);
  await expect(page.locator('#photo-APP-001 img')).toHaveCSS('object-fit', 'contain');
  expect(fixture.writes).toEqual([]);
  expect(JSON.stringify(fixture.aggregate)).toBe(fixture.original);
});
