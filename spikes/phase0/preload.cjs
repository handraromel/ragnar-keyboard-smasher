'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('spike', Object.freeze({
  log: (text) => ipcRenderer.send('spike:log', String(text)),
  kiosk: (on) => ipcRenderer.send('spike:kiosk', Boolean(on)),
  quit: () => ipcRenderer.send('spike:quit'),
  info: () => ipcRenderer.invoke('spike:info'),
}));
