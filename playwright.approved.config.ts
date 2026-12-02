import { defineConfig } from '@playwright/test';

const baseURL = process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:4173';
const endpoint = new URL(baseURL);
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: 'approved-r01-*.spec.ts',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [
    ['list'],
    ['json', { outputFile: 'test-results/approved-r01-results.json' }],
  ],
  use: {
    baseURL,
    extraHTTPHeaders: { Origin: baseURL },
    actionTimeout: 15_000,
    navigationTimeout: 20_000,
    browserName: 'chromium',
    viewport: { width: 1440, height: 1000 },
    launchOptions: executablePath
      ? {
          executablePath,
          args: JSON.parse(
            process.env.PLAYWRIGHT_CHROMIUM_ARGS || '[]',
          ) as string[],
        }
      : undefined,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `npm run preview -- --host ${endpoint.hostname} --port ${endpoint.port || '4173'}`,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
