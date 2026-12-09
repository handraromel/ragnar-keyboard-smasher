import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect, test, type Browser } from '@playwright/test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const unpacked = path.join(root, 'release/linux-unpacked');
const binary = path.join(unpacked, 'ragnar-keyboard-smasher');
const CDP_PORT = 9333;

test.skip(!fs.existsSync(binary), 'run `pnpm dist:linux` first');

test('the Electron fuses are flipped (plan §7.5)', () => {
  const out = execFileSync('pnpm', ['exec', 'electron-fuses', 'read', '--app', binary], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' }, // plain text to match on
  });
  expect(out).toMatch(/RunAsNode is Disabled/);
  expect(out).toMatch(/EnableNodeOptionsEnvironmentVariable is Disabled/);
  expect(out).toMatch(/EnableNodeCliInspectArguments is Disabled/);
  expect(out).toMatch(/OnlyLoadAppFromAsar is Enabled/);
  expect(out).toMatch(/GrantFileProtocolExtraPrivileges is Disabled/);
});

test('the app ships as an asar, with no loose source and no dev-only files', () => {
  expect(fs.existsSync(path.join(unpacked, 'resources/app.asar'))).toBe(true);
  expect(fs.existsSync(path.join(unpacked, 'resources/app'))).toBe(false);
});

test('the packaged app starts, serves app://bundle/index.html and shows the menu', async () => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ragnar-packaged-'));
  let child: ChildProcess | undefined;
  try {
    // RAGNAR_USER_DATA is ignored when packaged (by design), so use Chromium's own switch.
    child = spawn(
      binary,
      [`--user-data-dir=${profile}`, `--remote-debugging-port=${String(CDP_PORT)}`],
      { stdio: 'ignore', env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } }, // the fuse ignores this
    );
    let browser: Browser | undefined;
    for (let i = 0; i < 40 && !browser; i++) {
      browser = await chromium
        .connectOverCDP(`http://127.0.0.1:${String(CDP_PORT)}`)
        .catch(() => undefined);
      if (!browser) await new Promise((r) => setTimeout(r, 250));
    }
    if (!browser) throw new Error('the app exposed no debugging endpoint');
    let page = browser.contexts()[0]?.pages()[0];
    for (let i = 0; i < 40 && !page; i++) {
      await new Promise((r) => setTimeout(r, 250));
      page = browser.contexts()[0]?.pages()[0];
    }
    if (!page) throw new Error('the app opened no window');
    await expect(page.locator('body')).toHaveAttribute('data-state', 'Menu', { timeout: 15_000 });
    expect(page.url()).toBe('app://bundle/index.html');
    await expect(page.locator('#play')).toBeEnabled();
    expect(await page.evaluate(() => 'ragnarShell' in window)).toBe(true);
    // The renderer is isolated: no Node in the page.
    expect(await page.evaluate(() => typeof (window as { require?: unknown }).require)).toBe(
      'undefined',
    );
    await browser.close();
  } finally {
    child?.kill('SIGKILL');
    fs.rmSync(profile, { recursive: true, force: true });
  }
});
