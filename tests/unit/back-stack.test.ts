// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AppState } from '../../src/app/states';
import { InputRouter } from '../../src/input/input-router';
import { BackStack } from '../../src/ui/back-stack';

describe('BackStack', () => {
  it('runs the topmost handler only, and reports whether it handled', () => {
    const b = new BackStack();
    const a = vi.fn();
    const c = vi.fn();
    expect(b.handle()).toBe(false);
    b.push(a);
    const popC = b.push(c);
    expect(b.handle()).toBe(true);
    expect(c).toHaveBeenCalledOnce();
    expect(a).not.toHaveBeenCalled();
    popC();
    b.handle();
    expect(a).toHaveBeenCalledOnce();
  });
});

describe('InputRouter in Menu: Esc goes back (§6.5)', () => {
  let router: InputRouter;
  afterEach(() => {
    router.stop();
  });
  const make = (state: AppState, back: () => boolean) => {
    const controller = {
      state,
      relockPending: false,
      relockOnGesture: vi.fn(() => Promise.resolve()),
    };
    router = new InputRouter(controller, {} as never, undefined, back);
    router.start();
  };
  const esc = (init: KeyboardEventInit = {}): KeyboardEvent => {
    const e = new KeyboardEvent('keydown', {
      code: 'Escape',
      key: 'Escape',
      bubbles: true,
      cancelable: true,
      ...init,
    });
    window.dispatchEvent(e);
    return e;
  };

  it('handled Esc is consumed; unhandled Esc is left alone', () => {
    const back = vi.fn(() => true);
    make('Menu', back);
    expect(esc().defaultPrevented).toBe(true);
    back.mockReturnValue(false);
    expect(esc().defaultPrevented).toBe(false);
  });

  it('ignores key repeats, and other keys keep their normal behaviour in Menu', () => {
    const back = vi.fn(() => true);
    make('Menu', back);
    esc({ repeat: true });
    expect(back).not.toHaveBeenCalled();
    const tab = new KeyboardEvent('keydown', {
      code: 'Tab',
      key: 'Tab',
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(tab);
    expect(tab.defaultPrevented).toBe(false);
  });

  it('is never called while Locked (Esc there is the exit hold)', () => {
    const back = vi.fn(() => true);
    const guard = { escDown: vi.fn(), escUp: vi.fn(), other: vi.fn(), touch: vi.fn() };
    const controller = {
      state: 'Locked' as AppState,
      relockPending: false,
      relockOnGesture: vi.fn(() => Promise.resolve()),
    };
    router = new InputRouter(controller, guard as never, undefined, back);
    router.start();
    esc();
    expect(back).not.toHaveBeenCalled();
    expect(guard.escDown).toHaveBeenCalled();
  });
});
