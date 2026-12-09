import type { AppController } from '../app/app-controller';
import type { ExitGuard } from '../app/exit-guard';
import type { IntentQueue } from './intent-queue';

/** Where normalized intents go, and how to wake the sleeping frame loop. */
export interface IntentSink {
  readonly queue: IntentQueue;
  wake(): void;
}

const PRINTABLE = /^[\p{L}\p{N}]$/u;

/**
 * The ONLY DOM input listener (§4, §6.5). While the app is not in Menu it swallows every default
 * action, feeds the exit guard synchronously (so ordering is exact), and, while Locked,
 * normalizes events into Intents in a fixed ring buffer for the frame loop. It does no rendering
 * or audio work itself.
 */
export class InputRouter {
  readonly #controller: Pick<AppController, 'state' | 'relockPending' | 'relockOnGesture'>;
  readonly #guard: ExitGuard;
  readonly #sink: IntentSink | null;
  readonly #back: (() => boolean) | null;
  #abort: AbortController | null = null;
  #offSynthetic: (() => void) | null = null;

  constructor(
    controller: Pick<AppController, 'state' | 'relockPending' | 'relockOnGesture'>,
    guard: ExitGuard,
    sink?: IntentSink,
    /** Menu only: Esc closes the topmost sheet/dialog. Returns true when it handled the key. */
    onBack?: () => boolean,
  ) {
    this.#controller = controller;
    this.#guard = guard;
    this.#sink = sink ?? null;
    this.#back = onBack ?? null;
  }

  /** Registers every listener once (idempotent). */
  start(onSyntheticKey?: (cb: (code: string) => void) => () => void): void {
    if (this.#abort !== null) return;
    const abort = new AbortController();
    this.#abort = abort;
    const opts = { capture: true, passive: false, signal: abort.signal } as const;

    window.addEventListener(
      'keydown',
      (e) => {
        this.#onKeyDown(e);
      },
      opts,
    );
    window.addEventListener(
      'keyup',
      (e) => {
        this.#onKeyUp(e);
      },
      opts,
    );
    window.addEventListener(
      'pointerdown',
      (e) => {
        if (!this.#swallow(e)) return;
        this.#guard.other();
        if (this.#locked()) {
          this.#sink?.queue.pushPointer(clientX(e), clientY(e));
          this.#sink?.wake();
        }
      },
      opts,
    );
    window.addEventListener(
      'pointerup',
      (e) => {
        if (!this.#swallow(e)) return;
        this.#guard.touch();
        this.#relockOnGesture();
      },
      opts,
    );
    window.addEventListener(
      'pointermove',
      (e) => {
        this.#guard.touch(); // activity, but a parent may nudge the mouse while holding Esc
        if (this.#locked()) {
          this.#sink?.queue.pushMove(clientX(e), clientY(e)); // coalesced: latest per frame
          this.#sink?.wake();
        }
      },
      opts,
    );
    window.addEventListener(
      'wheel',
      (e) => {
        if (!this.#swallow(e)) return;
        this.#guard.other();
        if (this.#locked()) {
          this.#sink?.queue.pushWheel(
            clientX(e),
            clientY(e),
            e instanceof WheelEvent ? e.deltaY : 0,
          );
          this.#sink?.wake();
        }
      },
      opts,
    );
    window.addEventListener(
      'auxclick',
      (e) => {
        if (!this.#swallow(e)) return;
        this.#guard.other();
      },
      opts,
    );
    for (const type of [
      'contextmenu',
      'dragstart',
      'selectstart',
      'gesturestart',
      'touchstart',
      'touchmove',
    ]) {
      window.addEventListener(
        type,
        (e) => {
          this.#swallow(e);
        },
        opts,
      );
    }
    // A key release could be lost when focus or visibility changes: treat both as "other" input.
    window.addEventListener(
      'blur',
      () => {
        this.#guard.other();
      },
      { signal: abort.signal },
    );
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.visibilityState === 'hidden') this.#guard.other();
      },
      { signal: abort.signal },
    );

    // Keys the desktop main process swallowed (Ctrl+R, F5, ...) still count as "other" input.
    this.#offSynthetic =
      onSyntheticKey?.((code) => {
        this.#guard.other();
        if (this.#locked()) {
          this.#sink?.queue.pushKey(code, null, false); // the baby still gets a shape
          this.#sink?.wake();
        }
      }) ?? null;
  }

  stop(): void {
    this.#abort?.abort();
    this.#abort = null;
    this.#offSynthetic?.();
    this.#offSynthetic = null;
  }

  /** While not in Menu: cancel the event's default action and stop it. Returns whether it did. */
  #swallow(e: Event): boolean {
    if (this.#controller.state === 'Menu') return false;
    e.preventDefault();
    e.stopPropagation();
    return true;
  }

  #onKeyDown(e: KeyboardEvent): void {
    if (this.#controller.state === 'Menu') {
      // Not locked: normal accessible behaviour. Esc only closes the Settings sheet / cropper.
      if (e.code === 'Escape' && !e.repeat && !e.isComposing && this.#back?.() === true) {
        e.preventDefault();
        e.stopPropagation();
      }
      return;
    }
    if (!this.#swallow(e) || e.isComposing) return;
    if (e.code === 'Escape') {
      this.#guard.escDown(e.repeat);
      // A tap gets a shape like any key; the repeats of a long hold do not (that would be 25/s).
      if (!e.repeat) this.#pushKey(e);
      else this.#sink?.wake(); // keep the loop awake: it polls the hold
    } else {
      this.#guard.other();
      this.#pushKey(e);
      this.#relockOnGesture();
    }
  }

  #pushKey(e: KeyboardEvent): void {
    if (!this.#locked() || this.#sink === null) return;
    const char = e.key.length <= 2 && PRINTABLE.test(e.key) ? e.key : null;
    this.#sink.queue.pushKey(e.code, char, e.repeat);
    this.#sink.wake();
  }

  #locked(): boolean {
    return this.#controller.state === 'Locked';
  }

  #onKeyUp(e: KeyboardEvent): void {
    if (!this.#swallow(e)) return;
    if (e.code === 'Escape') this.#guard.escUp();
    else this.#guard.touch();
  }

  #relockOnGesture(): void {
    if (this.#controller.relockPending) void this.#controller.relockOnGesture();
  }
}

function clientX(e: Event): number {
  return e instanceof MouseEvent ? e.clientX : 0;
}

function clientY(e: Event): number {
  return e instanceof MouseEvent ? e.clientY : 0;
}
