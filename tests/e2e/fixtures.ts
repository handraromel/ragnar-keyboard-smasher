import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import {
  _electron as electron,
  expect,
  type ElectronApplication,
  type Page,
} from '@playwright/test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const electronPath = createRequire(import.meta.url)('electron') as string;

export interface Launched {
  app: ElectronApplication;
  page: Page;
  /** Kills the app (the lock refuses a normal close) and removes its throwaway profile. */
  dispose(): Promise<void>;
}

export interface LaunchOptions {
  /** Install Playwright's fake clock before the app's scripts run (needs a reload). */
  fakeClock?: boolean;
  /** Reuse a profile directory (to test persistence across restarts). It is not deleted. */
  userDataDir?: string;
  /** Page script run before the app's own scripts on every load (needs a reload). */
  initScript?: string;
}

/** A fresh throwaway profile directory. */
export function newUserDataDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'ragnar-e2e-'));
}

/** Launches the BUILT app (`pnpm build` first) with a throwaway profile. */
export async function launchApp(options: LaunchOptions = {}): Promise<Launched> {
  const userData = options.userDataDir ?? newUserDataDir();
  const app = await electron.launch({
    executablePath: electronPath,
    args: ['.'],
    cwd: root,
    env: { ...process.env, RAGNAR_USER_DATA: userData },
  });
  const proc = app.process();
  const dispose = async (): Promise<void> => {
    // Chromium writes localStorage / IndexedDB lazily; SIGKILL would lose the last changes, which
    // breaks the restart tests. Flush first (best effort: the app may already be gone).
    await app
      .evaluate(({ session }) => session.defaultSession.flushStorageData())
      .catch(() => undefined);
    proc.kill('SIGKILL'); // the lock refuses a polite close, by design
    if (options.userDataDir === undefined) fs.rmSync(userData, { recursive: true, force: true });
  };
  try {
    const page = await app.firstWindow();
    if (options.initScript !== undefined) await page.addInitScript(options.initScript);
    if (options.fakeClock) await page.clock.install({ time: 0 });
    if (options.fakeClock || options.initScript !== undefined) await page.reload();
    await expect(page.locator('body')).toHaveAttribute('data-state', 'Menu');
    return { app, page, dispose };
  } catch (err) {
    await dispose();
    throw err;
  }
}

export async function appState(page: Page): Promise<string | null> {
  return page.locator('body').getAttribute('data-state');
}

export async function expectState(page: Page, state: string, timeout?: number): Promise<void> {
  await expect(page.locator('body')).toHaveAttribute(
    'data-state',
    state,
    timeout ? { timeout } : {},
  );
}

export interface WindowFacts {
  count: number;
  kiosk: boolean;
  fullScreen: boolean;
  alwaysOnTop: boolean;
  url: string;
  zoom: number;
}

export async function windowFacts(app: ElectronApplication): Promise<WindowFacts> {
  return app.evaluate(({ BrowserWindow }) => {
    const wins = BrowserWindow.getAllWindows();
    const win = wins[0];
    if (!win) throw new Error('no window');
    return {
      count: wins.length,
      kiosk: win.isKiosk(),
      fullScreen: win.isFullScreen(),
      alwaysOnTop: win.isAlwaysOnTop(),
      url: win.webContents.getURL(),
      zoom: win.webContents.getZoomFactor(),
    };
  });
}

/** Clicks Play and waits until the app is Locked and the window is really kiosk. */
export async function play(page: Page, app: ElectronApplication): Promise<void> {
  await page.click('#play');
  await expectState(page, 'Locked');
  await expect.poll(async () => (await windowFacts(app)).kiosk).toBe(true);
}
