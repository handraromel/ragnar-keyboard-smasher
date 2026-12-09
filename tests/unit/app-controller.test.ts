import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AppController,
  WEB_LOCK_FAILED_MESSAGE,
  QUIT_FAILED_MESSAGE,
  RELOCK_FAILED_MESSAGE,
  UNLOCK_FAILED_MESSAGE,
} from '../../src/app/app-controller';
import { TRANSITION_TIMEOUT_MS } from '../../src/core/config';
import type { Shell } from '../../src/shell/shell';

interface Deferred {
  promise: Promise<void>;
  resolve(): void;
  reject(err: unknown): void;
}
function deferred(): Deferred {
  let resolve!: () => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeShell(overrides: Partial<Shell> = {}): { shell: Shell; lose(): void } {
  const lostCbs = new Set<() => void>();
  const shell: Shell = {
    kind: 'web',
    guarantees: { blocksClose: false, blocksEscExit: false },
    enterLock: vi.fn(() => Promise.resolve()),
    exitLock: vi.fn(() => Promise.resolve()),
    requestQuit: vi.fn(() => Promise.resolve()),
    onLockLost: (cb) => {
      lostCbs.add(cb);
      return () => lostCbs.delete(cb);
    },
    queryLocked: vi.fn(() => Promise.resolve(false)),
    onSyntheticKey: () => () => undefined,
    ...overrides,
  };
  return {
    shell,
    lose: () => {
      lostCbs.forEach((cb) => {
        cb();
      });
    },
  };
}

describe('AppController', () => {
  const report = vi.fn();
  beforeEach(() => {
    report.mockClear();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('play: Menu → Locking → Locked, notifying subscribers', async () => {
    const { shell } = makeShell();
    const c = new AppController(shell, report);
    const seen: string[] = [];
    c.subscribe((s) => seen.push(s));
    expect(await c.play()).toBe(true);
    expect(seen).toEqual(['Locking', 'Locked']);
    expect(c.state).toBe('Locked');
    expect(report).not.toHaveBeenCalled();
  });

  it('a double play() runs one transition', async () => {
    const d = deferred();
    const { shell } = makeShell({ enterLock: vi.fn(() => d.promise) });
    const c = new AppController(shell, report);
    const first = c.play();
    const second = c.play();
    expect(await second).toBe(false);
    d.resolve();
    expect(await first).toBe(true);
    expect(shell.enterLock).toHaveBeenCalledTimes(1);
  });

  it('play while Locked, and returnToMenu while in Menu, are no-ops', async () => {
    const { shell } = makeShell();
    const c = new AppController(shell, report);
    expect(await c.returnToMenu('esc-hold')).toBe(false);
    await c.play();
    expect(await c.play()).toBe(false);
    expect(shell.exitLock).not.toHaveBeenCalled();
    expect(shell.enterLock).toHaveBeenCalledTimes(1);
  });

  it('returnToMenu: Locked → Unlocking → Menu', async () => {
    const { shell } = makeShell();
    const c = new AppController(shell, report);
    await c.play();
    const seen: string[] = [];
    c.subscribe((s) => seen.push(s));
    expect(await c.returnToMenu('inactivity')).toBe(true);
    expect(seen).toEqual(['Unlocking', 'Menu']);
  });

  it('a rejected enterLock goes back to Menu and reports', async () => {
    const err = new Error('denied');
    const { shell } = makeShell({ enterLock: vi.fn(() => Promise.reject(err)) });
    const c = new AppController(shell, report);
    expect(await c.play()).toBe(false);
    expect(c.state).toBe('Menu');
    expect(report).toHaveBeenCalledWith(err, { userMessage: WEB_LOCK_FAILED_MESSAGE }); // fake shell is 'web'
    expect(await c.play()).toBe(false); // can retry (rejects again here, but is not stuck busy)
    expect(shell.enterLock).toHaveBeenCalledTimes(2);
  });

  it('a rejected exitLock STAYS Locked (errors never unlock) and reports', async () => {
    const err = new Error('ipc down');
    const { shell } = makeShell({ exitLock: vi.fn(() => Promise.reject(err)) });
    const c = new AppController(shell, report);
    await c.play();
    expect(await c.returnToMenu('esc-hold')).toBe(false);
    expect(c.state).toBe('Locked');
    expect(report).toHaveBeenCalledWith(err, { userMessage: UNLOCK_FAILED_MESSAGE });
  });

  describe('timeouts and stale results', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    it('a hung enterLock times out to Menu; its late success is undone, not applied', async () => {
      const d = deferred();
      const { shell } = makeShell({ enterLock: vi.fn(() => d.promise) });
      const c = new AppController(shell, report);
      const p = c.play();
      await vi.advanceTimersByTimeAsync(TRANSITION_TIMEOUT_MS);
      expect(await p).toBe(false);
      expect(c.state).toBe('Menu');
      expect(report).toHaveBeenCalledWith(expect.any(Error), {
        userMessage: WEB_LOCK_FAILED_MESSAGE,
      });

      d.resolve(); // the platform locked after all
      await vi.advanceTimersByTimeAsync(0);
      expect(c.state).toBe('Menu'); // stale: never overwrites
      expect(shell.exitLock).toHaveBeenCalledTimes(1); // but the platform is put back
    });

    it('a hung exitLock times out and stays Locked; its late success re-locks the platform', async () => {
      const d = deferred();
      const { shell } = makeShell({ exitLock: vi.fn(() => d.promise) });
      const c = new AppController(shell, report);
      await c.play();
      const p = c.returnToMenu('esc-hold');
      await vi.advanceTimersByTimeAsync(TRANSITION_TIMEOUT_MS);
      expect(await p).toBe(false);
      expect(c.state).toBe('Locked');

      d.resolve();
      await vi.advanceTimersByTimeAsync(0);
      expect(c.state).toBe('Locked');
      expect(shell.enterLock).toHaveBeenCalledTimes(2); // initial + reconcile
    });

    it('a stale result does not interfere with a newer transition', async () => {
      const first = deferred();
      const second = deferred();
      const enter = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
      const { shell } = makeShell({ enterLock: enter });
      const c = new AppController(shell, report);
      const p1 = c.play();
      await vi.advanceTimersByTimeAsync(TRANSITION_TIMEOUT_MS);
      await p1;
      const p2 = c.play(); // newer transition now owns the platform
      expect(c.state).toBe('Locking');

      first.resolve(); // stale success arrives mid-transition
      await vi.advanceTimersByTimeAsync(0);
      expect(c.state).toBe('Locking');
      expect(shell.exitLock).not.toHaveBeenCalled();

      second.resolve();
      expect(await p2).toBe(true);
      expect(c.state).toBe('Locked');
    });

    it('does not leave timers behind after a normal transition', async () => {
      const { shell } = makeShell();
      const c = new AppController(shell, report);
      await c.play();
      expect(vi.getTimerCount()).toBe(0);
    });
  });

  describe('lock lost (web)', () => {
    it('keeps Locked and arms a re-lock for the next gesture', async () => {
      const { shell, lose } = makeShell();
      const c = new AppController(shell, report);
      await c.play();
      const pending: boolean[] = [];
      c.subscribeRelockPending((p) => pending.push(p));
      lose();
      expect(c.state).toBe('Locked');
      expect(c.relockPending).toBe(true);
      await c.relockOnGesture();
      expect(shell.enterLock).toHaveBeenCalledTimes(2);
      expect(c.relockPending).toBe(false);
      expect(pending).toEqual([true, false]);
    });

    it('a failed re-lock keeps it pending and reports', async () => {
      const err = new Error('blocked');
      const { shell, lose } = makeShell();
      const c = new AppController(shell, report);
      await c.play();
      lose();
      vi.mocked(shell.enterLock).mockRejectedValueOnce(err);
      await c.relockOnGesture();
      expect(c.relockPending).toBe(true);
      expect(report).toHaveBeenCalledWith(err, { userMessage: RELOCK_FAILED_MESSAGE });
    });

    it('is ignored when not Locked, and relockOnGesture is a no-op without a pending lock', async () => {
      const { shell, lose } = makeShell();
      const c = new AppController(shell, report);
      lose(); // Menu
      expect(c.relockPending).toBe(false);
      await c.play();
      await c.relockOnGesture();
      expect(shell.enterLock).toHaveBeenCalledTimes(1);
      await c.returnToMenu('esc-hold');
      lose(); // our own exit fires fullscreenchange; must not look like a lost lock
      expect(c.relockPending).toBe(false);
    });

    it('leaving play clears a pending re-lock', async () => {
      const { shell, lose } = makeShell();
      const c = new AppController(shell, report);
      await c.play();
      lose();
      await c.returnToMenu('esc-hold');
      expect(c.relockPending).toBe(false);
    });

    it('if the parent leaves play while a re-lock is in flight, no stray lock is left', async () => {
      const d = deferred();
      const { shell, lose } = makeShell();
      const c = new AppController(shell, report);
      await c.play();
      lose();
      vi.mocked(shell.enterLock).mockReturnValueOnce(d.promise);
      const relock = c.relockOnGesture();
      await c.returnToMenu('esc-hold');
      d.resolve();
      await relock;
      expect(c.state).toBe('Menu');
      expect(shell.exitLock).toHaveBeenCalledTimes(2);
    });
  });

  describe('init (adopting the platform lock)', () => {
    it('resumes as Locked when the platform is already locked', async () => {
      const { shell } = makeShell({ queryLocked: vi.fn(() => Promise.resolve(true)) });
      const c = new AppController(shell, report);
      await c.init();
      expect(c.state).toBe('Locked');
      expect(await c.returnToMenu('esc-hold')).toBe(true);
    });

    it('stays in Menu when not locked, and reports a failing query', async () => {
      const a = new AppController(makeShell().shell, report);
      await a.init();
      expect(a.state).toBe('Menu');
      const err = new Error('no bridge');
      const b = new AppController(
        makeShell({ queryLocked: () => Promise.reject(err) }).shell,
        report,
      );
      await b.init();
      expect(b.state).toBe('Menu');
      expect(report).toHaveBeenCalledWith(err);
    });
  });

  describe('quit', () => {
    it('only from Menu', async () => {
      const { shell } = makeShell();
      const c = new AppController(shell, report);
      await c.play();
      await c.quit();
      expect(shell.requestQuit).not.toHaveBeenCalled();
      await c.returnToMenu('esc-hold');
      await c.quit();
      expect(shell.requestQuit).toHaveBeenCalledTimes(1);
    });

    it('reports a refused quit', async () => {
      const err = new Error('refused');
      const { shell } = makeShell({ requestQuit: () => Promise.reject(err) });
      await new AppController(shell, report).quit();
      expect(report).toHaveBeenCalledWith(err, { userMessage: QUIT_FAILED_MESSAGE });
    });
  });

  it('a throwing subscriber cannot break a transition', async () => {
    const { shell } = makeShell();
    const c = new AppController(shell, report);
    c.subscribe(() => {
      throw new Error('bad listener');
    });
    expect(await c.play()).toBe(true);
    expect(c.state).toBe('Locked');
    expect(report).toHaveBeenCalled();
  });
});
