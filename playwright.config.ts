import { defineConfig } from '@playwright/test';

// The desktop app goes fullscreen and always-on-top while locked, so tests run one at a time.
export default defineConfig({
  testDir: 'tests/e2e',
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
});
