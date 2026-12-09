import { describe, expect, it, vi } from 'vitest';
import { AMBIENT_FRAME_MS, MAX_FRAME_DT_MS } from '../../src/core/config';
import { GameLoop } from '../../src/game/loop';

function harness(frame: (now: number, dt: number) => boolean, throttled?: () => boolean) {
  let now = 0;
  let nextId = 1;
  const queue = new Map<number, () => void>();
  const loop = new GameLoop({
    frame,
    now: () => now,
    requestFrame: (cb) => {
      queue.set(nextId, cb);
      return nextId++;
    },
    cancelFrame: (id) => {
      queue.delete(id);
    },
    ...(throttled === undefined ? {} : { throttled }),
  });
  return {
    loop,
    pending: () => queue.size,
    /** Run the scheduled frame (if any) after `ms` of wall time. */
    step(ms = 16) {
      now += ms;
      const due = [...queue.values()];
      queue.clear();
      due.forEach((cb) => {
        cb();
      });
    },
  };
}

describe('GameLoop', () => {
  it('has at most one frame scheduled at any time (one rAF)', () => {
    const h = harness(() => true);
    h.loop.start();
    h.loop.start();
    h.loop.wake();
    expect(h.pending()).toBe(1);
    h.step();
    expect(h.pending()).toBe(1);
  });

  it('sleeps when the frame returns false and wake() is idempotent', () => {
    let keep = true;
    const h = harness(() => keep);
    h.loop.start();
    h.step();
    keep = false;
    h.step();
    expect(h.loop.state).toBe('asleep');
    expect(h.pending()).toBe(0); // rAF stopped: idle CPU ~0
    keep = true;
    h.loop.wake();
    h.loop.wake();
    h.loop.wake();
    expect(h.pending()).toBe(1);
    expect(h.loop.state).toBe('running');
  });

  it('wake() does nothing while stopped (menu showing)', () => {
    const h = harness(() => true);
    h.loop.wake();
    expect(h.pending()).toBe(0);
    h.loop.start();
    h.loop.stop();
    h.loop.wake();
    expect(h.pending()).toBe(0);
  });

  it('clamps dt after a stall and starts from 0 after a wake', () => {
    const dts: number[] = [];
    let keep = true;
    const h = harness((_now, dt) => {
      dts.push(dt);
      return keep;
    });
    h.loop.start();
    h.step(16);
    h.step(5000); // tab was hidden
    keep = false;
    h.step(16);
    keep = true;
    h.loop.wake();
    h.step(9000);
    expect(dts).toEqual([0, MAX_FRAME_DT_MS, 16, 0]);
  });

  it('stop() inside the frame (the Esc deadline left Locked) does not reschedule', () => {
    let loopRef: GameLoop | null = null;
    const h = harness(() => {
      loopRef?.stop();
      return true;
    });
    loopRef = h.loop;
    h.loop.start();
    h.step();
    expect(h.pending()).toBe(0);
    expect(h.loop.state).toBe('stopped');
  });

  it('an exception sleeps the loop (logged), and the next wake retries', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let boom = true;
    const h = harness(() => {
      if (boom) throw new Error('frame bug');
      return false;
    });
    h.loop.start();
    h.step();
    expect(h.loop.state).toBe('asleep');
    expect(spy).toHaveBeenCalled();
    boom = false;
    h.loop.wake();
    h.step();
    spy.mockRestore();
  });

  it('throttled (ambient) mode runs about every other frame at 60 Hz', () => {
    let frames = 0;
    const h = harness(
      () => {
        frames++;
        return true;
      },
      () => true,
    );
    h.loop.start();
    for (let i = 0; i < 60; i++) h.step(1000 / 60);
    expect(frames).toBeGreaterThanOrEqual(28);
    expect(frames).toBeLessThanOrEqual(31);
    expect(AMBIENT_FRAME_MS).toBeCloseTo(33.3, 0);
  });
});
