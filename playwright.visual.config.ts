import { defineConfig } from '@playwright/test';

// Visual regression (§13.2): the menu and the Settings sheet at three viewport sizes in every
// colour scheme. Runs the built Electron app in a normal window (not kiosk): `pnpm test:visual`.
// Baselines live next to the spec; update them on purpose with `pnpm test:visual --update-snapshots`.
export default defineConfig({
  testDir: 'tests/visual',
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 120_000,
  expect: { toHaveScreenshot: { animations: 'disabled', maxDiffPixelRatio: 0.002 } },
  reporter: [['list']],
});
