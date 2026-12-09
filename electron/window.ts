import path from 'node:path';
import { app, BrowserWindow } from 'electron';

/** The hardened main window (§7.1). Shown only after `ready-to-show`: no white flash. */
export function createMainWindow(): BrowserWindow {
  return new BrowserWindow({
    show: false,
    width: 1280,
    height: 800,
    minWidth: 640,
    minHeight: 480,
    backgroundColor: '#000000',
    autoHideMenuBar: true,
    title: 'Ragnar the Keyboard Smasher',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      spellcheck: false,
      devTools: !app.isPackaged, // no devtools in production
    },
  });
}
