import { describe, expect, it, vi } from 'vitest';
import { ReducedMotion, type MotionQuery } from '../../src/core/reduced-motion';

function query(initial: boolean) {
  let cb: () => void = () => undefined;
  const q: MotionQuery & { matches: boolean } = {
    matches: initial,
    addEventListener: (_type, fn) => {
      cb = fn;
    },
  };
  return {
    q,
    flip(next: boolean) {
      q.matches = next;
      cb();
    },
  };
}

describe('ReducedMotion', () => {
  it('reads the preference once and follows later changes', () => {
    const { q, flip } = query(false);
    const rm = new ReducedMotion(q);
    const seen = vi.fn();
    rm.subscribe(seen);
    expect(rm.value).toBe(false);
    flip(true);
    expect(rm.value).toBe(true);
    expect(seen).toHaveBeenCalledWith(true);
  });

  it('defaults to full motion without matchMedia', () => {
    expect(new ReducedMotion(null).value).toBe(false);
  });

  it('dispose stops notifications', () => {
    const { q, flip } = query(false);
    const rm = new ReducedMotion(q);
    const seen = vi.fn();
    rm.subscribe(seen);
    rm.dispose();
    flip(true);
    expect(seen).not.toHaveBeenCalled();
  });
});
