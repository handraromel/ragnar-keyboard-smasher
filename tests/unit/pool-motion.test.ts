import { describe, expect, it } from 'vitest';
import {
  COMBO_COOLDOWN_MS,
  COMBO_INPUTS,
  ENTER_MS,
  EXIT_MS,
  FAST_EXIT_MS,
} from '../../src/core/config';
import { createEntity, type Entity } from '../../src/game/entity';
import { ComboDetector, createPose, pose, rippleProgress } from '../../src/game/motion';
import { Pool, RingPool } from '../../src/game/pool';

describe('Pool', () => {
  it('never exceeds its capacity and reuses released slots', () => {
    const pool = new Pool(3, createEntity);
    const a = pool.acquire();
    pool.acquire();
    pool.acquire();
    expect(pool.acquire()).toBeNull();
    expect(pool.count).toBe(3);
    if (a !== null) pool.release(a);
    expect(pool.count).toBe(2);
    expect(pool.acquire()).toBe(a);
  });

  it('releasing twice does not corrupt the free list', () => {
    const pool = new Pool(2, createEntity);
    const a = pool.acquire()!;
    pool.release(a);
    pool.release(a);
    expect(pool.acquire()).not.toBeNull();
    expect(pool.acquire()).not.toBeNull();
    expect(pool.acquire()).toBeNull();
  });

  it('oldest() returns the lowest spawn order among eligible items', () => {
    const pool = new Pool(4, createEntity);
    const first = pool.acquire()!;
    const second = pool.acquire()!;
    expect(pool.oldest(() => true)).toBe(first);
    first.dying = true;
    expect(pool.oldest((e) => !e.dying)).toBe(second);
  });

  it('allocates nothing after construction (same objects forever)', () => {
    const pool = new Pool(4, createEntity);
    const before = [...pool.items];
    for (let i = 0; i < 100; i++) {
      const e = pool.acquire();
      if (e !== null) pool.release(e);
    }
    expect([...pool.items]).toEqual(before);
    expect(pool.items.every((x, i) => x === before[i])).toBe(true);
  });
});

describe('RingPool', () => {
  it('overwrites the oldest slot once full', () => {
    const ring = new RingPool(2, () => ({ active: false, id: 0 }));
    const a = ring.acquire();
    const b = ring.acquire();
    expect(ring.acquire()).toBe(a);
    expect(ring.acquire()).toBe(b);
  });
});

function entity(over: Partial<Entity> = {}): Entity {
  return {
    ...createEntity(),
    active: true,
    bornAt: 1000,
    exitAt: 1000 + 2500 - EXIT_MS,
    exitMs: EXIT_MS,
    vx: 0.03,
    vy: -0.02,
    seed: 0.3,
    size: 100,
    x: 400,
    y: 300,
    ...over,
  };
}

