import type { RagnarShellApi } from '../../shared/ipc-contract';
import type { Shell } from './shell';

/**
 * Thin wrapper over the preload bridge. The renderer never calls the HTML Fullscreen API on
 * desktop: the window is OS-level fullscreen/kiosk, so Esc is just a normal key (§6.4).
 */
export class DesktopShell implements Shell {
  readonly kind = 'desktop';
  readonly guarantees = { blocksClose: true, blocksEscExit: true } as const;
  readonly #api: RagnarShellApi;

  constructor(api: RagnarShellApi) {
    this.#api = api;
  }

  enterLock(): Promise<void> {
    return this.#api.lock();
  }

  exitLock(): Promise<void> {
    return this.#api.unlock();
  }

  requestQuit(): Promise<void> {
    return this.#api.quit();
  }

  /** Main enforces fullscreen itself and re-enters it; the renderer is never told. */
  onLockLost(_cb: () => void): () => void {
    return () => undefined;
  }

  async queryLocked(): Promise<boolean> {
    return (await this.#api.getLockState()) === 'locked';
  }

  onSyntheticKey(cb: (code: string) => void): () => void {
    return this.#api.onSyntheticKey(cb);
  }
}
