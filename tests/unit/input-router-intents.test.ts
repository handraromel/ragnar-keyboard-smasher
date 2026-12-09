// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AppState } from '../../src/app/states';
import { InputRouter } from '../../src/input/input-router';
import { IntentQueue, type Intent } from '../../src/input/intent-queue';

function setup(initial: AppState) {
  const controller = {
    state: initial,
    relockPending: false,
    relockOnGesture: vi.fn(() => Promise.resolve()),
  };
  const guard = { escDown: vi.fn(), escUp: vi.fn(), other: vi.fn(), touch: vi.fn() };
  const queue = new IntentQueue();
  const wake = vi.fn();
  const router = new InputRouter(controller, guard as never, { queue, wake });
  router.start();
  return { controller, queue, wake, router };
}

function drain(q: IntentQueue): Intent[] {
  const out: Intent[] = [];
  q.drain(100, (i) => {
    out.push({ ...i });
  });
  return out;
}

const key = (code: string, k: string, init: KeyboardEventInit = {}): void => {
  window.dispatchEvent(
    new KeyboardEvent('keydown', { code, key: k, bubbles: true, cancelable: true, ...init }),
  );
};

describe('InputRouter intents', () => {
  let ctx: ReturnType<typeof setup>;
  afterEach(() => {
    ctx.router.stop();
  });

  it('normalizes keys: printable letters/digits carry a char, everything else null', () => {
    ctx = setup('Locked');
    key('KeyA', 'a');
    key('Digit7', '7');
    key('Space', ' ');
    key('F5', 'F5');
    key('KeyÜ', 'ü');
    key('Enter', 'Enter');
    const got = drain(ctx.queue);
    expect(got.map((i) => i.char)).toEqual(['a', '7', null, null, 'ü', null]);
    expect(got.map((i) => i.code)).toEqual(['KeyA', 'Digit7', 'Space', 'F5', 'KeyÜ', 'Enter']);
    expect(ctx.wake).toHaveBeenCalled();
  });

  it('records the repeat flag; an Esc tap makes a shape but Esc repeats do not', () => {
    ctx = setup('Locked');
    key('KeyA', 'a', { repeat: true });
    key('Escape', 'Escape');
    key('Escape', 'Escape', { repeat: true });
    key('Escape', 'Escape', { repeat: true });
    const got = drain(ctx.queue);
    expect(got).toHaveLength(2);
    expect(got[0]?.repeat).toBe(true);
    expect(got[1]?.code).toBe('Escape');
    expect(ctx.wake).toHaveBeenCalledTimes(4); // an Esc repeat still keeps the loop awake
  });

  it('pointer, wheel and move: positions come through; moves are coalesced', () => {
    ctx = setup('Locked');
    window.dispatchEvent(
      new MouseEvent('pointerdown', { clientX: 10, clientY: 20, cancelable: true }),
    );
    window.dispatchEvent(
      new WheelEvent('wheel', { clientX: 30, clientY: 40, deltaY: 120, cancelable: true }),
    );
    for (let i = 0; i < 5; i++) {
      window.dispatchEvent(new MouseEvent('pointermove', { clientX: i, clientY: i * 2 }));
    }
    const got = drain(ctx.queue);
    expect(got.map((i) => [i.type, i.x, i.y, i.dy])).toEqual([
      ['pointer', 10, 20, 0],
      ['wheel', 30, 40, 120],
    ]);
    const move = { x: 0, y: 0 };
    expect(ctx.queue.takeMove(move)).toBe(true);
    expect(move).toEqual({ x: 4, y: 8 });
  });

  it('a key the desktop main swallowed still produces an intent', () => {
    ctx = setup('Locked');
    ctx.router.stop();
    let push: (code: string) => void = () => undefined;
    ctx.router.start((cb) => {
      push = cb;
      return () => undefined;
    });
    push('KeyR');
    expect(drain(ctx.queue).map((i) => i.code)).toEqual(['KeyR']);
  });

  it('queues nothing in Menu, Locking or Unlocking', () => {
    for (const state of ['Menu', 'Locking', 'Unlocking'] as const) {
      ctx = setup(state);
      key('KeyA', 'a');
      window.dispatchEvent(new MouseEvent('pointerdown', { cancelable: true }));
      window.dispatchEvent(new MouseEvent('pointermove'));
      expect(ctx.queue.pending, state).toBe(false);
      expect(ctx.wake).not.toHaveBeenCalled();
      ctx.router.stop();
    }
    ctx = setup('Menu');
  });
});
