import type { RagnarShellApi } from '../../shared/ipc-contract';

declare global {
  interface Window {
    /** Present only in the desktop app (preload bridge). */
    readonly ragnarShell?: RagnarShellApi;
  }

  /** Keyboard Lock API (Chromium); not in lib.dom. */
  interface Navigator {
    readonly keyboard?: {
      lock(keyCodes?: readonly string[]): Promise<void>;
      unlock(): void;
    };
  }
}

export {};
