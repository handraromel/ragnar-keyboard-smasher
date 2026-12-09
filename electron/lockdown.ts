import type { App, BrowserWindow, PowerSaveBlocker } from 'electron';
import { IPC } from '../shared/ipc-contract';
import type { KioskDriver, LockManager } from './lock-manager';
import type { Logger } from './logger';
import { isBlockedShortcut } from './shortcuts';

/** Refocus / re-enter-fullscreen pacing; mirrors REFOCUS_THROTTLE_MS in `src/core/config.ts`. */
const REFOCUS_THROTTLE_MS = 250;
/** How long to wait for the compositor to confirm a fullscreen change before carrying on. */
const FULLSCREEN_CONFIRM_MS = 1500;

function waitForFullScreen(win: BrowserWindow, wanted: boolean, logger: Logger): Promise<void> {
  if (win.isFullScreen() === wanted) return Promise.resolve();
  return new Promise((resolve) => {
    const done = (): void => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      if (wanted) win.removeListener('enter-full-screen', done);
      else win.removeListener('leave-full-screen', done);
      logger.warn(`Compositor did not confirm fullscreen=${String(wanted)} in time; continuing`);
      resolve();
    }, FULLSCREEN_CONFIRM_MS);
    if (wanted) win.once('enter-full-screen', done);
    else win.once('leave-full-screen', done);
  });
}

/** Kiosk = kiosk + fullscreen + always-on-top 'screen-saver' (§7.2, verified in the Phase 0 spike). */
export function createKioskDriver(
  win: BrowserWindow,
  powerSave: Pick<PowerSaveBlocker, 'start' | 'stop'>,
  logger: Logger,
): KioskDriver {
  let blockerId: number | null = null;
  return {
    async engage() {
      win.setKiosk(true);
      win.setFullScreen(true);
      win.setAlwaysOnTop(true, 'screen-saver');
      win.focus();
      blockerId ??= powerSave.start('prevent-display-sleep');
      await waitForFullScreen(win, true, logger);
    },
    async release() {
      if (blockerId !== null) powerSave.stop(blockerId);
      blockerId = null;
      win.setAlwaysOnTop(false);
      win.setKiosk(false);
      win.setFullScreen(false);
      await waitForFullScreen(win, false, logger);
    },
  };
}

export interface LockdownDeps {
  app: Pick<App, 'on'>;
  win: BrowserWindow;
  lock: LockManager;
  logger: Logger;
  /** False blocks window close and app quit. True when unlocked or the OS is shutting down. */
  canQuit: () => boolean;
}

/**
 * Wires every lockdown behaviour from §7.2 that is not the kiosk toggle itself. Everything keys
 * off `lock.state` (main's own copy), never off anything the renderer says.
 */
export function installLockdown({ app, win, lock, logger, canQuit }: LockdownDeps): void {
  const wc = win.webContents;

  // Alt+F4 / WM "Close" / xdotool: refused unless fully unlocked or the OS is shutting down.
  win.on('close', (event) => {
    if (!canQuit()) {
      event.preventDefault();
      logger.info('Window close refused while locked');
    }
  });
  app.on('before-quit', (event) => {
    if (!canQuit()) {
      event.preventDefault();
      logger.info('Quit refused while locked');
    }
  });

  // Leaving fullscreen while locked → re-enter on the next tick.
  let lastReenterAt = Number.NEGATIVE_INFINITY;
  win.on('leave-full-screen', () => {
    if (!lock.enforcing) return;
    const wait = Math.max(0, lastReenterAt + REFOCUS_THROTTLE_MS - Date.now());
    setTimeout(() => {
      if (lock.enforcing && !win.isDestroyed()) {
        lastReenterAt = Date.now();
        logger.info('Fullscreen left while locked; re-entering');
        win.setFullScreen(true);
      }
    }, wait);
  });

  // Focus lost (e.g. Alt+Tab slipped through) → take it back, throttled.
  let refocusTimer: ReturnType<typeof setTimeout> | null = null;
  let lastRefocusAt = Number.NEGATIVE_INFINITY;
  win.on('blur', () => {
    if (!lock.enforcing || refocusTimer !== null) return;
    const wait = Math.max(0, lastRefocusAt + REFOCUS_THROTTLE_MS - Date.now());
    refocusTimer = setTimeout(() => {
      refocusTimer = null;
      if (lock.enforcing && !win.isDestroyed()) {
        lastRefocusAt = Date.now();
        win.focus();
        win.moveTop();
      }
    }, wait);
  });

  // Chromium-internal shortcuts: swallow, but tell the renderer so it counts as input.
  wc.on('before-input-event', (event, input) => {
    if (lock.unlocked || !isBlockedShortcut(input)) return;
    event.preventDefault();
    if (input.type === 'keyDown' && !wc.isDestroyed()) wc.send(IPC.syntheticKey, input.code);
  });

  // Pinch / Ctrl+wheel zoom. The limits need a live frame, so set them after every load.
  wc.on('did-finish-load', () => {
    wc.setVisualZoomLevelLimits(1, 1).catch((err: unknown) => {
      logger.error(`setVisualZoomLevelLimits failed: ${String(err)}`);
    });
  });
  wc.on('zoom-changed', () => {
    wc.setZoomFactor(1);
  });

  // Navigation, new windows, webviews: all denied.
  wc.on('will-navigate', (event) => {
    event.preventDefault();
  });
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  wc.on('will-attach-webview', (event) => {
    event.preventDefault();
  });

  // A renderer crash must not expose the desktop: reload and stay in kiosk.
  wc.on('render-process-gone', (_event, details) => {
    if (details.reason === 'clean-exit') return; // normal shutdown, nothing to recover
    logger.error(`Renderer gone (${details.reason}, exit ${String(details.exitCode)}); reloading`);
    setTimeout(() => {
      if (!win.isDestroyed()) wc.reload();
    }, 250);
  });
}
