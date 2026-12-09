import {
  IPC,
  isLogLevel,
  MAX_LOG_MESSAGE_LENGTH,
  type ReportedLockState,
} from '../shared/ipc-contract';
import type { LockManager } from './lock-manager';
import type { Logger } from './logger';

/** The part of an IPC event this module reads. Electron's real events satisfy it. */
export interface IpcEventLike {
  senderFrame?: { url: string } | null;
  sender: { id: number };
}

export interface IpcMainLike {
  handle(channel: string, listener: (event: IpcEventLike, ...args: unknown[]) => unknown): void;
  on(channel: string, listener: (event: IpcEventLike, ...args: unknown[]) => void): void;
  removeHandler(channel: string): void;
  removeAllListeners(channel: string): void;
}

/** Is `url` the bundled app (`app://bundle/…`) or, in dev only, the exact dev-server origin? */
export function isTrustedUrl(url: string | undefined, devUrl: string | undefined): boolean {
  if (url === undefined) return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'app:' && parsed.host === 'bundle') return true;
    return devUrl !== undefined && parsed.origin === new URL(devUrl).origin;
  } catch {
    return false;
  }
}

export interface IpcDeps {
  ipcMain: IpcMainLike;
  lock: LockManager;
  logger: Logger;
  /** Dev server URL; only ever set when the app is not packaged. */
  devUrl: string | undefined;
  /** Only the main window's own webContents may talk to us. */
  isMainWindowSender: (webContentsId: number) => boolean;
  /** Sets the quit permission and quits. Called only after the lock check passed. */
  quitApp: () => void;
}

/** Registers every handler (§7.4). Each validates the sender and its payload. Returns a disposer. */
export function registerIpc(deps: IpcDeps): () => void {
  const { ipcMain, lock, logger } = deps;

  const trusted = (event: IpcEventLike, channel: string): boolean => {
    const ok =
      deps.isMainWindowSender(event.sender.id) && isTrustedUrl(event.senderFrame?.url, deps.devUrl);
    if (!ok)
      logger.error(`IPC ${channel} rejected: untrusted sender ${event.senderFrame?.url ?? '?'}`);
    return ok;
  };

  const handle = (channel: string, fn: () => unknown): void => {
    ipcMain.handle(channel, async (event) => {
      if (!trusted(event, channel)) throw new Error('Untrusted sender');
      try {
        return await fn();
      } catch (err) {
        logger.error(`IPC ${channel} failed: ${err instanceof Error ? err.message : String(err)}`);
        throw err;
      }
    });
  };

  handle(IPC.lock, async () => {
    await lock.lock(); // idempotent, serialized
  });
  handle(IPC.unlock, async () => {
    await lock.unlock();
  });
  handle(IPC.getLockState, (): ReportedLockState => lock.reported);
  handle(IPC.quit, () => {
    // Main's own state decides; a compromised renderer cannot quit while locked.
    if (!lock.unlocked) {
      logger.warn(`Quit refused: lock state is ${lock.state}`);
      throw new Error('Cannot quit while locked');
    }
    deps.quitApp();
  });

  ipcMain.on(IPC.log, (event, level, message) => {
    if (!trusted(event, IPC.log)) return;
    if (!isLogLevel(level) || typeof message !== 'string') {
      logger.warn('IPC log ignored: invalid payload');
      return;
    }
    logger.log(level, message.slice(0, MAX_LOG_MESSAGE_LENGTH), 'renderer');
  });

  return () => {
    for (const channel of [IPC.lock, IPC.unlock, IPC.quit, IPC.getLockState]) {
      ipcMain.removeHandler(channel);
    }
    ipcMain.removeAllListeners(IPC.log);
  };
}
