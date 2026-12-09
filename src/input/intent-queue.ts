import { INTENT_QUEUE_SIZE } from '../core/config';

/** What the router normalizes DOM events into (§6.5). */
export type IntentType = 'key' | 'pointer' | 'move' | 'wheel';

/** One preallocated, mutable slot. Consumers must not keep a reference past the visit callback. */
export interface Intent {
  type: IntentType;
  code: string;
  /** Printable letter/digit, or null (§6.5: `/^[\p{L}\p{N}]$/u`). */
  char: string | null;
  repeat: boolean;
  x: number;
  y: number;
  dy: number;
}

function createIntent(): Intent {
  return { type: 'key', code: '', char: null, repeat: false, x: 0, y: 0, dy: 0 };
}

/**
 * Fixed-size ring buffer between the router (producer, DOM events) and the frame loop
 * (consumer). Nothing is allocated per event. Pointer moves are coalesced: only the latest
 * position per frame is kept, in two fields rather than the ring.
 * When the ring is full the NEW intent is dropped (flood protection).
 */
export class IntentQueue {
  readonly #slots: Intent[];
  #head = 0;
  #size = 0;
  #moveX = 0;
  #moveY = 0;
  #moveDirty = false;

  constructor(capacity: number = INTENT_QUEUE_SIZE) {
    this.#slots = Array.from({ length: capacity }, createIntent);
  }

  get pending(): boolean {
    return this.#size > 0 || this.#moveDirty;
  }

  #next(type: IntentType): Intent | null {
    if (this.#size === this.#slots.length) return null;
    const slot = this.#slots[(this.#head + this.#size) % this.#slots.length];
    if (slot === undefined) return null;
    this.#size++;
    slot.type = type;
    slot.code = '';
    slot.char = null;
    slot.repeat = false;
    slot.x = 0;
    slot.y = 0;
    slot.dy = 0;
    return slot;
  }

  pushKey(code: string, char: string | null, repeat: boolean): void {
    const s = this.#next('key');
    if (s === null) return;
    s.code = code;
    s.char = char;
    s.repeat = repeat;
  }

  pushPointer(x: number, y: number): void {
    const s = this.#next('pointer');
    if (s === null) return;
    s.x = x;
    s.y = y;
  }

  pushWheel(x: number, y: number, dy: number): void {
    const s = this.#next('wheel');
    if (s === null) return;
    s.x = x;
    s.y = y;
    s.dy = dy;
  }

  /** Coalesced: overwrites the previous unconsumed position. */
  pushMove(x: number, y: number): void {
    this.#moveX = x;
    this.#moveY = y;
    this.#moveDirty = true;
  }

  /**
   * Visits at most `max` intents in order and discards the rest (spawn throttle, §6.6). Returns
   * how many were queued, so the caller can still count dropped ones as input. The coalesced
   * pointer position is read separately with `takeMove`.
   */
  drain(max: number, visit: (intent: Intent) => void): number {
    const total = this.#size;
    const n = Math.min(total, max);
    for (let i = 0; i < n; i++) {
      const slot = this.#slots[(this.#head + i) % this.#slots.length];
      if (slot !== undefined) visit(slot);
    }
    this.#head = 0;
    this.#size = 0;
    return total;
  }

  /** The coalesced pointer position since the last call, or null. Writes into `out`. */
  takeMove(out: { x: number; y: number }): boolean {
    if (!this.#moveDirty) return false;
    out.x = this.#moveX;
    out.y = this.#moveY;
    this.#moveDirty = false;
    return true;
  }

  clear(): void {
    this.#head = 0;
    this.#size = 0;
    this.#moveDirty = false;
  }
}
