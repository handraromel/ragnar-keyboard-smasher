import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IPC, MAX_LOG_MESSAGE_LENGTH } from '../../shared/ipc-contract';
import { isTrustedUrl, registerIpc, type IpcEventLike, type IpcMainLike } from '../../electron/ipc';
import { LockManager } from '../../electron/lock-manager';
import type { Logger } from '../../electron/logger';

const DEV = 'http://localhost:5173';

describe('isTrustedUrl', () => {
  it('accepts only the bundle', () => {
    expect(isTrustedUrl('app://bundle/index.html', undefined)).toBe(true);
    expect(isTrustedUrl('app://bundle/', undefined)).toBe(true);
  });

  it.each([
    undefined,
    '',
    'not a url',
    'app://bundle.evil.com/index.html',
    'app://evil/index.html',
    'https://bundle/index.html',
    'file:///etc/passwd',
    'http://localhost:5173/',
    'about:blank',
  ])('rejects %s (no dev server configured)', (url) => {
    expect(isTrustedUrl(url, undefined)).toBe(false);
  });

  it('accepts exactly the dev origin when one is configured, and nothing similar', () => {
    expect(isTrustedUrl('http://localhost:5173/', DEV)).toBe(true);
    expect(isTrustedUrl('http://localhost:5173/src/main.ts', DEV)).toBe(true);
    expect(isTrustedUrl('http://localhost:5174/', DEV)).toBe(false);
    expect(isTrustedUrl('http://localhost:5173.evil.com/', DEV)).toBe(false);
    expect(isTrustedUrl('https://localhost:5173/', DEV)).toBe(false);
  });
});

function setup(devUrl?: string) {
  const handlers = new Map<string, (e: IpcEventLike, ...a: unknown[]) => unknown>();
  const listeners = new Map<string, (e: IpcEventLike, ...a: unknown[]) => void>();
  const ipcMain: IpcMainLike = {
    handle: (c, l) => void handlers.set(c, l),
    on: (c, l) => void listeners.set(c, l),
    removeHandler: (c) => void handlers.delete(c),
    removeAllListeners: (c) => void listeners.delete(c),
  };
  const lock = new LockManager({
    engage: () => Promise.resolve(),
    release: () => Promise.resolve(),
  });
  const logger = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    log: vi.fn(),
  } as unknown as Logger;
  const quitApp = vi.fn();
  const dispose = registerIpc({
    ipcMain,
    lock,
    logger,
    devUrl,
    isMainWindowSender: (id) => id === 1,
    quitApp,
  });
  const good: IpcEventLike = { sender: { id: 1 }, senderFrame: { url: 'app://bundle/index.html' } };
  return {
    lock,
    logger,
    quitApp,
    dispose,
    handlers,
    listeners,
    good,
    invoke: (channel: string, event: IpcEventLike = good, ...args: unknown[]) => {
      const h = handlers.get(channel);
      if (!h) throw new Error(`no handler ${channel}`);
      return h(event, ...args) as Promise<unknown>;
    },
  };
}

