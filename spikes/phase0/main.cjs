// Phase 0 spike host. Throwaway code: NOT part of the product. Plain CJS, no build step.
// Window settings mirror plan §7.1; kiosk calls mirror §7.2. Nothing here touches the network.
'use strict';
const { app, BrowserWindow, Menu, ipcMain } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const WATCHDOG_S = Number(process.env.SPIKE_TIMEOUT_S ?? 300); // safety net: always quits eventually
const label = (process.env.SPIKE_LABEL ?? 'run').replace(/[^\w.-]/g, '_');
const t0 = Date.now();
const resultsDir = path.join(__dirname, 'results');
fs.mkdirSync(resultsDir, { recursive: true });
const logFile = path.join(resultsDir, `${label}-${new Date().toISOString().replace(/[:.]/g, '-')}.log`);

function log(src, text) {
  const line = `${String(Date.now() - t0).padStart(7)} ms  [${src}] ${text}\n`;
  fs.appendFileSync(logFile, line);
  process.stdout.write(line);
}

// Same class/name the real app will use, so the KWin rule match can be verified (spike b).
app.setName('ragnar-keyboard-smasher');
app.setDesktopName('ragnar-keyboard-smasher.desktop');

if (!app.requestSingleInstanceLock()) app.quit();

let win = null;
let kiosk = false;

function setKiosk(on) {
  kiosk = on;
  win.setKiosk(on);
  win.setFullScreen(on);
  win.setAlwaysOnTop(on, 'screen-saver');
  log('main', `kiosk=${on} isFullScreen=${win.isFullScreen()} isKiosk=${win.isKiosk()}`);
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  win = new BrowserWindow({
    show: false,
    backgroundColor: '#000000',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      spellcheck: false,
    },
  });
  win.once('ready-to-show', () => win.show());
  win.webContents.on('before-input-event', (_e, i) => {
    if (i.type === 'keyDown' || i.type === 'keyUp') {
      log('main-input', `${i.type} code=${i.code} key=${JSON.stringify(i.key)} autoRepeat=${i.isAutoRepeat}`);
    }
  });
  win.on('leave-full-screen', () => log('main', 'event leave-full-screen'));
  win.on('enter-full-screen', () => log('main', 'event enter-full-screen'));
  win.on('blur', () => log('main', 'event blur'));
  win.on('focus', () => log('main', 'event focus'));

  ipcMain.on('spike:log', (_e, text) => log('page', String(text).slice(0, 500)));
  ipcMain.on('spike:kiosk', (_e, on) => setKiosk(Boolean(on)));
  ipcMain.on('spike:quit', () => {
    log('main', 'quit requested');
    app.quit();
  });
  ipcMain.handle('spike:info', () => ({
    logFile,
    watchdogS: WATCHDOG_S,
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    sessionType: process.env.XDG_SESSION_TYPE ?? null,
    desktop: process.env.XDG_CURRENT_DESKTOP ?? null,
    ozonePlatformFlag: app.commandLine.getSwitchValue('ozone-platform') || '(none)',
    appName: app.getName(),
  }));

  log('main', `start label=${label} electron=${process.versions.electron} chrome=${process.versions.chrome}`);
  log('main', `XDG_SESSION_TYPE=${process.env.XDG_SESSION_TYPE} WAYLAND_DISPLAY=${process.env.WAYLAND_DISPLAY} DISPLAY=${process.env.DISPLAY}`);
  log('main', `ozone-platform flag=${app.commandLine.getSwitchValue('ozone-platform') || '(none)'}`);
  void win.loadFile(path.join(__dirname, 'index.html'));

  setTimeout(() => {
    log('main', `watchdog fired after ${WATCHDOG_S}s: leaving kiosk and quitting`);
    if (win && !win.isDestroyed()) setKiosk(false);
    app.quit();
  }, WATCHDOG_S * 1000);
});

app.on('second-instance', () => win?.focus());
app.on('window-all-closed', () => app.quit());
