// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppState } from '../../src/app/states';
import { InputRouter } from '../../src/input/input-router';

function setup(initial: AppState) {
  const controller = {
    state: initial,
    relockPending: false,
    relockOnGesture: vi.fn(() => Promise.resolve()),
  };
  const guard = {
    escDown: vi.fn(),
    escUp: vi.fn(),
    other: vi.fn(),
    touch: vi.fn(),
  };
  // The router only needs this surface of the guard.
  const router = new InputRouter(controller, guard as never);
  return { controller, guard, router };
}

function key(type: 'keydown' | 'keyup', code: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const e = new KeyboardEvent(type, { code, key: code, bubbles: true, cancelable: true, ...init });
  window.dispatchEvent(e);
  return e;
}

describe('InputRouter', () => {
  let ctx: ReturnType<typeof setup>;
  afterEach(() => {
    ctx.router.stop();
  });

  describe('while Locked', () => {
    beforeEach(() => {
      ctx = setup('Locked');
      ctx.router.start();
    });

    it('swallows keys and routes Esc down / up to the guard', () => {
      expect(key('keydown', 'Escape').defaultPrevented).toBe(true);
      expect(ctx.guard.escDown).toHaveBeenCalledWith(false);
      expect(key('keydown', 'Escape', { repeat: true }).defaultPrevented).toBe(true);
      expect(ctx.guard.escDown).toHaveBeenLastCalledWith(true);
      key('keyup', 'Escape');
      expect(ctx.guard.escUp).toHaveBeenCalledOnce();
    });

    it('any other key is "other" input and is never delivered to the page', () => {
      const seenByPage = vi.fn();
      document.body.addEventListener('keydown', seenByPage);
      for (const code of ['KeyA', 'Tab', 'Space', 'F5', 'Backspace', 'ArrowLeft']) {
        expect(key('keydown', code).defaultPrevented).toBe(true);
      }
      expect(ctx.guard.other).toHaveBeenCalledTimes(6);
      expect(ctx.guard.escDown).not.toHaveBeenCalled();
      expect(seenByPage).not.toHaveBeenCalled(); // stopPropagation in the capture phase
    });

    it('a key release is activity but does not cancel a hold', () => {
      key('keyup', 'KeyA');
      expect(ctx.guard.touch).toHaveBeenCalled();
      expect(ctx.guard.other).not.toHaveBeenCalled();
    });

    it('ignores IME composition keys for the gate but still swallows them', () => {
      const e = key('keydown', 'KeyA', { isComposing: true });
      expect(e.defaultPrevented).toBe(true);
      expect(ctx.guard.other).not.toHaveBeenCalled();
    });

    it('pointer down, wheel and aux click cancel a hold; the browser defaults are cancelled', () => {
      for (const type of ['pointerdown', 'wheel', 'auxclick']) {
        const e = new Event(type, { bubbles: true, cancelable: true });
        window.dispatchEvent(e);
        expect(e.defaultPrevented).toBe(true);
      }
      expect(ctx.guard.other).toHaveBeenCalledTimes(3);
    });

    it('pointer move and up are activity only; move is not swallowed', () => {
      const move = new Event('pointermove', { bubbles: true, cancelable: true });
      window.dispatchEvent(move);
      const up = new Event('pointerup', { bubbles: true, cancelable: true });
      window.dispatchEvent(up);
      expect(ctx.guard.touch).toHaveBeenCalledTimes(2);
      expect(ctx.guard.other).not.toHaveBeenCalled();
      expect(move.defaultPrevented).toBe(false);
      expect(up.defaultPrevented).toBe(true);
    });

    it('cancels context menu, drag, selection and touch scrolling without ending a hold', () => {
      for (const type of ['contextmenu', 'dragstart', 'selectstart', 'touchstart', 'touchmove']) {
        const e = new Event(type, { bubbles: true, cancelable: true });
        window.dispatchEvent(e);
        expect(e.defaultPrevented, type).toBe(true);
      }
      expect(ctx.guard.other).not.toHaveBeenCalled();
    });

    it('window blur and a hidden page cancel a hold', () => {
      window.dispatchEvent(new Event('blur'));
      expect(ctx.guard.other).toHaveBeenCalledTimes(1);
      vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
      document.dispatchEvent(new Event('visibilitychange'));
      expect(ctx.guard.other).toHaveBeenCalledTimes(2);
      vi.restoreAllMocks();
    });

    it('re-locks on a gesture only while a re-lock is pending', () => {
      key('keydown', 'KeyA');
      expect(ctx.controller.relockOnGesture).not.toHaveBeenCalled();
      ctx.controller.relockPending = true;
      key('keydown', 'KeyA');
      expect(ctx.controller.relockOnGesture).toHaveBeenCalledOnce();
      window.dispatchEvent(new Event('pointerup', { cancelable: true }));
      expect(ctx.controller.relockOnGesture).toHaveBeenCalledTimes(2);
      key('keydown', 'Escape'); // Esc is not an activation gesture
      expect(ctx.controller.relockOnGesture).toHaveBeenCalledTimes(2);
    });

    it('treats a key the desktop main swallowed as other input', () => {
      let push: (code: string) => void = () => undefined;
      ctx.router.stop();
      ctx.router.start((cb) => {
        push = cb;
        return () => undefined;
      });
      push('KeyR');
      expect(ctx.guard.other).toHaveBeenCalledTimes(1);
    });

    it('start() is idempotent and stop() removes every listener', () => {
      ctx.router.start();
      key('keydown', 'KeyA');
      expect(ctx.guard.other).toHaveBeenCalledTimes(1);
      ctx.router.stop();
      expect(key('keydown', 'KeyA').defaultPrevented).toBe(false);
      expect(ctx.guard.other).toHaveBeenCalledTimes(1);
    });
  });

  describe('in Menu', () => {
    beforeEach(() => {
      ctx = setup('Menu');
      ctx.router.start();
    });

    it('leaves every default alone and feeds nothing to the guard', () => {
      expect(key('keydown', 'Tab').defaultPrevented).toBe(false);
      expect(key('keydown', 'Escape').defaultPrevented).toBe(false);
      const click = new Event('pointerdown', { bubbles: true, cancelable: true });
      window.dispatchEvent(click);
      expect(click.defaultPrevented).toBe(false);
      expect(ctx.guard.escDown).not.toHaveBeenCalled();
      expect(ctx.guard.other).not.toHaveBeenCalled();
    });
  });

  it('swallows input during Locking and Unlocking, but only Locked feeds the gate', () => {
    for (const state of ['Locking', 'Unlocking'] as const) {
      ctx = setup(state);
      ctx.router.start();
      expect(key('keydown', 'KeyA').defaultPrevented).toBe(true);
      ctx.router.stop();
    }
  });
});
