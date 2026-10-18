import { defineConfig, devices } from '@playwright/test';

/**
 * E2E runs against a NON-production stack (API + web + test database).
 *   Local:  start the API (port 4000) and `next start` (port 3000), then `E2E_ALLOW_WRITES=true npm run e2e`
 *   CI:     see .github/workflows/ci.yml (starts both servers itself)
 * Specs that submit forms create real rows, so they refuse to run unless E2E_ALLOW_WRITES=true.
 */
const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000';
// Locally we reuse the installed Chrome; CI installs Playwright's Chromium.
const channel = process.env.CI ? undefined : process.env.E2E_CHANNEL || 'chrome';

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  use: { baseURL, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], channel } },
    { name: 'mobile', use: { ...devices['Pixel 7'], channel }, testIgnore: /a11y\.spec\.ts/ }
  ]
});
