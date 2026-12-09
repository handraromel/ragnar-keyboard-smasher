import path from 'node:path';
import { app, ipcMain, Menu, powerMonitor, powerSaveBlocker, session } from 'electron';
import { createKioskDriver, installLockdown } from './lockdown';
import { LockManager } from './lock-manager';
import { Logger } from './logger';
import { registerIpc } from './ipc';
import { APP_ENTRY_URL, registerAppScheme, serveApp } from './protocol';
import { createMainWindow } from './window';

// The window class KWin rules match on (verified in the Phase 0 spike).
app.setName('ragnar-keyboard-smasher');
app.setDesktopName('ragnar-keyboard-smasher.desktop');

// Tests (and only unpackaged runs) get their own profile so they never touch real settings or
// collide with a running instance's single-instance lock.
if (!app.isPackaged && process.env.RAGNAR_USER_DATA) {
  app.setPath('userData', process.env.RAGNAR_USER_DATA);
  app.setPath('logs', path.join(process.env.RAGNAR_USER_DATA, 'logs'));
}

// Spike (c): without this switch Electron reports 0 speechSynthesis voices on Linux.
app.commandLine.appendSwitch('enable-speech-dispatcher');
registerAppScheme(); // must run before app.ready

const logger = new Logger(app.getPath('logs'));
// The dev server is honoured only when unpackaged.
const devUrl = app.isPackaged ? undefined : process.env.RAGNAR_DEV_URL;

process.on('uncaughtException', (err) => {
  logger.error(`uncaughtException: ${err.stack ?? err.message}`);
});
process.on('unhandledRejection', (reason) => {
  logger.error(
    `unhandledRejection: ${reason instanceof Error ? (reason.stack ?? reason.message) : String(reason)}`,
  );
});

let shuttingDown = false; // OS shutdown / logout / SIGTERM must never be blocked
let quitRequested = false; // set only by the (lock-checked) quit IPC
let lock: LockManager | undefined; // assigned once the window exists
const canQuit = (): boolean => shuttingDown || quitRequested || (lock?.unlocked ?? true);

function shutDown(reason: string): void {
  if (shuttingDown) return;
  logger.info(`Shutting down: ${reason}`);
  shuttingDown = true;
  app.quit();
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app
    .whenReady()
    .then(start)
    .catch((err: unknown) => {
      logger.error(
        `Startup failed: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`,
      );
      app.exit(1);
    });
}

function start(): void {
  Menu.setApplicationMenu(null); // removes ALL built-in accelerators (reload, zoom, devtools, quit)

  // Nothing in this app needs a permission; deny all of them.
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => {
    callback(false);
  });
  session.defaultSession.setPermissionCheckHandler(() => false);

  if (devUrl === undefined) serveApp(path.join(app.getAppPath(), 'dist'), logger);

  const win = createMainWindow();
  const lockManager = new LockManager(createKioskDriver(win, powerSaveBlocker, logger), {
    onError: (err, what) => {
      logger.error(`${what}: ${err instanceof Error ? err.message : String(err)}`);
    },
    onChange: (state) => {
      logger.info(`Lock state: ${state}`);
    },
  });

  lock = lockManager;
  installLockdown({ app, win, lock: lockManager, logger, canQuit });
  registerIpc({
    ipcMain,
    lock: lockManager,
    logger,
    devUrl,
    isMainWindowSender: (id) => !win.isDestroyed() && win.webContents.id === id,
    quitApp: () => {
      quitRequested = true;
      app.quit();
    },
  });

  app.on('second-instance', () => {
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  powerMonitor.on('shutdown', () => {
    shutDown('system shutdown');
  });
  process.on('SIGTERM', () => {
    shutDown('SIGTERM');
  });
  process.on('SIGINT', () => {
    shutDown('SIGINT');
  });

  // `ready-to-show` avoids a white flash; `did-finish-load` is the fallback so a window can never
  // stay hidden if that event does not arrive (e.g. software rendering).
  win.once('ready-to-show', () => {
    win.show();
  });
  win.webContents.once('did-finish-load', () => {
    if (!win.isVisible()) win.show();
  });
  win.loadURL(devUrl ?? APP_ENTRY_URL).catch((err: unknown) => {
    logger.error(`loadURL failed: ${err instanceof Error ? err.message : String(err)}`);
  });
  logger.info(`Started (${devUrl === undefined ? 'bundle' : `dev ${devUrl}`})`);
}
