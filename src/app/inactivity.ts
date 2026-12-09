/**
 * Inactivity return (§3.2). One timer: `touch()` only stores `lastInputAt` (no per-key timer
 * work). The timeout wakes at the earliest possible deadline, checks `now - lastInputAt`, and
 * re-arms for the remainder if there was input meanwhile.
 */
export interface TimerApi {
  now(): number;
  setTimeout(cb: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

// Resolved lazily at call time so a test clock that replaces the globals is honoured.
const defaultApi: TimerApi = {
  now: () => performance.now(),
  setTimeout: (cb, ms) => setTimeout(cb, ms),
  clearTimeout: (handle) => {
    clearTimeout(handle as ReturnType<typeof setTimeout>);
  },
};

export class InactivityTimer {
  #lastInputAt = 0;
  #handle: unknown = null;
  readonly #timeoutMs: number;
  readonly #onExpire: () => void;
  readonly #api: TimerApi;

  constructor(timeoutMs: number, onExpire: () => void, api: TimerApi = defaultApi) {
    this.#timeoutMs = timeoutMs;
    this.#onExpire = onExpire;
    this.#api = api;
  }

  get running(): boolean {
    return this.#handle !== null;
  }

  /** Begin watching (idempotent). Starting counts as input. */
  start(): void {
    this.#lastInputAt = this.#api.now();
    if (this.#handle === null) this.#arm(this.#timeoutMs);
  }

  stop(): void {
    if (this.#handle !== null) this.#api.clearTimeout(this.#handle);
    this.#handle = null;
  }

  /** Record input. Cheap on purpose: no timer is touched. */
  touch(): void {
    this.#lastInputAt = this.#api.now();
  }

  #arm(ms: number): void {
    this.#handle = this.#api.setTimeout(() => {
      this.#fire();
    }, ms);
  }

  #fire(): void {
    this.#handle = null;
    const idle = this.#api.now() - this.#lastInputAt;
    if (idle >= this.#timeoutMs) {
      this.#onExpire();
    } else {
      this.#arm(this.#timeoutMs - idle);
    }
  }
}
