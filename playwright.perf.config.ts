import { defineConfig } from '@playwright/test';

// Performance measurements (§10, §13.4). Real kiosk window on the real GPU, one test at a time.
// Run with `pnpm test:perf`; the numbers are copied into docs/performance.md.
export default defineConfig({
  testDir: 'tests/perf',
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 300_000,
  reporter: [['list']],
});