describe('registerIpc', () => {
  let t: ReturnType<typeof setup>;
  beforeEach(() => {
    t = setup();
  });

  it("lock and unlock drive main's own lock state and are idempotent", async () => {
    await t.invoke(IPC.lock);
    await t.invoke(IPC.lock);
    expect(t.lock.state).toBe('locked');
    expect(await t.invoke(IPC.getLockState)).toBe('locked');
    await t.invoke(IPC.unlock);
    await t.invoke(IPC.unlock);
    expect(t.lock.state).toBe('unlocked');
    expect(await t.invoke(IPC.getLockState)).toBe('unlocked');
  });

  it('quit is accepted only when main is unlocked', async () => {
    await t.invoke(IPC.lock);
    await expect(t.invoke(IPC.quit)).rejects.toThrow('Cannot quit while locked');
    expect(t.quitApp).not.toHaveBeenCalled();
    await t.invoke(IPC.unlock);
    await t.invoke(IPC.quit);
    expect(t.quitApp).toHaveBeenCalledOnce();
  });

  it('quit is refused while a lock is still in flight', async () => {
    const slow = new LockManager({
      engage: () => new Promise(() => undefined),
      release: () => Promise.resolve(),
    });
    const quitApp = vi.fn();
    const handlers = new Map<string, (e: IpcEventLike) => unknown>();
    registerIpc({
      ipcMain: {
        handle: (c, l) => void handlers.set(c, l),
        on: () => undefined,
        removeHandler: () => undefined,
        removeAllListeners: () => undefined,
      },
      lock: slow,
      logger: t.logger,
      devUrl: undefined,
      isMainWindowSender: () => true,
      quitApp,
    });
    void slow.lock();
    await expect(handlers.get(IPC.quit)?.(t.good)).rejects.toThrow('Cannot quit while locked');
    expect(quitApp).not.toHaveBeenCalled();
  });

  it.each([
    ['wrong origin', { sender: { id: 1 }, senderFrame: { url: 'https://evil.example/' } }],
    ['no frame', { sender: { id: 1 }, senderFrame: null }],
    ['another window', { sender: { id: 2 }, senderFrame: { url: 'app://bundle/index.html' } }],
  ] as const)(
    'rejects every invoke from an untrusted sender (%s) without acting',
    async (_n, event) => {
      for (const channel of [IPC.lock, IPC.unlock, IPC.quit, IPC.getLockState]) {
        await expect(t.invoke(channel, event)).rejects.toThrow('Untrusted sender');
      }
      expect(t.lock.state).toBe('unlocked');
      expect(t.quitApp).not.toHaveBeenCalled();
      expect(t.logger.error).toHaveBeenCalled(); // never silent
    },
  );

  it('an untrusted sender cannot unlock a locked app', async () => {
    await t.invoke(IPC.lock);
    await expect(
      t.invoke(IPC.unlock, { sender: { id: 1 }, senderFrame: { url: 'https://evil.example/' } }),
    ).rejects.toThrow();
    expect(t.lock.state).toBe('locked');
  });

  it('a failing lock operation is logged and rethrown to the renderer', async () => {
    const failing = setup();
    const err = new Error('compositor said no');
    const handlers = failing.handlers;
    // Rebuild with a failing driver.
    const lock = new LockManager({
      engage: () => Promise.reject(err),
      release: () => Promise.resolve(),
    });
    const h = new Map<string, (e: IpcEventLike) => unknown>();
    registerIpc({
      ipcMain: {
        handle: (c, l) => void h.set(c, l),
        on: () => undefined,
        removeHandler: () => undefined,
        removeAllListeners: () => undefined,
      },
      lock,
      logger: failing.logger,
      devUrl: undefined,
      isMainWindowSender: () => true,
      quitApp: vi.fn(),
    });
    await expect(h.get(IPC.lock)?.(failing.good)).rejects.toBe(err);
    expect(failing.logger.error).toHaveBeenCalledWith(
      expect.stringContaining('compositor said no'),
    );
    expect(handlers.size).toBeGreaterThan(0);
  });

  describe('log', () => {
    it('writes valid messages, tagged as renderer, truncated to the maximum', () => {
      t.listeners.get(IPC.log)?.(t.good, 'warn', 'x'.repeat(MAX_LOG_MESSAGE_LENGTH + 500));
      expect(t.logger.log).toHaveBeenCalledWith(
        'warn',
        'x'.repeat(MAX_LOG_MESSAGE_LENGTH),
        'renderer',
      );
    });

    it.each([
      ['bad level', 'fatal', 'hello'],
      ['non-string message', 'info', { evil: true }],
      ['missing message', 'info', undefined],
    ])('ignores an invalid payload (%s) but logs that it did', (_n, level, message) => {
      t.listeners.get(IPC.log)?.(t.good, level, message);
      expect(t.logger.log).not.toHaveBeenCalled();
      expect(t.logger.warn).toHaveBeenCalled();
    });

    it('ignores logs from an untrusted sender', () => {
      t.listeners.get(IPC.log)?.({ sender: { id: 9 }, senderFrame: null }, 'info', 'hi');
      expect(t.logger.log).not.toHaveBeenCalled();
    });
  });

  it('dev server is trusted only when configured', async () => {
    const dev = setup(DEV);
    const event = { sender: { id: 1 }, senderFrame: { url: `${DEV}/` } };
    await expect(dev.invoke(IPC.getLockState, event)).resolves.toBe('unlocked');
    await expect(t.invoke(IPC.getLockState, event)).rejects.toThrow('Untrusted sender');
  });

  it('dispose removes every handler', () => {
    t.dispose();
    expect(t.handlers.size).toBe(0);
    expect(t.listeners.size).toBe(0);
  });
});
