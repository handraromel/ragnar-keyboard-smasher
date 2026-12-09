import { ESC_HOLD_MS, ESC_REPEAT_GAP_MS, INACTIVITY_RETURN_MS } from '../core/config';
import { EscHoldGate, type GateResult } from '../input/esc-gate';
import type { AppController } from './app-controller';
import { InactivityTimer, type TimerApi } from './inactivity';

export interface ExitGuardOptions {
  now?: () => number;
  timers?: TimerApi;
  holdMs?: number;
  repeatGapMs?: number;
  inactivityMs?: number;
  /** 0..1 while holding, null when the hold ended or was cancelled. Drives the Esc ring (Phase 5). */
  onProgress?: (progress: number | null) => void;
}

/**
 * The two ways out of play, side by side: the Esc hold and the inactivity timeout. Both end in the
 * same call, `controller.returnToMenu()`, so there is one exit path (§4). Nothing here touches
 * the DOM and nothing here schedules frames: the router feeds it, and the game loop calls
 * `tick()` on every frame while `holding` (the loop never sleeps during a hold), so there is
 * exactly one rAF in the app.
 */
export class ExitGuard {
  readonly #controller: Pick<AppController, 'state' | 'subscribe' | 'returnToMenu'>;
  readonly #gate: EscHoldGate;
  readonly #inactivity: InactivityTimer;
  readonly #now: () => number;
  readonly #onProgress: (progress: number | null) => void;
  #lastProgress: number | null = null;

  constructor(
    controller: Pick<AppController, 'state' | 'subscribe' | 'returnToMenu'>,
    options: ExitGuardOptions = {},
  ) {
    this.#controller = controller;
    this.#now = options.now ?? (() => performance.now());
    this.#onProgress = options.onProgress ?? (() => undefined);
    this.#gate = new EscHoldGate(
      options.holdMs ?? ESC_HOLD_MS,
      options.repeatGapMs ?? ESC_REPEAT_GAP_MS,
    );
    this.#inactivity = new InactivityTimer(
      options.inactivityMs ?? INACTIVITY_RETURN_MS,
      () => {
        void this.#controller.returnToMenu('inactivity');
      },
      options.timers,
    );
    controller.subscribe((state) => {
      if (state === 'Locked') {
        this.#inactivity.start();
      } else {
        this.#inactivity.stop();
        this.#reset();
      }
    });
    if (controller.state === 'Locked') this.#inactivity.start();
  }

  get holding(): boolean {
    return this.#gate.isHolding;
  }

  /** Called by the game loop each frame. Checks the 10 s deadline and the stuck-key rule. */
  tick(): void {
    if (this.#controller.state !== 'Locked' || !this.#gate.isHolding) return;
    this.#apply(this.#gate.tick(this.#now()));
  }

  escDown(isRepeat: boolean): void {
    if (this.#controller.state !== 'Locked') return;
    this.#inactivity.touch();
    this.#apply(this.#gate.escDown(isRepeat, this.#now()));
  }

  escUp(): void {
    if (this.#controller.state !== 'Locked') return;
    this.#inactivity.touch();
    this.#apply(this.#gate.escUp());
  }

  /** Any non-Esc key, click, touch or wheel, or window blur / page hidden: cancels a hold. */
  other(): void {
    if (this.#controller.state !== 'Locked') return;
    this.#inactivity.touch();
    this.#apply(this.#gate.other());
  }

  /** Input that counts as activity but must not cancel a hold (pointer move, key release). */
  touch(): void {
    if (this.#controller.state === 'Locked') this.#inactivity.touch();
  }

  #apply(result: GateResult): void {
    switch (result.kind) {
      case 'holding':
        this.#setProgress(result.progress);
        break;
      case 'cancelled':
        this.#reset();
        break;
      case 'exit':
        this.#reset();
        void this.#controller.returnToMenu('esc-hold');
        break;
      case 'idle':
        break;
    }
  }

  #setProgress(progress: number | null): void {
    if (progress === this.#lastProgress) return;
    this.#lastProgress = progress;
    this.#onProgress(progress);
  }

  /** Forget any hold (the gate is already idle in every path that calls this, except a state exit). */
  #reset(): void {
    if (this.#gate.isHolding) this.#gate.other();
    this.#setProgress(null);
  }
}
