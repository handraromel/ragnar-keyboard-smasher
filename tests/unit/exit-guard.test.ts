import { describe, expect, it, vi } from 'vitest';
import { ExitGuard } from '../../src/app/exit-guard';
import type { TimerApi } from '../../src/app/inactivity';
import type { AppState, ReturnReason } from '../../src/app/states';

/** One manual clock drives ticks, the inactivity timer and `now`. */
function setup(initial: AppState = 'Locked') {
  let now = 0;
  let state: AppState = initial;
  const listeners = new Set<(s: AppState, p: AppState) => void>();
  let timer: { cb: () => void; due: number } | null = null;
  const returnToMenu = vi.fn((_reason: ReturnReason) => Promise.resolve(true));
  const controller = {
    get state() {
      return state;
    },
    subscribe: (fn: (s: AppState, p: AppState) => void) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    returnToMenu,
  };
  const timers: TimerApi = {
    now: () => now,
    setTimeout: (cb, ms) => {
      timer = { cb, due: now + ms };
      return 1;
    },
    clearTimeout: () => {
      timer = null;
    },
  };
  const progress: (number | null)[] = [];
  const guard = new ExitGuard(controller, {
    now: () => now,
    timers,
    holdMs: 10_000,
    repeatGapMs: 1000,
    inactivityMs: 300_000,
    onProgress: (p) => progress.push(p),
  });
  return {
    guard,
    returnToMenu,
    progress,
    setState(next: AppState) {
      const prev = state;
      state = next;
      listeners.forEach((fn) => {
        fn(next, prev);
      });
    },
    /** Advance time frame by frame (16 ms), like the game loop calling `tick()`, plus the timer. */
    run(ms: number) {
      const end = now + ms;
      while (now < end) {
        now = Math.min(end, now + 16);
        guard.tick();
        if (timer !== null && now >= timer.due) {
          const t = timer;
          timer = null;
          t.cb();
        }
      }
    },
  };
}

describe('ExitGuard', () => {
  it('Esc held 10 s calls returnToMenu("esc-hold") once', () => {
    const t = setup();
    t.guard.escDown(false);
    t.run(9900);
    expect(t.returnToMenu).not.toHaveBeenCalled();
    t.run(200);
    expect(t.returnToMenu).toHaveBeenCalledExactlyOnceWith('esc-hold');
    t.run(5000);
    expect(t.returnToMenu).toHaveBeenCalledTimes(1);
  });

  it('reports progress while holding, and null once it ends', () => {
    const t = setup();
    t.guard.escDown(false);
    t.run(5008);
    expect(t.progress[0]).toBe(0);
    expect(t.progress.at(-1)).toBeGreaterThan(0.45);
    t.guard.escUp();
    expect(t.progress.at(-1)).toBeNull();
    expect(t.guard.holding).toBe(false);
  });

  it('other input cancels the hold', () => {
    const t = setup();
    t.guard.escDown(false);
    t.run(9000);
    t.guard.other();
    t.run(5000);
    expect(t.returnToMenu).not.toHaveBeenCalled();
  });

  it('does nothing outside Locked', () => {
    const t = setup('Menu');
    t.guard.escDown(false);
    t.run(11_000);
    expect(t.returnToMenu).not.toHaveBeenCalled();
    expect(t.guard.holding).toBe(false);
  });

  it('inactivity: 5 minutes without input returns to the menu; input in between defers it', () => {
    const t = setup();
    t.run(299_000);
    t.guard.touch();
    t.run(100_000);
    expect(t.returnToMenu).not.toHaveBeenCalled();
    t.run(200_000);
    expect(t.returnToMenu).toHaveBeenCalledExactlyOnceWith('inactivity');
  });

  it('leaving Locked stops watching and drops a hold; re-entering Locked restarts it', () => {
    const t = setup();
    t.guard.escDown(false);
    t.run(3000);
    t.setState('Unlocking');
    expect(t.guard.holding).toBe(false);
    t.run(400_000);
    expect(t.returnToMenu).not.toHaveBeenCalled();
    t.setState('Locked'); // a failed unlock returns to Locked: the watch resumes
    t.run(300_100);
    expect(t.returnToMenu).toHaveBeenCalledExactlyOnceWith('inactivity');
  });

  it('every kind of input counts as activity for the inactivity timer', () => {
    const t = setup();
    for (const poke of [
      () => t.guard.other(),
      () => {
        t.guard.escDown(false);
        t.guard.escUp();
      },
      () => t.guard.touch(),
    ]) {
      t.run(200_000);
      poke();
    }
    expect(t.returnToMenu).not.toHaveBeenCalled();
  });
});
