import { describe, expect, it, vi } from 'vitest';
import { InactivityTimer, type TimerApi } from '../../src/app/inactivity';

const MIN5 = 5 * 60_000;

/** A manual clock: `advance` moves time and fires the one timer if it is due. */
function fakeClock(): TimerApi & { advance(ms: number): void; armed: number } {
  let now = 0;
  let cb: (() => void) | null = null;
  let due = 0;
  let armed = 0;
  return {
    now: () => now,
    setTimeout: (fn, ms) => {
      cb = fn;
      due = now + ms;
      armed++;
      return 1;
    },
    clearTimeout: () => {
      cb = null;
    },
    advance(ms: number) {
      now += ms;
      if (cb !== null && now >= due) {
        const fn = cb;
        cb = null;
        fn();
      }
    },
    get armed() {
      return armed;
    },
  };
}

describe('InactivityTimer', () => {
  it('input at 4:59 keeps playing', () => {
    const clock = fakeClock();
    const expire = vi.fn();
    const t = new InactivityTimer(MIN5, expire, clock);
    t.start();
    clock.advance(MIN5 - 1000);
    t.touch();
    clock.advance(1000); // 5:00 since start, 1 s since the input
    expect(expire).not.toHaveBeenCalled();
    expect(t.running).toBe(true);
  });

  it('no input for 5:00 expires exactly once', () => {
    const clock = fakeClock();
    const expire = vi.fn();
    const t = new InactivityTimer(MIN5, expire, clock);
    t.start();
    clock.advance(MIN5 - 1);
    expect(expire).not.toHaveBeenCalled();
    clock.advance(1);
    expect(expire).toHaveBeenCalledTimes(1);
    clock.advance(MIN5 * 3);
    expect(expire).toHaveBeenCalledTimes(1);
    expect(t.running).toBe(false);
  });

  it('is re-armed for the remainder, never reset per key', () => {
    const clock = fakeClock();
    const t = new InactivityTimer(MIN5, vi.fn(), clock);
    t.start();
    for (let i = 0; i < 1000; i++) {
      clock.advance(10);
      t.touch(); // mashing: 1000 inputs
    }
    expect(clock.armed).toBe(1); // touch() never touched the timer
    clock.advance(MIN5 - 10_000);
    expect(clock.armed).toBe(2); // fired once, found recent input, re-armed
  });

  it('stop() prevents expiry; start() is idempotent', () => {
    const clock = fakeClock();
    const expire = vi.fn();
    const t = new InactivityTimer(MIN5, expire, clock);
    t.start();
    t.start();
    expect(clock.armed).toBe(1);
    t.stop();
    clock.advance(MIN5 * 2);
    expect(expire).not.toHaveBeenCalled();
    expect(t.running).toBe(false);
  });
});
