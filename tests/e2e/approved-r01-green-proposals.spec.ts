import { expect, test, type Page } from '@playwright/test';
import { API, button, checked, createWeld, fixtureId, loopback, newProject } from './field-fixture';

test.beforeAll(() => {
  if (process.env.WELD_E2E_ALLOW_MUTATIONS !== '1' || !loopback(API) || !loopback(process.env.PLAYWRIGHT_BASE_URL || '')) {
    throw new Error('Green proposal tests require the disposable loopback API and PostgreSQL fixture.');
  }
});

async function newWeld(page: Page, projectId: string, number: string) {
  const { route, read, endpoint, weldId } = await createWeld(page, projectId, number);
  await page.goto(route);
  await expect(button(page, 'Groen bevestigen en opslaan (2)')).toBeVisible();
  await expect(button(page, 'Conform')).toHaveAttribute('aria-pressed', 'false');
  await expect(button(page, 'Niet gecontroleerd')).toHaveAttribute('aria-pressed', 'true');
  await expect(button(page, 'Groen bevestigen en opslaan (2)')).toBeEnabled();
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
  async function acceptGreen(count: number, next: string) {
    const saved = page.waitForResponse(r => r.url() === endpoint && r.request().method() === 'PUT');
    await button(page, `Groen bevestigen en opslaan (${count})`).click();
    const response = await checked(await saved);
    await expect(page).toHaveURL(url => url.pathname === next);
    const stored = await read();
    expect(stored).toMatchObject({ persisted: true, revision: response.revision });
    return stored;
  }
  return { read, save, acceptGreen, route, endpoint, weldId };
}

test('one explicit click confirms and saves green proposals, preserving drafts, defects and reinspection', async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  const projectId = await newProject(page);
  const proposals = page.getByRole('button', { name: /^Groen bevestigen en opslaan/ });
  const nextWeld = button(page, 'Opslaan en volgende las');
  const conform = button(page, 'Conform');
  let openDraft = '';
  const writes: string[] = [];
  page.on('request', request => {
    if (request.method() === 'PUT' && request.url().endsWith('/inspection')) writes.push(request.url());
  });

  await test.step('saving notes without confirming leaves both checks unassessed, even on reload', async () => {
    const draft = await newWeld(page, projectId, 'GP-001');
    openDraft = draft.route;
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

  await test.step('one confirmation saves both points with one PUT and opens the next weld', async () => {
    const clean = await newWeld(page, projectId, 'GP-002');
    const saved = await clean.acceptGreen(2, openDraft);
    expect(writes).toHaveLength(2);
    expect(saved.overall_status).toBe('conform');
    expect(saved.checks).toHaveLength(2);
    for (const check of saved.checks) {
      expect(check).toMatchObject({ status: 'conform', approved: true, checked_by: fixtureId(110) });
      expect(check.checked_at).toBeTruthy();
    }
    await page.goto(clean.route);
    await expect(conform).toHaveAttribute('aria-pressed', 'true');
    await expect(proposals).toHaveCount(0);
    expect(writes).toHaveLength(2);
  });

  await test.step('confirming the remaining point keeps the explicit rejection and its own evidence', async () => {
    const mixed = await newWeld(page, projectId, 'GP-003');
    await button(page, 'Volgende controle').click();
    await button(page, 'Niet conform').click();
    const confirmRemaining = button(page, 'Groen bevestigen en opslaan (1)');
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
    await expect(confirmRemaining).toBeEnabled();
    expect(writes).toHaveLength(2);
    expect((await mixed.read()).persisted).toBe(false);
    const rejected = await mixed.acceptGreen(1, openDraft);
    expect(writes).toHaveLength(3);
    expect(rejected.overall_status).toBe('defect');
    expect(rejected.checks).toEqual(expect.arrayContaining([
      expect.objectContaining({ criterion_key: 'IDENT', status: 'conform', evidence_attachment_ids: [] }),
      expect.objectContaining({ criterion_key: 'SURFACE', status: 'defect', comment: note, evidence_attachment_ids: [photo.id] }),
    ]));

    await page.goto(mixed.route);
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
