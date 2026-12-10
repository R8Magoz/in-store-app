import { defineConfig, devices } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { assertE2eApiAllowed, resolveTestDatabaseUrl } from './tests/e2e/test-db.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(root, 'backend', '.env') });

const testDbUrl = resolveTestDatabaseUrl();
const apiBase = process.env.E2E_API_BASE || 'http://127.0.0.1:4000';
const webBase = process.env.E2E_WEB_BASE || 'http://127.0.0.1:5173';
assertE2eApiAllowed(apiBase);

/** Isolated DB for the E2E API process — never the shared app DATABASE_URL. */
const e2eEnv = {
  ...process.env,
  DATABASE_URL: testDbUrl,
  DATABASE_URL_TEST: testDbUrl,
  TEST_DATABASE_URL: testDbUrl,
  AUTH_TEST_MODE: 'true',
  // Test-only value (tests/e2e/screenshots.spec.ts builds a daily email through the cron route).
  CRON_SHARED_SECRET: process.env.CRON_SHARED_SECRET || 'e2e-cron-secret-not-a-real-secret-32chars',
  PORT: process.env.PORT || '4000',
  CORS_ORIGIN: webBase,
};

const screenshotsOnly = process.env.SCREENSHOTS === '1';

/**
 * E2E_FRONTEND=preview builds the frontend once (into `dist-e2e`, with the dev-only brand kit
 * route that dialog.spec uses) and serves it with `vite preview` instead of the dev server.
 * CI uses it: pages load like production, with no on-demand transforms. `vite preview`
 * reuses the dev proxy for /api.
 */
const frontendCommand =
  process.env.E2E_FRONTEND === 'preview'
    ? 'npx vite build --outDir dist-e2e --emptyOutDir && npx vite preview --outDir dist-e2e --host 127.0.0.1 --port 5173 --strictPort'
    : 'npm run dev -- --host 127.0.0.1 --port 5173';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  globalSetup: './tests/e2e/global-setup.ts',
  testIgnore: screenshotsOnly ? [] : ['**/screenshots.spec.ts'],
  use: {
    baseURL: webBase,
    trace: 'on-first-retry',
    // A stuck action or navigation fails in seconds with its own message, instead of
    // waiting silently for the 3-minute test timeout.
    actionTimeout: 20_000,
    navigationTimeout: 30_000,
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'npm start',
      cwd: 'backend',
      url: `${apiBase.replace(/\/$/, '')}/api/health`,
      // Do not reuse a casual local API pointed at the shared DB.
      reuseExistingServer: process.env.E2E_REUSE_SERVER === '1',
      timeout: 120_000,
      env: e2eEnv,
    },
    {
      command: frontendCommand,
      cwd: 'frontend',
      url: webBase,
      reuseExistingServer: process.env.E2E_REUSE_SERVER === '1',
      timeout: 120_000,
      env: {
        ...process.env,
        VITE_API_BASE: '',
        VITE_DEV_ROUTES: '1',
      },
    },
  ],
});
