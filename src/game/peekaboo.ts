import {
  PEEKABOO_COOLDOWN_MS,
  PEEKABOO_MS,
  PEEKABOO_RANDOM_INPUTS,
  PEEKABOO_SLIDE_MS,
} from '../core/config';
import { clamp01, easeOut } from './easing';

export type PeekEdge = 0 | 1 | 2 | 3; // left, right, top, bottom

/**
 * Ragnar's peek-a-boo (§3.7.3): his photo, in the theme's frame, sometimes slides in from a screen
 * edge, wobbles for ~1.5 s and ducks back out. It starts on a combo, or at random after 15–40
 * inputs, and at most once per `PEEKABOO_COOLDOWN_MS`. This is the whole state machine: no
 * timers, everything is a function of the frame clock, and it is ONE reserved slot (a single
 * struct, never in the entity pool), so it can never push the entity cap.
 */
export class PeekABoo {
  edge: PeekEdge = 0;
  /** Where along the edge, 0..1. */
  along = 0.5;
  #startedAt = -Infinity;
  #lastAt = -Infinity;
  #count = 0;
  #threshold: number;
  readonly #random: () => number;

  constructor(random: () => number) {
    this.#random = random;
    this.#threshold = this.#nextThreshold();
  }

  #nextThreshold(): number {
    const [lo, hi] = PEEKABOO_RANDOM_INPUTS;
    return lo + Math.floor(this.#random() * (hi - lo + 1));
  }

  /** Counts one input. Returns true when this input starts a peek-a-boo. */
  input(now: number, combo: boolean): boolean {
    this.#count++;
    if (!combo && this.#count < this.#threshold) return false;
    if (now - this.#lastAt < PEEKABOO_COOLDOWN_MS || this.active(now)) return false;
    this.#lastAt = now;
    this.#startedAt = now;
    this.#count = 0;
    this.#threshold = this.#nextThreshold();
    this.edge = Math.min(3, Math.floor(this.#random() * 4)) as PeekEdge;
    this.along = 0.2 + this.#random() * 0.6;
    return true;
  }

  active(now: number): boolean {
    return now - this.#startedAt < PEEKABOO_MS;
  }

  /**
   * How far in view: 0 = hidden, 1 = fully peeking. Slides in over `PEEKABOO_SLIDE_MS`, holds,
   * slides out; under reduced motion the same number drives a fade in place (§3.7.5).
   */
  visibility(now: number): number {
    const t = now - this.#startedAt;
    if (t < 0 || t >= PEEKABOO_MS) return 0;
    if (t < PEEKABOO_SLIDE_MS) return easeOut(clamp01(t / PEEKABOO_SLIDE_MS));
    if (t > PEEKABOO_MS - PEEKABOO_SLIDE_MS) {
      return easeOut(clamp01((PEEKABOO_MS - t) / PEEKABOO_SLIDE_MS));
    }
    return 1;
  }

  /** Milliseconds since it started (for the wobble), or -1 when not active. */
  elapsed(now: number): number {
    return this.active(now) ? now - this.#startedAt : -1;
  }

  reset(): void {
    this.#startedAt = -Infinity;
    this.#lastAt = -Infinity;
    this.#count = 0;
    this.#threshold = this.#nextThreshold();
  }
}
