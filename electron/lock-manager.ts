import type { ReportedLockState } from '../shared/ipc-contract';

export type MainLockState = 'unlocked' | 'locking' | 'locked' | 'unlocking';

/** What "locked" means for the OS window. Implemented over a BrowserWindow in `lockdown.ts`. */
export interface KioskDriver {
  engage(): Promise<void>;
  release(): Promise<void>;
}

/**
 * The main process's own, authoritative lock state (§7.2). Lock/unlock run through one promise
 * chain, so window operations never interleave. Both are idempotent. A failed unlock leaves the
 * state `locked`: errors never unlock the app.
 */
export class LockManager {
  #state: MainLockState = 'unlocked';
  #chain: Promise<void> = Promise.resolve();
  #pending = 0; // operations queued or running
  readonly #driver: KioskDriver;
  readonly #onError: (err: unknown, what: string) => void;
  readonly #onChange: (state: MainLockState) => void;

  constructor(
    driver: KioskDriver,
    hooks: {
      onError?: (err: unknown, what: string) => void;
      onChange?: (state: MainLockState) => void;
    } = {},
  ) {
    this.#driver = driver;
    this.#onError = hooks.onError ?? (() => undefined);
    this.#onChange = hooks.onChange ?? (() => undefined);
  }

  get state(): MainLockState {
    return this.#state;
  }

  /** The state the renderer adopts after a reload: only a settled lock counts. */
  get reported(): ReportedLockState {
    return this.#state === 'locked' ? 'locked' : 'unlocked';
  }

  /**
   * The app may quit or close only when fully unlocked (or the OS is shutting down, see main).
   * A lock request that is queued but has not started yet already counts as "not unlocked".
   */
  get unlocked(): boolean {
    return this.#state === 'unlocked' && this.#pending === 0;
  }

  /** True while the window must stay fullscreen and focused. */
  get enforcing(): boolean {
    return this.#state === 'locked';
  }

  lock(): Promise<void> {
    return this.#enqueue(async () => {
      if (this.#state === 'locked') return;
      this.#set('locking');
      try {
        await this.#driver.engage();
        this.#set('locked');
      } catch (err) {
        this.#set('unlocked');
        await this.#undo(() => this.#driver.release(), 'rollback of a failed lock');
        throw err;
      }
    });
  }

  unlock(): Promise<void> {
    return this.#enqueue(async () => {
      if (this.#state === 'unlocked') return;
      this.#set('unlocking');
      try {
        await this.#driver.release();
        this.#set('unlocked');
      } catch (err) {
        this.#set('locked'); // errors never unlock
        await this.#undo(() => this.#driver.engage(), 'rollback of a failed unlock');
        throw err;
      }
    });
  }

  #enqueue(task: () => Promise<void>): Promise<void> {
    this.#pending++;
    const run = this.#chain.then(task);
    this.#chain = run.then(
      () => {
        this.#pending--;
      },
      () => {
        this.#pending--;
      },
    );
    return run;
  }

  async #undo(fn: () => Promise<void>, what: string): Promise<void> {
    try {
      await fn();
    } catch (err) {
      this.#onError(err, what);
    }
  }

  #set(next: MainLockState): void {
    this.#state = next;
    this.#onChange(next);
  }
}
