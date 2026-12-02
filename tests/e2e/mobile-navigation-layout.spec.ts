import { expect, test } from '@playwright/test';

const filename = 'Project_19432_Constructietekening_Overzicht_BeganeGrond_Revisie_R03.pdf';

test.beforeEach(async ({ page, baseURL }) => {
  if (!baseURL || !['127.0.0.1', 'localhost', '[::1]'].includes(new URL(baseURL).hostname)) {
    throw new Error('Mobile shell layout fixtures must only run on a local application.');
  }
  // Explicit response fixtures for UI geometry/focus only. Authentication and
  // persistence remain covered by the separate real API/PostgreSQL suite.
  await page.route('**/api/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/v1/auth/me') {
      return route.fulfill({ json: {
        email: 'mobile-layout@example.test', canonical_role: 'platform_admin',
        tenant_id: 'layout-tenant', tenant: 'Layout fixture', name: 'Layout test',
      } });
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
