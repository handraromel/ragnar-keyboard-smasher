import { describe, expect, it, vi } from 'vitest';
import type { RagnarShellApi } from '../../shared/ipc-contract';
import { DesktopShell } from '../../src/shell/desktop-shell';

function bridge(locked: 'locked' | 'unlocked' = 'unlocked'): RagnarShellApi {
  return {
    lock: vi.fn(() => Promise.resolve()),
    unlock: vi.fn(() => Promise.resolve()),
    quit: vi.fn(() => Promise.resolve()),
    getLockState: vi.fn(() => Promise.resolve(locked)),
    log: vi.fn(),
    onSyntheticKey: vi.fn(() => () => undefined),
  };
}

describe('DesktopShell', () => {
  it('guarantees close and Esc handling', () => {
    const shell = new DesktopShell(bridge());
    expect(shell.kind).toBe('desktop');
    expect(shell.guarantees).toEqual({ blocksClose: true, blocksEscExit: true });
  });

  it('delegates lock / unlock / quit to the preload bridge', async () => {
    const api = bridge();
    const shell = new DesktopShell(api);
    await shell.enterLock();
    await shell.exitLock();
    await shell.requestQuit();
    expect(api.lock).toHaveBeenCalledOnce();
    expect(api.unlock).toHaveBeenCalledOnce();
    expect(api.quit).toHaveBeenCalledOnce();
  });

  it('propagates bridge failures so the controller can report them', async () => {
    const api = bridge();
    vi.mocked(api.lock).mockRejectedValueOnce(new Error('ipc down'));
    await expect(new DesktopShell(api).enterLock()).rejects.toThrow('ipc down');
  });

  it('maps the reported lock state', async () => {
    await expect(new DesktopShell(bridge('locked')).queryLocked()).resolves.toBe(true);
    await expect(new DesktopShell(bridge('unlocked')).queryLocked()).resolves.toBe(false);
  });

  it('forwards synthetic keys; main handles fullscreen, so onLockLost never fires', () => {
    const api = bridge();
    const cb = vi.fn();
    const shell = new DesktopShell(api);
    shell.onSyntheticKey(cb);
    expect(api.onSyntheticKey).toHaveBeenCalledWith(cb);
    expect(typeof shell.onLockLost(cb)).toBe('function');
    expect(cb).not.toHaveBeenCalled();
  });
});
