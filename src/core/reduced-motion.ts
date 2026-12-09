/**
 * `prefers-reduced-motion` (§3.7.5): read once, then kept current by one `matchMedia` change
 * listener (one of the few listeners the app owns, §10). Everything else reads `.value`.
 */
export interface MotionQuery {
  matches: boolean;
  addEventListener(type: 'change', cb: () => void, options?: { signal: AbortSignal }): void;
}

export class ReducedMotion {
  #value: boolean;
  readonly #listeners = new Set<(reduced: boolean) => void>();
  readonly #abort = new AbortController();

  constructor(query: MotionQuery | null) {
    this.#value = query?.matches ?? false;
    query?.addEventListener(
      'change',
      () => {
        this.#value = query.matches;
        for (const fn of [...this.#listeners]) fn(this.#value);
      },
      { signal: this.#abort.signal },
    );
  }

  get value(): boolean {
    return this.#value;
  }

  subscribe(fn: (reduced: boolean) => void): () => void {
    this.#listeners.add(fn);
    return () => {
      this.#listeners.delete(fn);
    };
  }

  dispose(): void {
    this.#abort.abort();
    this.#listeners.clear();
  }
}

export function createReducedMotion(): ReducedMotion {
  const query =
    typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  return new ReducedMotion(query);
}
