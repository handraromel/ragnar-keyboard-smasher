import { defineConfig } from '@playwright/test';

// Smoke test of the PACKAGED app (release/linux-unpacked, built by `pnpm dist:linux`): fuses, asar
// loading, the app:// page. It cannot use Playwright's Electron driver (the fuse that disables
// --inspect also disables it), so it starts the binary and attaches over CDP.
// `pnpm test:packaged` opens a normal (not kiosk) window for a few seconds.
export default defineConfig({
  testDir: 'tests/packaged',
  workers: 1,
  retries: 0,
  timeout: 60_000,
  reporter: [['list']],
});
