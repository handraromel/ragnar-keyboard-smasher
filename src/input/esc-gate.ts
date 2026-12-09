/**
 * Pure Esc-hold gate (§6.2): no DOM, no timers. Time is injected, so it is deterministic.
 * The router feeds it every input; the frame loop calls `tick(now)` while a hold is active.
 */
export type GateResult =
  | { kind: 'idle' }
  | { kind: 'holding'; progress: number } // 0..1, drives the ring
  | { kind: 'cancelled' }
  | { kind: 'exit' };

export class EscHoldGate {
  #downAt: number | null = null;
  #lastRepeatAt: number | null = null; // null = no repeats seen in this hold
  readonly #holdMs: number;
  readonly #repeatGapMs: number;

  constructor(holdMs: number, repeatGapMs: number) {
    this.#holdMs = holdMs;
    this.#repeatGapMs = repeatGapMs;
  }

  get isHolding(): boolean {
    return this.#downAt !== null;
  }

  /** Esc keydown. A repeat event never starts a hold (the first keydown might have been missed). */
  escDown(isRepeat: boolean, now: number): GateResult {
    if (!isRepeat) {
      this.#downAt = now;
      this.#lastRepeatAt = null;
    } else if (this.#downAt !== null) {
      this.#lastRepeatAt = now;
    }
    return this.tick(now);
  }

  escUp(): GateResult {
    return this.#cancel();
  }

  /** Any non-Esc key, pointer, touch or wheel input; also window blur / page hidden. */
  other(): GateResult {
    return this.#cancel();
  }

  tick(now: number): GateResult {
    if (this.#downAt === null) return { kind: 'idle' };
    if (this.#lastRepeatAt !== null && now - this.#lastRepeatAt > this.#repeatGapMs) {
      return this.#cancel(); // repeats stopped without a keyup: the key was probably released unseen
    }
    const held = now - this.#downAt;
    if (held >= this.#holdMs) {
      this.#downAt = null;
      this.#lastRepeatAt = null;
      return { kind: 'exit' };
    }
    return { kind: 'holding', progress: Math.max(0, held / this.#holdMs) };
  }

  #cancel(): GateResult {
    const wasHolding = this.#downAt !== null;
    this.#downAt = null;
    this.#lastRepeatAt = null;
    return wasHolding ? { kind: 'cancelled' } : { kind: 'idle' };
  }
}
