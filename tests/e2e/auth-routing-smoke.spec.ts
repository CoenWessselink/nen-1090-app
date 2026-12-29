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
    await expect(page.getByRole('heading', { name: 'Inloggen bij WeldInspectPro' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Inloggen met wachtwoord' })).toBeVisible();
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

    await page.getByRole('button', { name: 'Inloggen met wachtwoord', exact: true }).click();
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

  test('een verdwenen releasechunk geeft herstel zonder automatische herlaadlus', async ({ page }) => {
    let blockChunk = true;
    let chunkRequests = 0;
    let documentRequests = 0;
    page.on('request', (request) => {
      if (request.isNavigationRequest() && request.frame() === page.mainFrame()) {
        documentRequests += 1;
      }
    });
    // Reproduce an open tab requesting a hashed asset removed by a deployment.
    // This is a real production dynamic import, not a synthetic thrown error.
    await page.route('**/assets/ForgotPasswordPage-*.js', (route) => {
      chunkRequests += 1;
      return blockChunk
        ? route.fulfill({ status: 404, contentType: 'text/plain', body: 'Missing old release asset' })
        : route.continue();
    });
    await page.goto('/login', { waitUntil: 'networkidle' });
    await page.getByRole('link', { name: 'Wachtwoord vergeten?' }).click();
    await expect(page.getByRole('heading', { name: 'De pagina kon niet worden geladen' })).toBeVisible();
    await expect(page.getByRole('alert')).not.toContainText(/Unexpected Application Error|Failed to fetch|TypeError|\/assets\//);
    await expect(page.getByRole('alert')).toContainText('niet-opgeslagen wijzigingen');
    expect(documentRequests).toBe(1);
    expect(chunkRequests).toBe(1);

    // A continuing outage stays actionable after one deliberate reload; it
    // must not start repeated reloads or import requests on its own.
    await page.getByRole('button', { name: 'App opnieuw laden' }).click();
    await expect(page.getByRole('heading', { name: 'De pagina kon niet worden geladen' })).toBeVisible();
    expect(documentRequests).toBe(2);
    expect(chunkRequests).toBe(2);

    blockChunk = false;
    await page.getByRole('button', { name: 'App opnieuw laden' }).click();
    await expect(page.getByRole('heading', { name: 'Wachtwoord vergeten', exact: true })).toBeVisible();
    expect(documentRequests).toBe(3);
    expect(chunkRequests).toBe(3);
    await expect(page).toHaveURL(/\/forgot-password\?lang=nl$/);
  });
});
