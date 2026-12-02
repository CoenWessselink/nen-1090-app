import { test, expect } from '@playwright/test';

test.describe('auth + routing smoke', () => {
  test.beforeEach(async ({ page }) => {
    // Explicit unauthenticated API fixture. Real cookie/storage behaviour is
    // verified separately by approved-r01-live against PostgreSQL.
    await page.route('**/api/v1/auth/**', (route) =>
      route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({
          detail: 'E-mailadres of wachtwoord is onjuist.',
        }),
      }),
    );
  });
  test('login page opent stabiel', async ({ page }) => {
    await page.goto('/login', { waitUntil: 'networkidle' });
    await expect(page.locator('body')).toBeVisible();
    await expect(page.locator('body')).toContainText(
      /login|inloggen|email|wachtwoord/i,
    );
  });

  test('beschermde route gaat naar login indien niet ingelogd', async ({
    page,
  }) => {
    await page.goto('/dashboard', { waitUntil: 'domcontentloaded' });
    await page.waitForURL(/\/login(?:$|[?#])/, { timeout: 15_000 });
    await expect(page).toHaveURL(/\/login(?:$|[?#])/);
    await expect(page.locator('body')).toBeVisible();
  });

  test('verkeerde credentials houden gebruiker op login zonder harde crash', async ({
    page,
  }) => {
    await page.goto('/login', { waitUntil: 'networkidle' });

    const emailField = page
      .locator('input[type="email"], input[name="email"]')
      .first();
    const passwordField = page.locator('input[type="password"]').first();
    const submitButton = page
      .locator(
        'button[type="submit"], button:has-text("Login"), button:has-text("Inloggen")',
      )
      .first();

    await emailField.fill('wrong@example.com');
    await passwordField.fill('WrongPassword123!');
    await submitButton.click();

    await page.waitForLoadState('networkidle');
    await expect(page).toHaveURL(/\/login(?:$|[?#])/);
    await expect(page.getByRole('alert')).toContainText(
      /onjuist|ongeldig|inloggen mislukt/i,
    );
    await expect(page.locator('body')).toBeVisible();
    await expect(page.locator('body')).toContainText(
      /login|inloggen|email|wachtwoord|ongeldig|invalid|fout/i,
    );
  });
});
