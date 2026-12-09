/** The one platform boundary (§6.4). Game and UI code never ask "am I in Electron?". */
export interface Shell {
  readonly kind: 'web' | 'desktop';
  readonly guarantees: { readonly blocksClose: boolean; readonly blocksEscExit: boolean };
  /** Fullscreen/kiosk + keyboard lock. Idempotent. */
  enterLock(): Promise<void>;
  /** Leave fullscreen/kiosk. Idempotent. */
  exitLock(): Promise<void>;
  /** Desktop: real quit (main refuses while locked). Web: no-op. */
  requestQuit(): Promise<void>;
  /** Fires when the platform forcibly exits fullscreen while we are locked. */
  onLockLost(cb: () => void): () => void;
  /** Is the platform already locked (e.g. renderer reloaded while main stayed in kiosk)? */
  queryLocked(): Promise<boolean>;
  /** Keys the platform swallowed before the page saw them. Returns an unsubscribe function. */
  onSyntheticKey(cb: (code: string) => void): () => void;
}
