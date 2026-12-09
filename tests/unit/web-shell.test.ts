// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebShell } from '../../src/shell/web-shell';

let fullscreenElement: Element | null = null;
const created: WebShell[] = [];

function setup(withKeyboardLock = true) {
  fullscreenElement = null;
  Object.defineProperty(document, 'fullscreenElement', {
    configurable: true,
    get: () => fullscreenElement,
  });
  document.documentElement.requestFullscreen = vi.fn(() => {
    fullscreenElement = document.documentElement;
    return Promise.resolve();
  });
  document.exitFullscreen = vi.fn(() => {
    fullscreenElement = null;
    return Promise.resolve();
  });
  const keyboard = { lock: vi.fn(() => Promise.resolve()), unlock: vi.fn() };
  Object.defineProperty(navigator, 'keyboard', {
    configurable: true,
    value: withKeyboardLock ? keyboard : undefined,
  });
  const shell = new WebShell();
  created.push(shell);
  const lost = vi.fn();
  shell.onLockLost(lost);
  return { shell, keyboard, lost };
}

/** The browser forcing fullscreen off (e.g. Esc held ~2 s in Chromium). */
function browserExitsFullscreen(): void {
  fullscreenElement = null;
  document.dispatchEvent(new Event('fullscreenchange'));
}

describe('WebShell', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    created.splice(0).forEach((shell) => {
      shell.dispose();
    });
    vi.restoreAllMocks();
  });

  it('declares that it cannot guarantee the lock', () => {
    const { shell } = setup();
    expect(shell.kind).toBe('web');
    expect(shell.guarantees).toEqual({ blocksClose: false, blocksEscExit: false });
  });

  it('enterLock: fullscreen (nav UI hidden) + keyboard lock with no arguments', async () => {
    const { shell, keyboard } = setup();
    await shell.enterLock();
    expect(document.documentElement.requestFullscreen).toHaveBeenCalledWith({
      navigationUI: 'hide',
    });
    expect(keyboard.lock).toHaveBeenCalledWith();
  });

  it('enterLock still succeeds when Keyboard Lock is missing or fails (best effort)', async () => {
    await expect(setup(false).shell.enterLock()).resolves.toBeUndefined();
    const { shell, keyboard } = setup();
    keyboard.lock.mockRejectedValueOnce(new Error('not allowed'));
    await expect(shell.enterLock()).resolves.toBeUndefined();
    expect(console.error).toHaveBeenCalled(); // not silent
  });

  it('a rejected fullscreen request rejects enterLock (the controller reports it)', async () => {
    const { shell } = setup();
    vi.mocked(document.documentElement.requestFullscreen).mockRejectedValueOnce(
      new Error('blocked'),
    );
    await expect(shell.enterLock()).rejects.toThrow('blocked');
  });

  it('a forced fullscreen exit while locked fires onLockLost', async () => {
    const { shell, lost } = setup();
    await shell.enterLock();
    browserExitsFullscreen();
    expect(lost).toHaveBeenCalledOnce();
  });

  it('our own exitLock does not look like a lost lock; nor does a change before locking', async () => {
    const { shell, lost, keyboard } = setup();
    document.dispatchEvent(new Event('fullscreenchange'));
    await shell.enterLock();
    await shell.exitLock();
    document.dispatchEvent(new Event('fullscreenchange'));
    expect(lost).not.toHaveBeenCalled();
    expect(keyboard.unlock).toHaveBeenCalled();
    expect(document.exitFullscreen).toHaveBeenCalled();
  });

  it('re-entering after a forced exit works and is idempotent when already fullscreen', async () => {
    const { shell } = setup();
    await shell.enterLock();
    browserExitsFullscreen();
    await shell.enterLock();
    await shell.enterLock();
    expect(document.documentElement.requestFullscreen).toHaveBeenCalledTimes(2);
  });

  it('beforeunload is cancelled only while locked', async () => {
    const { shell } = setup();
    const before = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(before);
    expect(before.defaultPrevented).toBe(false);
    await shell.enterLock();
    const during = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(during);
    expect(during.defaultPrevented).toBe(true);
    await shell.exitLock();
    const after = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(after);
    expect(after.defaultPrevented).toBe(false);
  });

  it('unsubscribe stops lock-lost callbacks; quit is a no-op; a fresh page is never locked', async () => {
    const { shell, lost } = setup();
    const extra = vi.fn();
    const off = shell.onLockLost(extra);
    off();
    await shell.enterLock();
    browserExitsFullscreen();
    expect(lost).toHaveBeenCalledTimes(1);
    expect(extra).not.toHaveBeenCalled();
    await expect(shell.requestQuit()).resolves.toBeUndefined();
    await expect(shell.queryLocked()).resolves.toBe(false);
  });

  it('dispose removes the listeners', async () => {
    const { shell, lost } = setup();
    await shell.enterLock();
    shell.dispose();
    browserExitsFullscreen();
    expect(lost).not.toHaveBeenCalled();
    const e = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(false);
  });
});
