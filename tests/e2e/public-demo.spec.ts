import { expect, test, type Page } from '@playwright/test';

// The demo intentionally has no HTTP API. These tests run the same production
// route on loopback; a request to any API is an isolation failure, never a fixture.
async function isolatedDemo(page: Page) {
  const apiRequests: string[] = [];
  page.on('request', request => { if (/\/api(?:\/|\?)/.test(new URL(request.url()).pathname)) apiRequests.push(`${request.method()} ${request.url()}`); });
  await page.route('**/api/**', route => route.abort('blockedbyclient'));
  await page.addInitScript(() => { localStorage.setItem('nen1090.session', 'existing-account-sentinel'); });
  return apiRequests;
}
async function checkAll(page: Page) {
  for (const [index, title] of ['Identificatie en tekening', 'Visuele controle', 'Afmetingen volgens tekening'].entries()) {
    await page.locator('.demo-check-nav').getByRole('button', { name: new RegExp(title) }).click();
    await expect(page.getByText(`Controlepunt ${index + 1} van 3`, { exact: true })).toBeVisible();
    await page.getByRole('radio', { name: 'Conform', exact: true }).check();
  }
}
async function completeInspectionScenario(page: Page) {
  await page.goto('/demo/?scenario=inspectie&step=3&lang=nl');
  await page.getByRole('button', { name: 'Volgende las controleren', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Groen bevestigen en opslaan (3)' })).toBeEnabled();
  await checkAll(page);
  await page.getByRole('button', { name: 'Opslaan en volgende las' }).click();
  await expect(page.getByRole('heading', { name: 'Las controleren · L-004' })).toBeVisible();
  await checkAll(page);
  await page.getByRole('button', { name: 'Opslaan en naar rapportage' }).click();
  await expect(page.locator('.demo-work-heading h2')).toHaveText('Rapportage');
}
test.beforeEach(({ baseURL }) => {
  if (!baseURL || !['127.0.0.1', 'localhost'].includes(new URL(baseURL).hostname)) throw new Error('Public demo tests require loopback.');
});
test('one click saves only untouched proposals, preserves a deviation, and advances to the correct task', async ({ page }) => {
  const requests = await isolatedDemo(page);
  const stored = () => page.evaluate(() => localStorage.getItem('wip.public-demo.v1:inspectie'));
  await page.goto('/demo/?scenario=inspectie&step=3&lang=nl');
  await page.getByRole('button', { name: 'Volgende las controleren', exact: true }).click();
  const confirm = (count: number) => page.getByRole('button', { name: `Groen bevestigen en opslaan (${count})`, exact: true });
  await expect(confirm(3)).toBeEnabled();
  await expect(page.locator('.demo-result-options label.selected.conform')).toContainText('Conform (voorstel)');
  await expect(page.locator('.demo-check-nav .proposed')).toHaveCount(3);
  await expect(page.locator('.demo-check-nav .complete')).toHaveCount(0);
  await page.getByRole('button', { name: 'Volgend controlepunt' }).click();
  await page.getByRole('radio', { name: 'Afwijking' }).check();
  await expect(confirm(2)).toBeDisabled();
  await page.getByLabel('Toelichting', { exact: true }).fill('Afwijking L-003');
  await expect(confirm(2)).toBeDisabled();
  await page.getByRole('button', { name: 'Voorbeeldbewijs gebruiken' }).click();
  await expect(confirm(2)).toBeEnabled();
  expect(await stored()).toBeNull();
  await confirm(2).click();
  await expect(page.locator('.demo-inspection h2')).toContainText('L-004');
  await expect(confirm(3)).toBeEnabled();
  const first = JSON.parse((await stored())!);
  expect(first.welds[2].answers).toMatchObject({
    identification: { result: 'conform' }, surface: { result: 'not_conform', note: 'Afwijking L-003' }, dimensions: { result: 'conform' },
  });
  expect(first.welds[2].answers.surface.evidence).toHaveLength(1);
  expect(first.welds[3].answers.surface.result).toBeFalsy();
  await confirm(3).click();
  await expect(page.locator('.demo-weld-row')).toHaveCount(1);
  await expect(page.locator('.demo-weld-row')).toContainText('L-003');
  const second = JSON.parse((await stored())!);
  expect(second.welds[2].answers).toEqual(first.welds[2].answers);
  expect(second.welds[3].answers).toMatchObject({
    identification: { result: 'conform' }, surface: { result: 'conform' }, dimensions: { result: 'conform' },
  });
  expect(requests).toEqual([]);
});

test('a failed green save keeps suggestions unconfirmed and retries to the next weld and report', async ({ page }) => {
  const requests = await isolatedDemo(page);
  await page.goto('/demo/?scenario=inspectie&step=3&lang=nl');
  await page.getByRole('button', { name: 'Volgende las controleren', exact: true }).click();
  const accept = page.getByRole('button', { name: 'Groen bevestigen en opslaan (3)', exact: true });
  await page.evaluate(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'wip.public-demo.v1:inspectie') {
        Storage.prototype.setItem = set;
        throw new DOMException('Full', 'QuotaExceededError');
      }
      return set.call(this, key, value);
    };
  });
  await accept.click();
  await expect(page.getByText(/Bewaren in deze browser is niet gelukt/)).toBeVisible();
  await expect(page.locator('.demo-check-nav .proposed')).toHaveCount(3);
  await expect(page.locator('.demo-inspection h2')).toContainText('L-003');
  expect(await page.evaluate(() => localStorage.getItem('wip.public-demo.v1:inspectie'))).toBeNull();
  await accept.click();
  await expect(page.locator('.demo-inspection h2')).toContainText('L-004');
  await expect(page.getByText('Las L-003 opgeslagen.', { exact: true })).toBeVisible();
  await accept.click();
  await expect(page.locator('.demo-work-heading h2')).toHaveText('Rapportage');
  await expect(page.getByRole('button', { name: 'Demovrijgave voorbereiden' })).toBeDisabled();
  await page.reload();
  await expect(page.locator('.demo-report-weld')).toHaveCount(4);
  expect(requests).toEqual([]);
});
test('untouched example keeps the selected weld and evidence after reload and language changes', async ({ page }) => {
  const requests = await isolatedDemo(page);
  await page.goto('/demo/?scenario=herstel&step=3&lang=de');
  await page.getByRole('button', { name: /^Abweichungen/ }).click();
  await page.locator('.demo-weld-row').filter({ hasText: 'L-003' }).getByRole('button').click();
  const weldId = new URL(page.url()).searchParams.get('weld');
  expect(weldId).toBeTruthy();
  async function expectSameDetail() {
    await expect(page.locator('.demo-inspection .demo-work-heading h2')).toContainText('L-003');
    expect(new URL(page.url()).searchParams.get('weld')).toBe(weldId);
    const image = page.locator('.demo-history-card img').first();
    await expect(image).toBeVisible();
    expect(await image.evaluate(async element => {
      const picture = element as HTMLImageElement;
      await picture.decode();
      return { width: picture.naturalWidth, height: picture.naturalHeight };
    })).toEqual({ width: 640, height: 360 });
    expect(await page.evaluate(() => localStorage.getItem('wip.public-demo.v1:herstel'))).toBeNull();
  }
  await expectSameDetail();
  await page.reload();
  await expectSameDetail();
  await page.locator('.wip-language-select select').selectOption('en');
  await expect(page.locator('.wip-language-select select')).toHaveValue('en');
  await expectSameDetail();
  await page.reload();
  await expectSameDetail();
  expect(requests).toEqual([]);
});
test('built-in non-ASCII evidence decodes after saving and in the printable report', async ({ page }) => {
  const requests = await isolatedDemo(page);
  async function expectDecoded(selector: string) {
    const image = page.locator(selector).first();
    await expect(image).toBeVisible();
    expect(await image.evaluate(async element => {
      const picture = element as HTMLImageElement;
      await picture.decode();
      return { complete: picture.complete, width: picture.naturalWidth, height: picture.naturalHeight };
    })).toEqual({ complete: true, width: 640, height: 360 });
  }
  await page.goto('/demo/?scenario=inspectie&step=3&lang=nl');
  await page.getByRole('button', { name: 'Volgende las controleren', exact: true }).click();
  await page.getByRole('button', { name: 'Voorbeeldbewijs gebruiken', exact: true }).click();
  await expectDecoded('.demo-evidence img');
  await page.getByRole('button', { name: 'Tussentijds opslaan', exact: true }).click();
  await expect(page.getByText('Demo bewaard in deze browser.', { exact: true })).toBeVisible();
  // Reopen the exact bytes persisted by the previous deployed version as well.
  await page.evaluate(() => {
    const key = 'wip.public-demo.v1:inspectie';
    const saved = JSON.parse(localStorage.getItem(key)!);
    for (const weld of saved.welds) {
      for (const answer of Object.values(weld.answers) as Array<{ evidence: Array<{ data: string }> }>) {
        for (const item of answer.evidence) {
          const svg = new TextDecoder().decode(Uint8Array.from(atob(item.data.split(',')[1]), value => value.charCodeAt(0)));
          item.data = 'data:image/svg+xml;base64,' + btoa(svg);
        }
      }
    }
    localStorage.setItem(key, JSON.stringify(saved));
  });
  await page.reload();
  await expectDecoded('.demo-evidence img');
  await page.locator('.demo-steps button').nth(3).click();
  await expectDecoded('#demo-print-report img');
  await page.emulateMedia({ media: 'print' });
  await expectDecoded('#demo-print-report img');
  await expect(page.locator('.demo-print-repeat')).toHaveText('DEMO');
  expect(requests).toEqual([]);
});
test('demo starts a project, carries explicit basis, saves a draft and resumes without any API', async ({ page }) => {
  const requests = await isolatedDemo(page);
  await page.goto('/demo/?lang=nl');
  await page.getByTestId('demo-scenario-project').click();
  await page.getByLabel('Projectnummer', { exact: true }).fill('DEMO-TEST-1');
  await page.getByLabel('Projectnaam', { exact: true }).fill('Browser test example');
  await page.getByLabel('Opdrachtgever', { exact: true }).fill('Fictieve opdrachtgever');
  await page.getByRole('button', { name: 'Verder naar uitgangspunten' }).click();
  await expect(page.getByRole('combobox', { name: 'Uitvoeringsklasse', exact: true })).toHaveValue('');
  await expect(page.getByRole('combobox', { name: 'Inspectietemplate', exact: true })).toHaveValue('');
  await page.getByRole('combobox', { name: 'Uitvoeringsklasse', exact: true }).selectOption('EXC2');
  await page.getByRole('combobox', { name: 'Inspectietemplate', exact: true }).selectOption('demo-vt-1');
  await page.getByLabel('Tekening en revisie', { exact: true }).fill('DEMO-T01 rev. B');
  await page.getByRole('button', { name: 'Opslaan en naar lassen' }).click();
  await page.getByRole('button', { name: 'Las toevoegen', exact: true }).first().click();
  await page.getByLabel('Lasnummer', { exact: true }).fill('L-001');
  await page.getByLabel('Locatie of samenstelling').fill('Kolomvoet');
  await page.getByRole('button', { name: 'Opslaan en controleren' }).click();
  await expect(page.getByRole('radio', { name: 'Conform', exact: true })).not.toBeChecked();
  await page.getByRole('radio', { name: 'Conform', exact: true }).check();
  await page.locator('input[type=file]').setInputFiles({ name: 'demo-checkpoint.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+xScsAAAAASUVORK5CYII=', 'base64') });
  await expect(page.locator('.demo-evidence').getByAltText('demo-checkpoint.png')).toBeVisible();
  await page.getByRole('button', { name: 'Tussentijds opslaan' }).click();
  await expect(page.getByText('Demo bewaard in deze browser.', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.locator('.demo-evidence').getByAltText('demo-checkpoint.png')).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Conform', exact: true })).toBeChecked();
  await expect(page.locator('.demo-green-proposals')).toHaveCount(0);
  await page.getByRole('button', { name: 'Volgend controlepunt' }).click();
  await expect(page.getByRole('radio', { name: 'Conform', exact: true })).not.toBeChecked();
  await expect(page.getByRole('button', { name: 'Opslaan en naar rapportage' })).toBeDisabled();
  expect(await page.evaluate(() => localStorage.getItem('nen1090.session'))).toBe('existing-account-sentinel');
  expect(requests).toEqual([]);
});
test('next-weld journey, individual acknowledgements and separate demo release with source invalidation', async ({ page }) => {
  const requests = await isolatedDemo(page);
  await completeInspectionScenario(page);
  const review = page.getByRole('button', { name: 'Demobeoordeling vastleggen', exact: true });
  const release = page.getByRole('button', { name: 'Demovrijgave voorbereiden', exact: true });
  await expect(review).toBeDisabled(); await expect(release).toBeDisabled();
  for (const checkbox of await page.locator('.demo-check-label input').all()) await checkbox.check();
  await expect(review).toBeEnabled(); await expect(release).toBeDisabled();
  await review.click(); await expect(release).toBeEnabled(); await release.click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Demovrijgave bevestigen', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Demovrijgave vastgelegd', exact: true })).toBeDisabled();
  await expect(page.locator('#demo-print-report')).toContainText('DEMO');
  await expect(page.locator('#demo-print-report')).toContainText('Geen officiële status');
  await page.evaluate(() => { window.print = () => { document.documentElement.dataset.demoPrintCalled = 'true'; }; });
  await page.getByRole('button', { name: 'Afdrukken / opslaan als PDF' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-demo-print-called', 'true');
  await expect(page).toHaveTitle(/^DEMO-Staalhal-Noord-Voorbeeld-Bouwbedrijf-/);
  await page.locator('.demo-steps button').nth(1).click();
  await page.getByLabel('Tekening en revisie', { exact: true }).fill('DEMO-T01 rev. C');
  await page.getByRole('button', { name: 'Opslaan en naar lassen' }).click();
  await page.locator('.demo-steps button').nth(3).click();
  await expect(page.locator('.demo-report-controls')).toContainText('De brongegevens zijn gewijzigd.');
  await expect(page.getByRole('button', { name: 'Demovrijgave voorbereiden', exact: true })).toBeDisabled();
  expect(requests).toEqual([]);
});
test('repair needs evidence, preserves original finding and starts a blank reinspection', async ({ page }) => {
  const requests = await isolatedDemo(page);
  await page.goto('/demo/?scenario=herstel&step=3&lang=nl');
  await expect(page.getByRole('button', { name: /^Afwijkingen/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.demo-weld-row')).toContainText('L-003');
  await expect(page.locator('.demo-footer')).toContainText('4 lassen · 1 open');
  await expect(page.locator('.demo-toolbar')).toContainText('Afwijking bij L-003 openen');
  await page.getByRole('button', { name: 'Afwijking opvolgen', exact: true }).click();
  await page.getByRole('button', { name: 'Herstel vastleggen', exact: true }).click();
  const repairUrl = page.url();
  await page.getByLabel('Omschrijving herstel', { exact: true }).fill('Fictieve onregelmatigheid verwijderd; opnieuw gecontroleerd.');
  await page.getByRole('button', { name: 'Herstel opslaan en herinspecteren' }).click();
  await expect(page.getByRole('alert')).toContainText('ten minste één bewijsbestand');
  await page.getByRole('button', { name: 'Voorbeeldbewijs gebruiken' }).click();
  await page.getByRole('button', { name: 'Herstel opslaan en herinspecteren' }).click();
  await expect(page.getByRole('heading', { name: 'Herinspectie · L-003' })).toBeVisible();
  await expect(page.locator('.demo-green-proposals')).toHaveCount(0);
  await expect(page.getByRole('radio', { name: 'Conform', exact: true })).not.toBeChecked();
  await expect(page.getByRole('button', { name: 'Opslaan en naar rapportage' })).toBeDisabled();
  await page.getByRole('button', { name: 'Terug naar de laslijst' }).click();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Herinspectie 1', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.demo-weld-row')).toContainText('L-003');
  await page.getByRole('button', { name: 'Herinspectie openen', exact: true }).click();
  await checkAll(page);
  await page.getByRole('button', { name: 'Opslaan en naar rapportage' }).click();
  await expect(page.locator('#demo-print-report')).toContainText('DEMO: zichtbare onregelmatigheid');
  await expect(page.locator('#demo-print-report')).toContainText('Fictieve onregelmatigheid verwijderd');
  await page.locator('.demo-steps button').nth(2).click();
  await expect(page.getByRole('button', { name: /^Alle lassen / })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.demo-weld-row')).toHaveCount(4);
  await expect(page.locator('.demo-footer')).toContainText('4 lassen · 0 open');
  await expect(page.getByRole('button', { name: 'Naar rapportage' })).toBeVisible();
  // A stale repair URL must not start another repair of a now conforming weld.
  await page.goto(repairUrl);
  await expect(page.getByRole('heading', { name: 'Herinspectie · L-003' })).toBeVisible();
  await expect(page.getByLabel('Omschrijving herstel', { exact: true })).toHaveCount(0);
  expect(requests).toEqual([]);
});
test('browser back asks before discarding input, local storage failure keeps the form and reset is scoped', async ({ page }) => {
  const requests = await isolatedDemo(page);
  await page.goto('/demo/?lang=nl');
  await page.getByTestId('demo-scenario-project').click();
  await page.getByLabel('Projectnaam', { exact: true }).fill('Unsaved project');
  await page.goBack();
  await expect(page.getByRole('dialog')).toContainText('Niet-opgeslagen invoer verlaten?');
  await page.getByRole('button', { name: 'Annuleren', exact: true }).click();
  await expect(page.getByLabel('Projectnaam', { exact: true })).toHaveValue('Unsaved project');
  await page.getByLabel('Projectnummer', { exact: true }).fill('DEMO-BACK');
  const customer = page.getByLabel('Opdrachtgever', { exact: true });
  await customer.fill('Example');
  // Continue typing without re-focusing the input after the closing paint.
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  await page.keyboard.insertText(' BV');
  await expect(customer).toHaveValue('Example BV');
  await expect(page.getByLabel('Projectnummer', { exact: true })).toHaveValue('DEMO-BACK');
  await expect(page.getByLabel('Projectnaam', { exact: true })).toHaveValue('Unsaved project');
  await page.evaluate(() => { const native = Storage.prototype.setItem; Storage.prototype.setItem = function(key, value) { if (key.startsWith('wip.public-demo.')) throw new DOMException('Blocked', 'QuotaExceededError'); native.call(this, key, value); }; });
  await page.getByRole('button', { name: 'Verder naar uitgangspunten' }).click();
  await expect(page.getByRole('alert')).toContainText('Bewaren in deze browser is niet gelukt.');
  await expect(page.getByLabel('Projectnaam', { exact: true })).toHaveValue('Unsaved project');
  page.on('dialog', dialog => dialog.accept());
  await page.reload();
  await page.evaluate(() => localStorage.setItem('wip.public-demo.v1:herstel', 'different-example-sentinel'));
  await page.getByRole('button', { name: 'Opnieuw beginnen', exact: true }).click();
  await page.getByRole('button', { name: 'Dit voorbeeld terugzetten', exact: true }).click();
  expect(await page.evaluate(() => localStorage.getItem('wip.public-demo.v1:herstel'))).toBe('different-example-sentinel');
  expect(requests).toEqual([]);
});
test('new-weld and inspection deep links require the explicit project basis', async ({ page }) => {
  const requests = await isolatedDemo(page);
  await page.goto('/demo/?scenario=project&step=3&view=new&lang=nl');
  await expect(page.getByRole('heading', { name: 'Vul eerst de uitgangspunten aan.' })).toBeVisible();
  await expect(page.getByLabel('Lasnummer', { exact: true })).toHaveCount(0);
  await page.goto('/demo/?scenario=inspectie&step=3&lang=nl');
  await page.getByRole('button', { name: 'Volgende las controleren', exact: true }).click();
  await page.getByRole('button', { name: 'Tussentijds opslaan' }).click();
  await expect(page.getByText('Demo bewaard in deze browser.', { exact: true })).toBeVisible();
  await page.evaluate(() => { const key = 'wip.public-demo.v1:inspectie'; const state = JSON.parse(localStorage.getItem(key)!); state.project.template = ''; localStorage.setItem(key, JSON.stringify(state)); });
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Vul eerst de uitgangspunten aan.' })).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Conform', exact: true })).toHaveCount(0);
  expect(requests).toEqual([]);
});
for (const language of ['nl', 'de', 'en'] as const) test(`${language}: mobile layout, language changes preserve input and signup keeps locale`, async ({ page }) => {
  const requests = await isolatedDemo(page);
  const words = { nl: { choose: 'Ervaar de hele inspectieflow.', number: 'Projectnummer', name: 'Projectnaam', basis: 'Verder naar uitgangspunten' }, de: { choose: 'Erleben Sie den gesamten Prüfablauf.', number: 'Projektnummer', name: 'Projektname', basis: 'Weiter zu den Grundlagen' }, en: { choose: 'Experience the complete inspection workflow.', number: 'Project number', name: 'Project name', basis: 'Continue to project basis' } };
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/demo/?lang=' + language);
  await expect(page.getByRole('heading', { name: words[language].choose })).toBeVisible();
  await page.getByTestId('demo-scenario-project').click();
  await page.getByLabel(words[language].name, { exact: true }).fill('Project <Example & Test>');
  const nextLanguage = language === 'nl' ? 'de' : language === 'de' ? 'en' : 'nl';
  await page.locator('.wip-language-select select').selectOption(nextLanguage);
  await expect(page.getByLabel(words[nextLanguage].name, { exact: true })).toHaveValue('Project <Example & Test>');
  expect(await page.locator('.demo-header-actions a.btn-primary').getAttribute('href')).toContain('lang=' + nextLanguage);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(requests).toEqual([]);
});

