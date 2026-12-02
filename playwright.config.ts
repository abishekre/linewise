import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 90_000,
  retries: 0,
  use: { baseURL: 'http://127.0.0.1:4329', trace: 'retain-on-failure' },
  webServer: {
    command: 'npx astro preview --port 4329 --host 127.0.0.1',
    url: 'http://127.0.0.1:4329/',
    reuseExistingServer: true,
    timeout: 60_000,
  },
  projects: [
    // Uses the installed Google Chrome (no browser download). Override with PW_CHANNEL=msedge.
    { name: 'desktop', use: { ...devices['Desktop Edge'], channel: process.env.PW_CHANNEL ?? 'chrome' } },
    { name: 'mobile', use: { ...devices['Pixel 7'], channel: process.env.PW_CHANNEL ?? 'chrome' } },
  ],
});