describe('pose (life cycle)', () => {
  const out = createPose();

  it('scale is 0 at bornAt, near 1 after ENTER_MS, and never exceeds the 1.15 pop by much', () => {
    const e = entity();
    pose(e, e.bornAt, false, out);
    expect(out.scaleX).toBeCloseTo(0, 5);
    pose(e, e.bornAt + ENTER_MS + 300, false, out);
    expect(Math.abs(out.scaleY - 1)).toBeLessThan(0.08); // breathing only
    let max = 0;
    for (let t = 0; t <= ENTER_MS; t += 5) {
      pose(e, e.bornAt + t, false, out);
      max = Math.max(max, out.scaleY);
    }
    expect(max).toBeGreaterThan(1.05);
    expect(max).toBeLessThan(1.3);
  });

  it('is continuous at the phase boundaries (no jump bigger than one frame of motion)', () => {
    const e = entity();
    const a = createPose();
    const b = createPose();
    for (const edge of [e.bornAt + ENTER_MS, e.exitAt]) {
      pose(e, edge - 0.01, false, a);
      pose(e, edge + 0.01, false, b);
      expect(Math.abs(a.x - b.x)).toBeLessThan(0.05);
      expect(Math.abs(a.scaleX - b.scaleX)).toBeLessThan(0.01);
      expect(Math.abs(a.alpha - b.alpha)).toBeLessThan(0.01);
      expect(Math.abs(a.rotation - b.rotation)).toBeLessThan(0.01);
    }
  });

  it('fades to nothing by the end of the exit', () => {
    const e = entity();
    pose(e, e.exitAt + EXIT_MS, false, out);
    expect(out.alpha).toBeCloseTo(0, 5);
    expect(out.scaleX).toBeCloseTo(0, 5);
  });

  it('a recycled entity exits within FAST_EXIT_MS and does not jump when recycled', () => {
    const e = entity();
    const now = e.bornAt + 700;
    const before = createPose();
    pose(e, now, false, before);
    e.dying = true;
    e.exitAt = now;
    e.exitMs = FAST_EXIT_MS;
    const after = createPose();
    pose(e, now, false, after);
    expect(after.scaleX).toBeCloseTo(before.scaleX, 6);
    expect(after.alpha).toBeCloseTo(before.alpha, 6);
    pose(e, now + FAST_EXIT_MS, false, after);
    expect(after.alpha).toBeCloseTo(0, 5);
  });

  it('a recycle during the enter phase also stays continuous', () => {
    const e = entity();
    const now = e.bornAt + 60;
    const before = createPose();
    pose(e, now, false, before);
    e.exitAt = now;
    e.exitMs = FAST_EXIT_MS;
    const after = createPose();
    pose(e, now, false, after);
    expect(after.scaleX).toBeCloseTo(before.scaleX, 6);
  });

  it('reduced motion: fade only. No scale change, rotation or drift at any time', () => {
    const e = entity();
    for (let t = 0; t <= 2500; t += 25) {
      pose(e, e.bornAt + t, true, out);
      expect(out.scaleX).toBe(1);
      expect(out.scaleY).toBe(1);
      expect(out.rotation).toBe(0);
      expect(out.x).toBe(e.x);
      expect(out.y).toBe(e.y);
    }
    pose(e, e.bornAt, true, out);
    expect(out.alpha).toBe(0);
    pose(e, e.bornAt + ENTER_MS + 100, true, out);
    expect(out.alpha).toBe(1);
    pose(e, e.exitAt + EXIT_MS / 2, true, out);
    expect(out.alpha).toBeGreaterThan(0);
    expect(out.alpha).toBeLessThan(1);
  });
});

describe('ComboDetector', () => {
  it(`fires at ${COMBO_INPUTS} inputs within the window, not before`, () => {
    const c = new ComboDetector();
    for (let i = 0; i < COMBO_INPUTS - 1; i++) expect(c.record(i * 100)).toBe(false);
    expect(c.record((COMBO_INPUTS - 1) * 100)).toBe(true);
  });

  it('does not fire for a slow run (window exceeded)', () => {
    const c = new ComboDetector();
    for (let i = 0; i < 20; i++) expect(c.record(i * 400)).toBe(false);
  });

  it('respects the cooldown, then fires again', () => {
    const c = new ComboDetector();
    const burst = (t0: number): boolean[] =>
      Array.from({ length: COMBO_INPUTS }, (_, i) => c.record(t0 + i * 50));
    expect(burst(0).at(-1)).toBe(true);
    expect(burst(1000).at(-1)).toBe(false); // inside the cooldown
    expect(burst(COMBO_COOLDOWN_MS + 1000).at(-1)).toBe(true);
  });
});

describe('rippleProgress', () => {
  it('runs 0 → 1 then reports finished', () => {
    const r = { active: true, x: 0, y: 0, bornAt: 0, colorIdx: 0 };
    expect(rippleProgress(r, 0)).toBe(0);
    expect(rippleProgress(r, 450)).toBeCloseTo(0.5, 1);
    expect(rippleProgress(r, 5000)).toBe(-1);
  });
});
