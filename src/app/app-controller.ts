import { TRANSITION_TIMEOUT_MS } from '../core/config';
import { AppError, reportError } from '../core/errors';
import type { Shell } from '../shell/shell';
import { canTransition, type AppState, type ReturnReason } from './states';

type Report = (err: unknown, opts?: { userMessage?: string; fatal?: boolean }) => void;
type StateListener = (state: AppState, previous: AppState) => void;

export const LOCK_FAILED_MESSAGE = 'Could not switch to full screen. Please try again.';
/** §9: the web build's fullscreen request was rejected. */
export const WEB_LOCK_FAILED_MESSAGE = 'Full screen was blocked by the browser. Press Play again.';
export const UNLOCK_FAILED_MESSAGE = 'Could not leave play mode. Hold Esc for 10 seconds again.';
export const RELOCK_FAILED_MESSAGE = 'Full screen was blocked by the browser. Tap again.';
export const QUIT_FAILED_MESSAGE = 'Could not quit. Please try again.';

/**
 * The one owner of app state (§6.3). Rules that remove races:
 *  - one transition at a time; a request during a transition is rejected, never queued;
 *  - each transition has an epoch token: a result that arrives after its transition was given up
 *    (timeout) is stale and never overwrites newer state;
 *  - every await is in try/catch; a failed lock → Menu, a failed unlock → stays Locked.
 */
export class AppController {
  #state: AppState = 'Menu';
  #busy = false;
  #epoch = 0;
  #relockPending = false;
  #relocking = false;
  readonly #stateListeners = new Set<StateListener>();
  readonly #relockListeners = new Set<(pending: boolean) => void>();
  readonly #shell: Shell;
  readonly #report: Report;
  readonly #offLockLost: () => void;

  constructor(shell: Shell, report: Report = reportError) {
    this.#shell = shell;
    this.#report = report;
    this.#offLockLost = shell.onLockLost(() => {
      this.#onLockLost();
    });
  }

  get state(): AppState {
    return this.#state;
  }

  /** True while the platform forced us out of fullscreen and we wait for a gesture to re-enter. */
  get relockPending(): boolean {
    return this.#relockPending;
  }

  subscribe(listener: StateListener): () => void {
    this.#stateListeners.add(listener);
    return () => {
      this.#stateListeners.delete(listener);
    };
  }

  subscribeRelockPending(listener: (pending: boolean) => void): () => void {
    this.#relockListeners.add(listener);
    return () => {
      this.#relockListeners.delete(listener);
    };
  }

  dispose(): void {
    this.#offLockLost();
    this.#epoch++;
  }

  /**
   * Adopts the platform's lock if it is already engaged (renderer reloaded after a crash while the
   * main process stayed in kiosk, §7.2). Without this the baby would see a menu inside a kiosk.
   */
  async init(): Promise<void> {
    try {
      const locked = await this.#shell.queryLocked();
      if (locked && this.#state === 'Menu' && !this.#busy) this.#set('Locked');
    } catch (err) {
      this.#report(err);
    }
  }

  /** Menu → Locking → Locked. Resolves true when the app is Locked afterwards. */
  play(): Promise<boolean> {
    return this.#transition(
      'Menu',
      'Locking',
      () => this.#shell.enterLock(),
      'Locked',
      this.#shell.kind === 'web' ? WEB_LOCK_FAILED_MESSAGE : LOCK_FAILED_MESSAGE,
    );
  }

  /** Locked → Unlocking → Menu. The one exit path for the Esc hold and the inactivity timeout. */
  returnToMenu(_reason: ReturnReason): Promise<boolean> {
    return this.#transition(
      'Locked',
      'Unlocking',
      () => this.#shell.exitLock(),
      'Menu',
      UNLOCK_FAILED_MESSAGE,
    );
  }

  /** Menu only. Desktop main refuses on its own if it is not unlocked. */
  async quit(): Promise<void> {
    if (this.#state !== 'Menu' || this.#busy) return;
    try {
      await this.#shell.requestQuit();
    } catch (err) {
      this.#report(err, { userMessage: QUIT_FAILED_MESSAGE });
    }
  }

  /**
   * Web: after a forced fullscreen exit, re-enter on the next user gesture. Must be called
   * synchronously from the gesture handler (fullscreen needs transient user activation).
   */
  async relockOnGesture(): Promise<void> {
    if (this.#state !== 'Locked' || !this.#relockPending || this.#busy || this.#relocking) return;
    this.#relocking = true;
    try {
      await this.#shell.enterLock();
      if (this.#state === 'Locked') {
        this.#setRelockPending(false);
      } else {
        await this.#shell.exitLock(); // the parent left play meanwhile: do not leave a stray lock
      }
    } catch (err) {
      this.#report(err, { userMessage: RELOCK_FAILED_MESSAGE });
    } finally {
      this.#relocking = false;
    }
  }

  #onLockLost(): void {
    // Only a lost lock while Locked matters. During Unlocking/Menu the exit is expected.
    if (this.#state === 'Locked') this.#setRelockPending(true);
  }

  async #transition(
    from: AppState,
    via: AppState,
    run: () => Promise<void>,
    to: AppState,
    failMessage: string,
  ): Promise<boolean> {
    if (this.#state !== from || this.#busy) return false; // idempotent: no double submit
    const epoch = ++this.#epoch;
    this.#busy = true;
    this.#set(via);

    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        reject(new AppError(`${via} did not finish within ${TRANSITION_TIMEOUT_MS} ms`));
      }, TRANSITION_TIMEOUT_MS);
    });
    const op = (async () => {
      await run();
    })();
    // A result that arrives after we gave up is stale: never apply it, but make the platform match.
    op.then(
      () => {
        if (epoch !== this.#epoch) this.#reconcile(via);
      },
      (err: unknown) => {
        if (epoch !== this.#epoch) this.#report(err);
      },
    );

    try {
      await Promise.race([op, deadline]);
      if (epoch === this.#epoch) this.#set(to);
      return epoch === this.#epoch;
    } catch (err) {
      if (epoch === this.#epoch) {
        this.#set(from); // failed lock → Menu; failed unlock → Locked (errors never unlock)
        this.#epoch++; // anything still in flight from this transition is now stale
      }
      this.#report(err, { userMessage: failMessage });
      return false;
    } finally {
      clearTimeout(timer);
      this.#busy = false; // this transition is the only owner of the flag
    }
  }

  /** A late `enterLock`/`exitLock` finished after its transition was abandoned: undo the drift. */
  #reconcile(via: AppState): void {
    if (this.#busy) return; // a newer transition owns the platform now
    let fix: Promise<void> | null = null;
    if (via === 'Locking' && this.#state === 'Menu') fix = this.#shell.exitLock();
    else if (via === 'Unlocking' && this.#state === 'Locked') fix = this.#shell.enterLock();
    fix?.catch((err: unknown) => {
      this.#report(err);
    });
  }

  #set(next: AppState): void {
    const previous = this.#state;
    if (previous === next) return;
    if (!canTransition(previous, next)) {
      throw new AppError(`Illegal state transition ${previous} → ${next}`);
    }
    this.#state = next;
    if (previous === 'Locked') this.#setRelockPending(false);
    for (const listener of [...this.#stateListeners]) {
      try {
        listener(next, previous);
      } catch (err) {
        this.#report(err);
      }
    }
  }

  #setRelockPending(pending: boolean): void {
    if (this.#relockPending === pending) return;
    this.#relockPending = pending;
    for (const listener of [...this.#relockListeners]) {
      try {
        listener(pending);
      } catch (err) {
        this.#report(err);
      }
    }
  }
}