for (const [locale, filter, action] of [
  ['nl', 'Afwijkingen', 'Afwijking bij L-003 openen'],
  ['en', 'Nonconformities', 'Open finding for L-003'],
  ['de', 'Abweichungen', 'Abweichung bei L-003 öffnen'],
]) test(`${locale}: repair example starts with an actionable weld on a narrow phone`, async ({ page }) => {
  const requests = await isolatedDemo(page);
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/demo/?lang=' + locale);
  await page.getByTestId('demo-scenario-herstel').click();
  await expect(page.locator('.demo-filter-tabs [aria-pressed=true]')).toContainText(filter);
  await expect(page.locator('.demo-guide')).toContainText('L-003');
  await expect(page.locator('.demo-weld-row')).toHaveCount(1);
  await expect(page.getByRole('button', { name: action })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(await page.locator('.demo-steps button').evaluateAll(buttons =>
    buttons.every(button => button.scrollWidth <= button.clientWidth))).toBe(true);
  await page.getByRole('searchbox').fill('NO MATCH');
  await expect(page.locator('.demo-weld-row')).toHaveCount(0);
  await expect(page.getByRole('button', { name: action })).toHaveCount(0);
  await page.locator('.demo-empty button').click();
  await expect(page.getByRole('searchbox')).toHaveValue('');
  await expect(page.locator('.demo-weld-row')).toHaveCount(4);
  await page.getByRole('button', { name: action }).click();
  await expect(page.locator('.demo-inspection h2')).toContainText('L-003');
  expect(requests).toEqual([]);
});

test('mobile setup validates the project first and each weld keeps its own defaults in the report', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const requests = await isolatedDemo(page);
  await page.goto('/demo/?scenario=project&step=2&lang=nl');
  const field = (name: string) => page.getByLabel(name, { exact: true });
  const basis = page.locator('.demo-steps button').nth(1);
  await field('Projectnummer').fill('P-001');
  await basis.click();
  await expect(field('Projectnummer')).toHaveValue('P-001');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await field('Projectnaam').fill('Testhal');
  await field('Opdrachtgever').fill('Demo');
  await basis.click();
  await page.getByRole('combobox', { name: 'Uitvoeringsklasse', exact: true }).selectOption('EXC2');
  await page.getByRole('combobox', { name: 'Inspectietemplate', exact: true }).selectOption('demo-vt-1');
  async function setDefaults(code: string) {
    await field('Tekening en revisie').fill('TEK-' + code);
    await page.locator('.demo-form-details summary').click();
    await field('WPS').fill('WPS-' + code);
    await field('Materiaal').fill('Materiaal-' + code);
    await field('Lasser').fill('Lasser-' + code);
    await page.getByRole('button', { name: 'Opslaan en naar lassen' }).click();
  }
  async function addWeld(code: string) {
    await page.getByRole('button', { name: 'Las toevoegen', exact: true }).first().click();
    await field('Lasnummer').fill('LAS-' + code);
    await page.getByRole('button', { name: 'Opslaan en controleren' }).click();
    await checkAll(page);
    await page.getByRole('button', { name: 'Opslaan en naar rapportage' }).click();
  }
  await setDefaults('A');
  await addWeld('A');
  await basis.click();
  await setDefaults('B');
  await expect(page.locator('.demo-weld-row')).toContainText('WPS-A');
  await page.locator('.demo-weld-row button').click();
  await expect(page.locator('.demo-inspection .demo-inherited')).toContainText('Lasser-A');
  await page.getByRole('button', { name: 'Terug naar de laslijst' }).click();
  await addWeld('B');
  await expect(page.locator('.demo-report-weld')).toHaveCount(2);
  await page.reload();
  for (const code of ['A', 'B']) {
    const row = page.locator('.demo-report-weld').filter({ hasText: 'LAS-' + code });
    for (const label of ['TEK-', 'WPS-', 'Materiaal-', 'Lasser-']) {
      await expect(row.locator('.demo-report-basis')).toContainText(label + code);
    }
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(requests).toEqual([]);
});

test('two demo tabs detect stale data, block printing and preserve an independent draft', async ({page,context}) => {
  const requests = await isolatedDemo(page);
  const peer = await context.newPage();
  const base = '/demo/?scenario=inspectie&step=3&lang=nl&view=new';
  await page.goto(base);
  await peer.goto(base);
  await page.getByLabel('Lasnummer',{exact:true}).fill('L-006');
  await peer.getByLabel('Lasnummer',{exact:true}).fill('L-005');
  await peer.getByRole('button',{name:'Opslaan en nog een las'}).click();
  await expect(page.locator('.demo-conflict')).toContainText('L-005');
  await page.getByRole('button',{name:'Opslaan en nog een las'}).click();
  await expect(page.getByLabel('Lasnummer',{exact:true})).toHaveValue('L-006');
  await page.getByRole('button',{name:'Actualiseren en invoer behouden'}).click();
  await expect(page.getByLabel('Lasnummer',{exact:true})).toHaveValue('L-006');
  await page.getByRole('button',{name:'Opslaan en nog een las'}).click();
  await expect(page.locator('.demo-footer')).toContainText('6 lassen');
  await peer.locator('.demo-steps button').nth(3).click();
  await peer.evaluate(()=>{window.print=()=>{document.title='stale print';};});
  await peer.locator('.demo-print-now').click();
  await expect(peer).not.toHaveTitle('stale print');
  await peer.reload();
  await expect(peer.locator('#demo-print-report')).toContainText('L-005');
  await expect(peer.locator('#demo-print-report')).toContainText('L-006');
  await peer.close();
  expect(requests).toEqual([]);
});

test('duplicate correction clears the error, refocuses and advances the counter', async ({page}) => {
  await isolatedDemo(page);
  await page.goto('/demo/?scenario=inspectie&step=3&lang=nl&view=new');
  const field = page.getByLabel('Lasnummer',{exact:true});
  const save = page.getByRole('button',{name:'Opslaan en nog een las'});
  await field.fill('L-001');
  await save.click();
  await expect(page.getByRole('alert')).toContainText('Dit lasnummer bestaat al');
  await field.fill('L-005');
  await save.click();
  await expect(page.getByText('Las L-005 opgeslagen.')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(field).toBeFocused();
  await expect(field).toHaveValue('');
});

test('mobile question, unfinished finding and keyboard focus remain reachable', async ({page}) => {
  await isolatedDemo(page);
  await page.setViewportSize({width:360,height:640});
  await page.goto('/demo/?scenario=inspectie&step=3&lang=nl');
  await page.getByRole('button',{name:'Volgende las controleren'}).click();
  await page.getByRole('radio',{name:'Conform',exact:true}).check();
  await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
  await page.getByRole('button',{name:'Volgend controlepunt'}).click();
  await expect(page.locator('.demo-control h3')).toBeFocused();
  await expect(page.locator('.demo-result-options')).toBeInViewport({ratio:1});
  await page.getByRole('radio',{name:'Afwijking'}).check();
  await page.getByRole('button',{name:'Volgend controlepunt'}).click();
  await page.getByRole('radio',{name:'Conform',exact:true}).check();
  await page.locator('.demo-missing').click();
  await expect(page.locator('.demo-control h3')).toHaveText('Visuele controle');
});

test('reopening needs a reason and each earlier basis must be accepted before review', async ({page}) => {
  await isolatedDemo(page);
  await completeInspectionScenario(page);
  for (const box of await page.locator('.demo-check-label input').all()) await box.check();
  await page.getByRole('button',{name:'Demobeoordeling vastleggen'}).click();
  await page.getByRole('button',{name:'Demovrijgave voorbereiden'}).click();
  await page.getByRole('button',{name:'Demovrijgave bevestigen'}).click();
  await expect(page.locator('.demo-footer')).toContainText('Demovrijgave vastgelegd');
  await page.locator('.demo-check-label input').first().click();
  await expect(page.getByRole('button',{name:'Terug naar concept'})).toBeDisabled();
  await page.getByLabel('Reden voor heropening').fill('Revisie controleren');
  await page.getByRole('button',{name:'Terug naar concept'}).click();
  await expect(page.locator('.demo-history-card')).toContainText('Revisie controleren');
  await page.locator('.demo-steps button').nth(1).click();
  await page.getByLabel('Tekening en revisie',{exact:true}).fill('TEK-01 rev. C');
  await page.getByRole('button',{name:'Opslaan en naar lassen'}).click();
  await page.locator('.demo-steps button').nth(3).click();
  const changes = page.locator('.demo-basis-diff');
  await expect(changes).toHaveCount(4);
  const review = page.getByRole('button',{name:'Demobeoordeling vastleggen'});
  for (const box of (await page.locator('.demo-check-label input').all()).slice(-3)) await box.check();
  await expect(review).toBeDisabled();
  for (const box of await changes.locator('input').all()) await box.check();
  await expect(review).toBeEnabled();
  await expect(page.locator('.demo-report-basis').first()).toContainText('rev. B');
});
