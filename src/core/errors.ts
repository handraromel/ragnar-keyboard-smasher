import { TOAST_MIN_INTERVAL_MS } from './config';

/**
 * The one error path (§6.10): every failure is logged; if it has a user message the sink shows it.
 * Errors never unlock the app: `fatal` only changes what is shown, never the lock state.
 */
export class AppError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'AppError';
  }
}

export interface ReportOptions {
  userMessage?: string;
  fatal?: boolean;
}

export interface ErrorSink {
  /** Plain-language, non-fatal message for the parent. */
  toast(message: string): void;
  /** Full-screen parent-facing panel with "Reload" (Phase 5). Falls back to `toast` when absent. */
  fatal?(message: string): void;
}

let sink: ErrorSink | null = null;
const lastShownAt = new Map<string, number>();
let lastAnyShownAt = Number.NEGATIVE_INFINITY;

export function setErrorSink(next: ErrorSink | null): void {
  sink = next;
}

/** Test helper: forget rate-limit memory. */
export function resetErrorState(): void {
  lastShownAt.clear();
  lastAnyShownAt = Number.NEGATIVE_INFINITY;
  sink = null;
}

function describe(err: unknown): string {
  if (err instanceof Error) return err.stack ?? `${err.name}: ${err.message}`;
  try {
    return typeof err === 'string' ? err : JSON.stringify(err);
  } catch {
    return String(err);
  }
}

function writeLog(level: 'warn' | 'error', text: string): void {
  console[level](text);
  try {
    window.ragnarShell?.log(level, text);
  } catch (logErr) {
    console.error('Could not forward log to main:', logErr);
  }
}

export function reportError(err: unknown, opts: ReportOptions = {}): void {
  writeLog('error', describe(err));
  const message = opts.userMessage;
  if (message === undefined) return;
  const now = performance.now();
  // Deduped by message and rate-limited to one toast per TOAST_MIN_INTERVAL_MS (§6.10).
  if (!opts.fatal) {
    const sameAt = lastShownAt.get(message);
    if (sameAt !== undefined && now - sameAt < TOAST_MIN_INTERVAL_MS) return;
    if (now - lastAnyShownAt < TOAST_MIN_INTERVAL_MS) return;
  }
  lastShownAt.set(message, now);
  lastAnyShownAt = now;
  try {
    if (opts.fatal && sink?.fatal) sink.fatal(message);
    else sink?.toast(message);
  } catch (sinkErr) {
    console.error('Error sink failed:', sinkErr);
  }
}

/** Logs a non-error diagnostic that must not be silent (e.g. a degraded-but-working path). */
export function reportWarning(text: string): void {
  writeLog('warn', text);
}

/** Global hooks (§6.10). They log only: an unexpected error has no safe plain-language message. */
export function installGlobalErrorHandlers(): void {
  window.addEventListener('error', (event) => {
    reportError(event.error ?? new Error(event.message));
  });
  window.addEventListener('unhandledrejection', (event) => {
    reportError(event.reason);
  });
}
