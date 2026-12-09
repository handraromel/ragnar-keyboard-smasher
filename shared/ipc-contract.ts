/**
 * IPC contract between the Electron main process and the renderer: single source of truth.
 * Channel names, payload types and the shape of the object exposed by the preload bridge.
 */
export const IPC = {
  lock: 'ragnar:lock',
  unlock: 'ragnar:unlock',
  quit: 'ragnar:quit',
  getLockState: 'ragnar:get-lock-state',
  log: 'ragnar:log',
  syntheticKey: 'ragnar:synthetic-key',
} as const;

export const LOG_LEVELS = ['info', 'warn', 'error'] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];
export const MAX_LOG_MESSAGE_LENGTH = 2000;

/** What the renderer is told about the authoritative (main-process) lock state. */
export type ReportedLockState = 'locked' | 'unlocked';

export function isLogLevel(value: unknown): value is LogLevel {
  return typeof value === 'string' && (LOG_LEVELS as readonly string[]).includes(value);
}

/** The minimal, frozen object preload exposes as `window.ragnarShell`. */
export interface RagnarShellApi {
  lock(): Promise<void>;
  unlock(): Promise<void>;
  quit(): Promise<void>;
  getLockState(): Promise<ReportedLockState>;
  log(level: LogLevel, message: string): void;
  /** Keys that main swallowed (blocklist). Returns an unsubscribe function. */
  onSyntheticKey(cb: (code: string) => void): () => void;
}
