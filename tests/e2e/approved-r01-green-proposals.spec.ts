import { expect, test, type APIResponse, type Page, type Response } from '@playwright/test';
import { randomUUID } from 'node:crypto';

const API = process.env.PLAYWRIGHT_API_URL || '';
const fixtureId = (id: number) => `00000000-0000-4000-8000-${String(id).padStart(12, '0')}`;
const loopback = (url: string) => Boolean(url) && ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(url).hostname);

test.beforeAll(() => {
  if (process.env.WELD_E2E_ALLOW_MUTATIONS !== '1' || !loopback(API) || !loopback(process.env.PLAYWRIGHT_BASE_URL || '')) {
    throw new Error('Green proposal tests require the disposable loopback API and PostgreSQL fixture.');
  }
});

async function checked(response: APIResponse | Response) {
  expect(response.ok(), await response.text()).toBe(true);
  return response.json();
}

function button(page: Page, name: string) {
  return page.getByRole('button', { name, exact: true });
}

async function newProject(page: Page) {
  await page.goto('/login');
  await button(page, 'Inloggen met wachtwoord').click();
  await page.getByLabel('E-mail', { exact: true }).fill('e2e-admin@example.com');
  // Disposable account from seed_quality_e2e.py.
  await page.getByLabel('Wachtwoord', { exact: true }).fill('QualityOnly!2026');
  await button(page, 'Inloggen').click();
  await expect(page.locator('.app-shell')).toBeVisible();

  // Independent of the seeded project, the PERF- overview and their counters.
  await page.goto('/projecten/nieuw');
  await page.getByLabel('Projectnummer', { exact: true }).fill(`GREEN-${randomUUID().slice(0, 10)}`);
  await page.getByLabel('Projectnaam', { exact: true }).fill('Fictieve inspectievoorstellen');
  await page.getByLabel('Opdrachtgever', { exact: true }).fill('Fictieve opdrachtgever');
  await button(page, 'Verder naar uitgangspunten').click();
  await page.getByRole('combobox', { name: 'Uitvoeringsklasse', exact: true }).selectOption('EXC2');
  await page.getByRole('combobox', { name: 'Normsysteem', exact: true }).selectOption(fixtureId(400));
  await page.getByRole('combobox', { name: 'Normprofiel', exact: true }).selectOption(fixtureId(401));
  await page.getByRole('combobox', { name: 'Inspectietemplate', exact: true }).selectOption(fixtureId(402));
  await button(page, 'Opslaan en naar lassen').click();
  await expect(page).toHaveURL(/\/projecten\/[a-f0-9-]+\/lassen$/);
  return new URL(page.url()).pathname.split('/')[2];
}

async function newWeld(page: Page, projectId: string, number: string) {
  const requestId = randomUUID();
  const weld = await checked(await page.request.post(`${API}/projects/${projectId}/welds`, {
    headers: { 'Idempotency-Key': requestId },
    data: {
      client_request_id: requestId, weld_no: number, execution_class: 'EXC2',
      template_id: fixtureId(402), status: 'niet_gecontroleerd',
    },
  }));
  const endpoint = `${API}/projects/${projectId}/welds/${weld.id}/inspection`;
  const route = `/projecten/${projectId}/lassen/${weld.id}/inspectie`;
  const read = async () => checked(await page.request.get(endpoint));
  await page.goto(route);
  await expect(button(page, 'Groene punten bevestigen (2)')).toBeVisible();
  await expect(button(page, 'Conform')).toHaveAttribute('aria-pressed', 'false');
  await expect(button(page, 'Niet gecontroleerd')).toHaveAttribute('aria-pressed', 'true');
  await expect(button(page, 'Opslaan en volgende las')).toBeDisabled();
  expect(await read()).toMatchObject({ persisted: false, overall_status: 'niet_gecontroleerd' });

  async function save() {
    const saved = page.waitForResponse(r => r.url() === endpoint && r.request().method() === 'PUT');
    await button(page, 'Tussentijds opslaan').click();
    const response = await checked(await saved);
    await expect(page.getByText('Opgeslagen versie', { exact: true })).toBeVisible();
    const stored = await read();
    expect(stored).toMatchObject({ persisted: true, revision: response.revision });
    return stored;
  }
  return { read, save, endpoint, weldId: weld.id };
}

