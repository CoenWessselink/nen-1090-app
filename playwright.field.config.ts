import { defineConfig } from '@playwright/test';
import approved from './playwright.approved.config';

const url = new URL(process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:4173');
if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) {
  throw new Error('Field tests require a loopback frontend.');
}

export default defineConfig({
  ...approved,
  testMatch: 'field-offline.spec.ts',
  reporter: 'list',
  webServer: {
    command: `node node_modules/vite/bin/vite.js --strictPort --host ${url.hostname} --port ${url.port || '4173'}`,
    url: url.origin,
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
