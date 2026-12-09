import { AMBIENT_FRAME_MS, MAX_FRAME_DT_MS } from '../core/config';
import { reportError } from '../core/errors';

export interface LoopOptions {
  /** One frame of work. Return true to keep running, false to sleep (the next `wake()` resumes). */
  frame: (now: number, dt: number) => boolean;
  /** The app's only frame scheduler. Injected so tests drive it by hand. */
  requestFrame: (cb: () => void) => number;
  cancelFrame: (id: number) => void;
  now: () => number;
  /** Ambient mode runs at ~30 fps by skipping frames that arrive too early. */
  throttled?: () => boolean;
}

type LoopState = 'stopped' | 'running' | 'asleep';

/**
 * The one frame loop (§6.6): exactly one instance, one rAF id; the Esc-hold poll and the game
 * both run inside its `frame` callback. It sleeps (stops scheduling) when `frame` returns false
 * and `wake()` (idempotent) resumes it. `stop()` ends it, e.g. when the menu is showing.
 * Pausing for a hidden page needs no listener: the browser stops delivering frames, and the dt
 * clamp absorbs the gap on return.
 */
export class GameLoop {
  readonly #opts: LoopOptions;
  #state: LoopState = 'stopped';
  #id: number | null = null;
  #last = -1;
  #lastRun = -1e9;
  readonly #onFrame = (): void => {
    this.#id = null;
    this.#run();
  };

  constructor(options: LoopOptions) {
    this.#opts = options;
  }

  get state(): LoopState {
    return this.#state;
  }

  start(): void {
    if (this.#state === 'running') return;
    this.#state = 'running';
    this.#schedule();
  }

  /** Resume from sleep. No-op while running (already scheduled) or stopped (not playing). */
  wake(): void {
    if (this.#state !== 'asleep') return;
    this.#state = 'running';
    this.#schedule();
  }

  stop(): void {
    this.#state = 'stopped';
    if (this.#id !== null) this.#opts.cancelFrame(this.#id);
    this.#id = null;
  }

  #schedule(): void {
    if (this.#id !== null) return;
    this.#last = -1; // dt restarts from zero after a start or a wake
    this.#id = this.#opts.requestFrame(this.#onFrame);
  }

  #run(): void {
    if (this.#state !== 'running') return;
    const now = this.#opts.now();
    if (this.#opts.throttled?.() === true && now - this.#lastRun < AMBIENT_FRAME_MS - 2) {
      this.#id = this.#opts.requestFrame(this.#onFrame);
      return;
    }
    const dt = this.#last < 0 ? 0 : Math.min(now - this.#last, MAX_FRAME_DT_MS);
    this.#last = now;
    this.#lastRun = now;
    let keep = false;
    try {
      keep = this.#opts.frame(now, dt);
    } catch (err) {
      // Log and sleep: the next input retries, so a persistent bug cannot flood the log at 60 Hz.
      reportError(err);
    }
    if (this.#state !== 'running') return; // the frame itself stopped us (e.g. left Locked)
    if (keep) {
      this.#id = this.#opts.requestFrame(this.#onFrame);
    } else {
      this.#state = 'asleep';
    }
  }
}
