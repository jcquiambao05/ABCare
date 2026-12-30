import { defineConfig } from '@playwright/test';

/** npm run test:browser. The app and its database are started by tests/browser/app.ts, and removed afterwards. */
export default defineConfig({
  testDir: 'tests/browser',
  outputDir: 'test-results',
  workers: 1, // one app and one database for all tests
  timeout: 30_000,
  reporter: 'list',
  use: { viewport: { width: 1440, height: 900 }, locale: 'en-PH', timezoneId: 'Asia/Manila', trace: 'retain-on-failure' },
});
