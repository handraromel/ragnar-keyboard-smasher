import { contextBridge, ipcRenderer } from 'electron';
import {
  IPC,
  MAX_LOG_MESSAGE_LENGTH,
  type LogLevel,
  type RagnarShellApi,
} from '../shared/ipc-contract';

/** Minimal, typed, frozen bridge (§7.3). `ipcRenderer` itself is never exposed. */
const api: RagnarShellApi = {
  lock: () => ipcRenderer.invoke(IPC.lock) as Promise<void>,
  unlock: () => ipcRenderer.invoke(IPC.unlock) as Promise<void>,
  quit: () => ipcRenderer.invoke(IPC.quit) as Promise<void>,
  getLockState: () =>
    ipcRenderer.invoke(IPC.getLockState) as ReturnType<RagnarShellApi['getLockState']>,
  log: (level: LogLevel, message: string) => {
    ipcRenderer.send(IPC.log, level, String(message).slice(0, MAX_LOG_MESSAGE_LENGTH));
  },
  onSyntheticKey: (cb) => {
    const handler = (_event: unknown, code: unknown): void => {
      if (typeof code === 'string') cb(code);
    };
    ipcRenderer.on(IPC.syntheticKey, handler);
    return () => {
      ipcRenderer.removeListener(IPC.syntheticKey, handler);
    };
  },
};

contextBridge.exposeInMainWorld('ragnarShell', Object.freeze(api));
