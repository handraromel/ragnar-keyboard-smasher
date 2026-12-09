import { reportError } from '../core/errors';
import type { Shell } from './shell';

/**
 * Best-effort lock in a browser tab (§6.4): Fullscreen API + Keyboard Lock + `beforeunload`.
 * If the browser forces an exit, `onLockLost` fires and the controller stays logically Locked.
 */
export class WebShell implements Shell {
  readonly kind = 'web';
  readonly guarantees = { blocksClose: false, blocksEscExit: false } as const;
  readonly #lockLostListeners = new Set<() => void>();
  readonly #abort = new AbortController();
  #locked = false;

  constructor() {
    document.addEventListener(
      'fullscreenchange',
      () => {
        if (this.#locked && document.fullscreenElement === null) {
          for (const cb of [...this.#lockLostListeners]) cb();
        }
      },
      { signal: this.#abort.signal },
    );
  }

  /** Removes every listener this shell registered. */
  dispose(): void {
    this.#locked = false;
    this.#abort.abort();
    window.removeEventListener('beforeunload', this.#onBeforeUnload);
    this.#lockLostListeners.clear();
  }

  async enterLock(): Promise<void> {
    if (document.fullscreenElement === null) {
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    }
    this.#locked = true;
    window.addEventListener('beforeunload', this.#onBeforeUnload);
    const keyboard = navigator.keyboard;
    if (keyboard !== undefined) {
      try {
        await keyboard.lock(); // no argument: captures all keys, incl. Esc and browser shortcuts
      } catch (err) {
        reportError(err); // best effort: Firefox/Safari have no Keyboard Lock (§9)
      }
    }
  }

  async exitLock(): Promise<void> {
    this.#locked = false; // set first: our own exit must not look like a forced one
    window.removeEventListener('beforeunload', this.#onBeforeUnload);
    navigator.keyboard?.unlock();
    if (document.fullscreenElement !== null) await document.exitFullscreen();
  }

  requestQuit(): Promise<void> {
    return Promise.resolve(); // a browser tab cannot quit itself
  }

  onLockLost(cb: () => void): () => void {
    this.#lockLostListeners.add(cb);
    return () => {
      this.#lockLostListeners.delete(cb);
    };
  }

  queryLocked(): Promise<boolean> {
    return Promise.resolve(false); // a fresh page load always starts at the menu
  }

  onSyntheticKey(_cb: (code: string) => void): () => void {
    return () => undefined; // the browser never swallows keys before the page
  }

  readonly #onBeforeUnload = (event: BeforeUnloadEvent): void => {
    event.preventDefault();
  };
}