test('green proposals require an explicit decision and save, preserving drafts, defects and reinspection', async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  const projectId = await newProject(page);
  const proposals = page.getByRole('button', { name: /^Groene punten bevestigen/ });
  const nextWeld = button(page, 'Opslaan en volgende las');
  const conform = button(page, 'Conform');
  const writes: string[] = [];
  page.on('request', request => {
    if (request.method() === 'PUT' && request.url().endsWith('/inspection')) writes.push(request.url());
  });

  await test.step('saving notes without confirming leaves both checks unassessed, even on reload', async () => {
    const draft = await newWeld(page, projectId, 'GP-001');
    const notes = page.getByRole('textbox', { name: 'Algemene opmerkingen', exact: true });
    await notes.fill('Alleen een concept, geen beoordeling.');
    const saved = await draft.save();
    expect(saved.overall_status).toBe('niet_gecontroleerd');
    expect(saved.checks).toHaveLength(2);
    for (const check of saved.checks) {
      expect(check).toMatchObject({ status: 'niet_gecontroleerd', approved: false });
      expect(check.checked_by).toBeFalsy();
    }
    await page.reload();
    await expect(notes).toHaveValue('Alleen een concept, geen beoordeling.');
    await expect(proposals).toHaveCount(0);
    await expect(nextWeld).toBeDisabled();
    await expect(button(page, 'Niet gecontroleerd')).toHaveAttribute('aria-pressed', 'true');
    expect(writes).toEqual([draft.endpoint]);
  });

  await test.step('one confirmation covers both new points, but the normal save is still required', async () => {
    const clean = await newWeld(page, projectId, 'GP-002');
    await button(page, 'Groene punten bevestigen (2)').click();
    await expect(proposals).toHaveCount(0);
    await expect(conform).toHaveAttribute('aria-pressed', 'true');
    await expect(nextWeld).toBeEnabled();
    expect(await clean.read()).toMatchObject({ persisted: false, overall_status: 'niet_gecontroleerd' });
    expect(writes).toHaveLength(1);
    const saved = await clean.save();
    expect(saved.overall_status).toBe('conform');
    expect(saved.checks).toHaveLength(2);
    for (const check of saved.checks) {
      expect(check).toMatchObject({ status: 'conform', approved: true, checked_by: fixtureId(110) });
      expect(check.checked_at).toBeTruthy();
    }
    await page.reload();
    await expect(conform).toHaveAttribute('aria-pressed', 'true');
    await expect(proposals).toHaveCount(0);
    expect(writes).toHaveLength(2);
  });

  await test.step('confirming the remaining point keeps the explicit rejection and its own evidence', async () => {
    const mixed = await newWeld(page, projectId, 'GP-003');
    await button(page, 'Volgende controle').click();
    await button(page, 'Niet conform').click();
    const confirmRemaining = button(page, 'Groene punten bevestigen (1)');
    await expect(confirmRemaining).toBeVisible();
    const note = 'Onderbreking van het lasoppervlak bij de kopplaat.';
    await page.getByRole('textbox', { name: 'Toelichting / afwijking', exact: true }).fill(note);
    const uploaded = page.waitForResponse(r => r.request().method() === 'POST' && r.url().endsWith(`/welds/${mixed.weldId}/photos`));
    const image = await page.screenshot({ clip: { x: 0, y: 0, width: 20, height: 20 } });
    await page.getByLabel('Foto bij dit controlepunt', { exact: true }).setInputFiles({
      name: 'gp-afwijking.png', mimeType: 'image/png', buffer: image,
    });
    const [photo] = await checked(await uploaded);
    expect(photo.id).toBeTruthy();
    await expect(page.getByText('Geüpload en geselecteerd', { exact: true })).toBeVisible();
    await expect(nextWeld).toBeDisabled();
    await confirmRemaining.click();
    await expect(proposals).toHaveCount(0);
    await expect(nextWeld).toBeEnabled();
    expect(writes).toHaveLength(2);
    expect((await mixed.read()).persisted).toBe(false);
    const rejected = await mixed.save();
    expect(rejected.overall_status).toBe('defect');
    expect(rejected.checks).toEqual(expect.arrayContaining([
      expect.objectContaining({ criterion_key: 'IDENT', status: 'conform', evidence_attachment_ids: [] }),
      expect.objectContaining({ criterion_key: 'SURFACE', status: 'defect', comment: note, evidence_attachment_ids: [photo.id] }),
    ]));

    await button(page, 'Herstel en historie').click();
    await expect(proposals).toHaveCount(0);
    await page.getByRole('textbox', { name: 'Uitgevoerd herstel', exact: true }).fill('Fictieve onderbreking hersteld.');
    await page.getByLabel(/Foto’s toevoegen/).setInputFiles({ name: 'gp-herstel.png', mimeType: 'image/png', buffer: image });
    await button(page, 'Bewijs uploaden').click();
    await page.getByRole('checkbox', { name: 'gp-herstel.png', exact: true }).check();
    const repaired = page.waitForResponse(r => r.request().method() === 'POST' && r.url() === `${mixed.endpoint}/repairs`);
    await button(page, 'Herstel vastleggen').click();
    const { repair } = await checked(await repaired);
    expect(repair.evidence_attachment_ids).toHaveLength(1);
    expect(repair.evidence_attachment_ids).not.toContain(photo.id);
    expect((await mixed.read()).overall_status).not.toBe('conform');

    await page.getByRole('textbox', { name: 'Reden voor herinspectie', exact: true }).fill('Hersteld oppervlak opnieuw beoordelen.');
    const reopened = page.waitForResponse(r => r.request().method() === 'POST' && r.url() === `${mixed.endpoint}/reinspections`);
    await button(page, 'Herinspectie starten').click();
    const { inspection } = await checked(await reopened);
    expect(inspection.checks).toEqual(expect.arrayContaining([
      expect.objectContaining({ criterion_key: 'IDENT', status: 'conform' }),
      expect.objectContaining({ criterion_key: 'SURFACE', status: 'niet_gecontroleerd' }),
    ]));
    await expect(button(page, 'Niet gecontroleerd')).toHaveAttribute('aria-pressed', 'true');
    await expect(proposals).toHaveCount(0);
    await expect(nextWeld).toBeDisabled();
    await conform.click();
    expect((await mixed.read()).overall_status).not.toBe('conform');
    expect(writes).toHaveLength(3);
    const verified = await mixed.save();
    expect(verified.overall_status).toBe('conform');
    expect(verified.repairs).toContainEqual(expect.objectContaining({ id: repair.id, status: 'completed' }));
    expect(writes).toHaveLength(4);
  });
  expect(errors).toEqual([]);
});
