import { test, expect, type Page } from '@playwright/test';
const API = process.env.PLAYWRIGHT_API_URL || '';
const id = (number: number) => `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`;
test.beforeAll(() => {
  if (process.env.WELD_E2E_ALLOW_MUTATIONS !== '1' || !API || !['127.0.0.1', 'localhost', '[::1]'].includes(new URL(API).hostname)) throw new Error('R02 flow requires the disposable loopback API fixture.');
});
async function assess(page: Page) {
  await page.getByRole('button', { name: 'Conform', exact: true }).click();
  await page.getByRole('button', { name: 'Volgende controle', exact: true }).click();
  await page.getByRole('button', { name: 'Conform', exact: true }).click();
}
test('R02 two-stage setup, repeat weld entry, direct evidence and confirmed next-weld navigation persist through the real API', async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto('/login');
  await page.getByRole('button', { name: 'Inloggen met wachtwoord', exact: true }).click();
  await page.getByLabel('E-mail', { exact: true }).fill('e2e-admin@example.com');
  await page.getByLabel('Wachtwoord', { exact: true }).fill('QualityOnly!2026');
  await page.getByRole('button', { name: 'Inloggen', exact: true }).click();
  await expect(page.locator('.app-shell')).toBeVisible();
  await page.goto('/projecten/nieuw');
  await page.getByLabel('Projectnummer', { exact: true }).fill('R02-FLOW-001');
  await page.getByLabel('Projectnaam', { exact: true }).fill('R02 doorlopende lascontrole');
  await page.getByLabel('Opdrachtgever', { exact: true }).fill('Fictieve E2E opdrachtgever');
  await page.getByRole('button', { name: 'Verder naar uitgangspunten', exact: true }).click();
  await page.getByRole('combobox', { name: 'Uitvoeringsklasse', exact: true }).selectOption('EXC2');
  await page.getByRole('combobox', { name: 'Normsysteem', exact: true }).selectOption(id(400));
  await page.getByRole('combobox', { name: 'Normprofiel', exact: true }).selectOption(id(401));
  await page.getByRole('combobox', { name: 'Inspectietemplate', exact: true }).selectOption(id(402));
  await page.getByRole('button', { name: 'Opslaan en naar lassen', exact: true }).click();
  await expect(page).toHaveURL(/\/projecten\/[a-f0-9-]+\/lassen$/);
  const projectId = new URL(page.url()).pathname.split('/')[2];
  await page.getByRole('link', { name: 'Eerste las toevoegen', exact: true }).click();
  await page.getByLabel('Lasnummer *', { exact: true }).fill('R02-W001');
  await page.getByRole('button', { name: 'Opslaan en nog een las', exact: true }).click();
  await expect(page.getByText('Las R02-W001 is opgeslagen. Voeg nu de volgende las toe.', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Lasnummer *', { exact: true })).toHaveValue('');
  await page.getByLabel('Lasnummer *', { exact: true }).fill('R02-W002');
  await page.getByRole('button', { name: 'Opslaan', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Lassen controleren', exact: true })).toBeVisible();
  await page.getByRole('searchbox', { name: 'Zoeken', exact: true }).fill('R02-W');
  const listed = await page.request.get(`${API}/projects/${projectId}/welds`);
  expect(listed.ok()).toBe(true);
  const payload = await listed.json(); const welds = Array.isArray(payload) ? payload : payload.items;
  expect(welds).toHaveLength(2);
  expect(welds.every((weld: { template_id: string; status: string }) => weld.template_id === id(402) && weld.status === 'niet_gecontroleerd')).toBe(true);
  await page.getByRole('link', { name: 'Volgende las controleren', exact: true }).click();
  const firstWeldId = new URL(page.url()).pathname.split('/')[4];
  const firstPath = `${API}/projects/${projectId}/welds/${firstWeldId}/inspection`;
  await expect(page.getByRole('button', { name: 'Groen bevestigen en opslaan (2)', exact: true })).toBeEnabled();
  const uploaded = page.waitForResponse(response => response.request().method() === 'POST' && response.url().endsWith(`/welds/${firstWeldId}/photos`));
  await page.getByLabel('Foto bij dit controlepunt', { exact: true }).setInputFiles({ name: 'r02-controlepunt.png', mimeType: 'image/png', buffer: await page.screenshot({ clip: { x: 0, y: 0, width: 20, height: 20 } }) });
  const uploadResponse = await uploaded;
  expect(uploadResponse.ok(), await uploadResponse.text()).toBe(true);
  const [photo] = await uploadResponse.json();
  expect(photo.id).toBeTruthy();
  await expect(page.getByText('Geüpload en geselecteerd', { exact: true })).toBeVisible();
  await assess(page);
  const saved = page.waitForResponse(response => response.request().method() === 'PUT' && response.url() === firstPath);
  await page.getByRole('button', { name: 'Opslaan en volgende las', exact: true }).click();
  expect((await saved).ok()).toBe(true);
  await expect.poll(() => new URL(page.url()).pathname.split('/')[4]).not.toBe(firstWeldId);
  await expect(page).toHaveURL(/\/inspectie\?list=/);
  expect(new URLSearchParams(new URL(page.url()).searchParams.get('list') || '').get('q')).toBe('R02-W');
  const persisted = await (await page.request.get(firstPath)).json();
  expect(persisted.persisted).toBe(true);
  // Equal timestamps can put the saved criteria in either order. The photo
  // belongs to identification and must never migrate to the surface check.
  expect(persisted.checks).toEqual(expect.arrayContaining([
    expect.objectContaining({ criterion_key: 'IDENT', evidence_attachment_ids: [photo.id] }),
    expect.objectContaining({ criterion_key: 'SURFACE', evidence_attachment_ids: [] }),
  ]));
  await page.setViewportSize({ width: 390, height: 844 });
  const green = page.getByRole('button', { name: 'Groen bevestigen en opslaan (2)', exact: true });
  await expect(green).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await green.click();
  await expect(page).toHaveURL(new RegExp(`/projecten/${projectId}/ce-v2$`));
  await expect(page.getByRole('heading', { name: 'Rapportage', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Formeel vrijgeven', exact: true })).toBeDisabled();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Concept downloaden', exact: true })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});
