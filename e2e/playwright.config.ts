import { defineConfig, devices } from '@playwright/test';

// Needs a running app on an EMPTY database, seeded with SEED_ADMINS=quandn:e2e-pass-1,manhpct:e2e-pass-2
export default defineConfig({
  testDir: '.', workers: 1, fullyParallel: false, timeout: 40_000, reporter: 'list',
  use: { baseURL: process.env.BASE_URL ?? 'http://localhost:8080', locale: 'vi-VN', timezoneId: 'America/New_York', permissions: ['clipboard-read', 'clipboard-write'], screenshot: 'only-on-failure' },
  projects: [
    { name: 'desktop', testMatch: ['desktop.spec.ts', 'kpi.spec.ts'], use: { ...devices['Desktop Chrome'], viewport: { width: 1360, height: 860 } } },
    { name: 'iphone', testMatch: 'mobile.spec.ts', dependencies: ['desktop'], use: { ...devices['iPhone 14'], defaultBrowserType: 'chromium' } },
  ],
});
