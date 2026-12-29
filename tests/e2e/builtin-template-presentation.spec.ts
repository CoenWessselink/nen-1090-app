import { expect, test, type Page } from '@playwright/test';
import catalog from '../../src/i18n/builtin-template-catalog.json' with { type: 'json' };
import postgres from '../fixtures/builtin-template-postgres.json' with { type: 'json' };

// Production SPA on loopback with explicit API presentation fixtures. These
// checks verify rendered state and submitted bytes, not real authentication or
// database persistence; strict provenance is separately covered by API tests.
const templateId = postgres.saved.template_id;
const projectId = postgres.saved.project_id;
const weldId = postgres.saved.weld_id;
const source = catalog.items.project_specification_checked;
const templateSource = catalog.templates.EU_EXC2_STANDARD_WELD_V1;
const descriptor = { kind: 'builtin_en_iso_v1', template_id: templateId, template_code: 'EU_EXC2_STANDARD_WELD_V1', template_version: 1, profile_code: 'EU_EXC2_STANDARD', items: { project_specification_checked: { catalog_key: 'project_specification_checked', section_code: 'project_documentation' } } };
const check = { code: source.code, item_code: source.code, criterion_key: source.code, label: source.label.nl, title: source.label.nl, help_text: source.help_text.nl, group_key: 'project_documentatio', group: 'project_documentatio', section_code: 'project_documentatio', required: true, result: 'niet_gecontroleerd', status: 'niet_gecontroleerd', measured_value: '2', comment: '', evidence_attachment_ids: [] };
const inspection = postgres.saved;
async function fixture(page: Page, role = 'tenant_admin') {
  const writes: Array<{ path: string; body: Record<string, unknown> }> = [];
  let inspectionReads = 0;
  await page.route('**/api/v1/**', async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() === 'POST' || request.method() === 'PUT') writes.push({ path, body: request.postDataJSON() });
    if (path.endsWith('/auth/me')) return route.fulfill({ json: { email: 'template@example.test', name: 'Voorbeeldbeheerder', role, tenant_id: 'c41b1ed3-1d5e-4411-a769-89e70e22bc46', tenant: 'Presentatiecontrole' } });
    if (path.endsWith('/billing/current')) return route.fulfill({ json: { ok: true, tenant_status: 'trial', access_mode: 'full_access', revision: 1, subscription: { plan_code: 'professional', status: 'trial', seats: 1, revision: 1 } } });
    if (path.endsWith('/norms/runtime')) return route.fulfill({ json: { success: true, systems: [], standards: [], profiles: [], templates: [
      { id: templateId, code: descriptor.template_code, name: templateSource.name.nl, version: 1, exc_class: 'EXC2', tenant_id: null, is_locked: true, profile_code: 'EU_EXC2_STANDARD', template_presentation: descriptor, items: [{ ...check, section_code: 'project_documentation', group: catalog.sections.project_documentation.nl }] },
      { id: 'custom-template', code: 'COPY_EU_EXC2_STANDARD_WELD_V1', name: 'Eigen standaard lasinspectie', version: 1, exc_class: 'EXC2', tenant_id: 'tenant', is_locked: false, items: [{ ...check, label: 'Eigen controlepunt', title: 'Eigen controlepunt' }] },
    ] } });
    if (path.endsWith(`/projects/${projectId}/welds/${weldId}/inspection`)) {
      if (request.method() === 'PUT') {
        const body = request.postDataJSON();
        return route.fulfill({ json: { ...inspection, revision: 'revision-2', checks: body.results, notes: body.notes } });
      }
      inspectionReads += 1;
      return route.fulfill({ json: inspection });
    }
    if (path.endsWith(`/projects/${projectId}/welds/${weldId}`)) return route.fulfill({ json: { id: weldId, project_id: projectId, weld_no: 'LAS-01', template_id: templateId, execution_class: 'EXC2' } });
    if (path.endsWith(`/projects/${projectId}/welds`) && request.method() === 'GET') return route.fulfill({ json: { items: [
      { id: weldId, project_id: projectId, weld_no: 'LAS-01', execution_class: 'EXC2', location: 'K02', wps: 'WPS-15' },
    ] } });
    if (path.endsWith(`/projects/${projectId}/welds`) && request.method() === 'POST') return route.fulfill({ json: { id: weldId, ...request.postDataJSON() } });
    if (path.endsWith(`/projects/${projectId}`)) return route.fulfill({ json: { id: projectId, name: 'Eigen projectnaam', code: 'PROJECT-TEST', execution_class: 'EXC2', template_id: templateId } });
    return route.fulfill({ json: { items: [] } });
  });
  return { writes, inspectionReads: () => inspectionReads };
}
test.beforeEach(({ baseURL }) => {
  if (!baseURL || !['127.0.0.1', 'localhost'].includes(new URL(baseURL).hostname)) throw new Error('Template presentation fixtures require loopback.');
});
test('new-weld template presentation follows language while selection, custom labels and save values stay intact', async ({ page }) => {
  const evidence = await fixture(page);
  await page.goto(`/projecten/${projectId}/lassen/nieuw?lang=nl`);
  await page.getByRole('textbox', { name: 'Lasnummer *', exact: true }).fill('BROWSER-L001');
  await page.getByText('Uitgangspunten voor deze las bekijken of wijzigen', { exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Inspectietemplate', exact: true })).toHaveValue(templateId);
  await page.locator('.wip-language-select select').first().selectOption('de');
  await expect(page.getByRole('textbox', { name: 'Schweißnahtnummer *', exact: true })).toHaveValue('BROWSER-L001');
  await expect(page.locator(`option[value="${templateId}"]`)).toHaveText(templateSource.name.de);
  await expect(page.locator('option[value="custom-template"]')).toHaveText('Eigen standaard lasinspectie');
  await page.locator('.wip-language-select select').first().selectOption('en');
  await expect(page.getByRole('textbox', { name: 'Weld number *', exact: true })).toHaveValue('BROWSER-L001');
  await expect(page.locator(`option[value="${templateId}"]`)).toHaveText(templateSource.name.en);
  expect(evidence.writes).toEqual([]);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => evidence.writes.length).toBe(1);
  expect(evidence.writes[0].body).toMatchObject({ weld_no: 'BROWSER-L001', template_id: templateId, inspection_template_id: templateId, status: 'niet_gecontroleerd' });
  expect(evidence.writes[0].body).not.toHaveProperty('template_presentation');
});
test('inspection switches built-in headings and saved group keys without reloading or changing customer input and result payload', async ({ page }) => {
  const evidence = await fixture(page);
  await page.goto(`/projecten/${projectId}/lassen/${weldId}/inspectie?lang=nl`);
  await expect(page.getByRole('heading', { name: source.label.nl, exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Conform', exact: true }).click();
  await page.getByRole('textbox', { name: 'Toelichting / afwijking', exact: true }).fill('Eigen notitie — niet vertalen');
  await page.locator('.wip-language-select select').first().selectOption('de');
  await expect(page.getByRole('heading', { name: source.label.de, exact: true })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Erläuterung / Abweichung', exact: true })).toHaveValue('Eigen notitie — niet vertalen');
  await expect(page.getByText(catalog.sections.project_documentation.de, { exact: false }).first()).toBeVisible();
  await page.locator('.wip-language-select select').first().selectOption('en');
  await expect(page.getByRole('heading', { name: source.label.en, exact: true })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Explanation / nonconformity', exact: true })).toHaveValue('Eigen notitie — niet vertalen');
  expect(evidence.inspectionReads()).toBe(1);
  expect(evidence.writes).toEqual([]);
  await page.getByRole('button', { name: 'Save progress', exact: true }).click();
  await expect.poll(() => evidence.writes.length).toBe(1);
  const payload = evidence.writes[0].body;
  expect(payload).toMatchObject({ expected_revision: postgres.saved.revision, template_id: templateId, notes: postgres.saved.notes });
  expect(payload).not.toHaveProperty('template_presentation');
  expect(payload.results).toHaveLength(37);
  expect((payload.results as Record<string, unknown>[])[0]).not.toHaveProperty('help_text');
  expect((payload.results as Record<string, unknown>[])[0]).toMatchObject({ code: source.code, criterion_key: source.code, label: source.label.nl, group: 'project_documentatio', result: 'conform', comment: 'Eigen notitie — niet vertalen', measured_value: postgres.saved.checks[0].measured_value });
});

for (const width of [390, 1440]) {
  test(`viewer can inspect the weld list and detail without write controls at ${width}px`, async ({page}, info) => {
    await page.setViewportSize({width, height: 900});
    const {writes} = await fixture(page, 'viewer');
    await page.goto(`/projecten/${projectId}/lassen?view=all&lang=nl`);
    const main = page.getByTestId('app-main');
    await expect(main.getByText('Je bekijkt deze inspectie alleen-lezen.')).toBeVisible();
    await expect(main.getByRole('link', {name:'Nieuwe las'})).toHaveCount(0);
    await expect(main.locator('.wi-row-menu')).toHaveCount(0);
    await main.getByPlaceholder('Lasnummer, locatie, WPS of lasser').fill('WPS-15');
    await page.screenshot({path: info.outputPath('viewer-list-' + width + '.png')});
    await main.getByRole('link', {name:'Inspectie bekijken'}).click();
    await expect(main.getByText('Je bekijkt deze inspectie alleen-lezen.')).toBeVisible();
    await expect(main.getByRole('button', {name:/Conform|Opslaan|Verwijderen|Herstel vastleggen/i})).toHaveCount(0);
    await expect(main.locator('input[type=file], textarea:enabled')).toHaveCount(0);
    await page.screenshot({path: info.outputPath('viewer-inspection-' + width + '.png')});
    expect(writes).toEqual([]);
  });
}

for (const [width, height] of [[360, 640], [390, 844], [844, 390], [768, 1024], [1440, 900]]) {
  test(`focus and inspection choices follow the active question at ${width} × ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const {writes} = await fixture(page);
    await page.goto(`/projecten/${projectId}/lassen/${weldId}/inspectie?lang=nl`);
    const heading = page.locator('.wi-point h2');
    await expect(heading).toHaveText(source.label.nl);
    await expect(heading).toBeFocused();
    const next = page.getByRole('button', { name: 'Volgende controle', exact: true });
    await next.click();
    await expect(heading).not.toHaveText(source.label.nl);
    await expect(heading).toBeFocused();
    await expect(page.locator('.wi-point-info')).toContainText('2 van 37');
    for (const element of [heading, page.getByRole('button', { name: 'Conform', exact: true }), next]) {
      await expect(element).toBeInViewport({ ratio: 0.99 });
      expect(await element.evaluate(el => {
        const rect = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
      })).toBe(true);
    }
    await page.getByRole('button', { name: 'Niet conform', exact: true }).click();
    await expect(page.getByRole('textbox', { name: 'Toelichting / afwijking', exact: true })).toBeVisible();
    expect(writes).toEqual([]);
  });
}

test('document and report cards wrap long names at 360px without losing actions', async ({page}) => {
  await page.setViewportSize({width:360, height:640});
  const {writes} = await fixture(page);
  const title = 'Project-12345_' + 'Constructietekening_Overzicht_BeganeGrond_'.repeat(3) + 'R03.pdf';
  for (const [endpoint, route] of [['reports','rapportage'], ['documents',`projecten/${projectId}/documenten`]]) {
    await page.route('**/api/v1/**' + endpoint + '*', req => req.fulfill({ json: { items: [
      { id: 'report-file', project_id: projectId, title, filename: title, project_name: 'Project', status: 'draft' },
    ], total: 1 }}));
    await page.goto('/' + route + '?lang=nl');
    const card = page.locator('.wi-records tbody tr').first();
    await expect(card).toContainText(title);
    await expect(card.locator('td:last-child').first()).toBeVisible();
    expect(await card.evaluate(el => el.scrollWidth <= el.clientWidth && document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  expect(writes).toEqual([]);
});
