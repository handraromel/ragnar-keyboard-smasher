import {
  COMBO_COOLDOWN_MS,
  COMBO_INPUTS,
  COMBO_WINDOW_MS,
  ENTER_MS,
  RIPPLE_MS,
} from '../core/config';
import { clamp01, easeOut } from './easing';
import type { Entity, Particle, Ripple } from './entity';

/** Output of `pose`: one preallocated object reused for every entity, so nothing allocates (§3.7.1). */
export interface Pose {
  x: number;
  y: number;
  rotation: number;
  scaleX: number;
  scaleY: number;
  alpha: number;
}

export function createPose(): Pose {
  return { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1, alpha: 1 };
}

/** Enter keyframes: 0 → 1.15 (peak) → 1, with a vertical squash on the way up and a stretch back. */
function enterScale(p: number, out: Pose): void {
  if (p < 0.6) {
    const k = easeOut(p / 0.6);
    const s = 1.15 * k;
    out.scaleX = s * (1 + 0.12 * (1 - k)); // wide and flat while popping
    out.scaleY = s * (1 - 0.12 * (1 - k));
  } else {
    const k = easeOut((p - 0.6) / 0.4);
    const s = 1.15 - 0.15 * k;
    out.scaleX = s * (1 - 0.06 * (1 - k)); // slight stretch settling back
    out.scaleY = s * (1 + 0.06 * (1 - k));
  }
}

const TAU = Math.PI * 2;

/**
 * The themed idle behaviours (§3.5), pure functions of the time since birth `tb` and the entity's
 * `seed`. They add to the pose `pose()` already started (enter scale, drift), so the enter pop
 * still plays first and nothing is allocated.
 */
function themedIdle(e: Entity, tb: number, out: Pose): void {
  const ph = e.seed * TAU;
  const dir = e.vx < 0 ? -1 : 1; // horizontal movers face where they drift
  switch (e.behavior) {
    case 'orbit': {
      out.x += Math.cos(ph + tb / 600) * 14;
      out.y += Math.sin(ph + tb / 600) * 14;
      out.rotation = Math.sin(ph + tb / 900) * 0.2;
      break;
    }
    case 'rise': {
      out.y -= tb * 0.06;
      out.x += Math.sin(ph + tb / 300) * 5;
      const flicker = 1 + 0.035 * Math.sin(tb / 45);
      out.scaleX *= flicker;
      out.scaleY *= flicker;
      break;
    }
    case 'dash': {
      out.x += tb * 0.22;
      out.y -= tb * 0.11;
      out.rotation = 0.1 * Math.sin(tb / 90);
      break;
    }
    case 'swim': {
      out.x += dir * tb * 0.05;
      out.y += Math.sin(ph + tb / 400) * 6;
      out.rotation = Math.sin(tb / 180 + ph) * 0.12;
      out.scaleX *= dir;
      break;
    }
    case 'scuttle': {
      out.x += dir * (tb * 0.06 + Math.sin(tb / 70) * 3);
      out.rotation = Math.sin(tb / 110 + ph) * 0.08;
      out.scaleX *= dir;
      break;
    }
    case 'pulse': {
      const k = (Math.sin(ph + tb / 320) + 1) / 2;
      out.y -= tb * 0.03 + k * 8;
      out.scaleX *= 1 + 0.06 * k;
      out.scaleY *= 1 - 0.1 * k;
      break;
    }
    case 'hop': {
      const hop = Math.abs(Math.sin(ph + tb / 230));
      out.y -= hop * 28;
      const squash = (1 - hop) ** 4; // squashed right at the ground
      out.scaleX *= 1 + 0.1 * squash;
      out.scaleY *= 1 - 0.12 * squash;
      break;
    }
    case 'sway': {
      out.rotation = Math.sin(ph + tb / 380) * 0.22;
      break;
    }
    case 'roll': {
      out.x += dir * tb * 0.045;
      out.y += Math.sin(tb / 60) * 1.2;
      out.scaleX *= dir;
      break;
    }
    case 'spin-breathe':
    case 'hold':
      break;
  }
}

/**
 * Pose of an entity at time `now`: enter → idle → exit, all pure math from `bornAt` / `seed`
 * (§3.7.3). Continuous at every phase boundary: the exit is a factor applied to the pose the
 * entity had at `exitAt`, so a recycled entity (moved-up `exitAt`) never jumps.
 * Reduced motion: no squash, spin or drift; the entity fades in, stays and fades out (§3.7.5).
 */
export function pose(e: Entity, now: number, reduced: boolean, out: Pose): void {
  const tb = Math.min(now, e.exitAt) - e.bornAt; // time spent in enter/idle
  out.x = e.x;
  out.y = e.y;
  out.rotation = 0;
  out.alpha = 1;
  out.scaleX = 1;
  out.scaleY = 1;

  const enterP = clamp01(tb / ENTER_MS);
  if (reduced) {
    out.alpha = enterP;
  } else {
    if (enterP < 1) enterScale(enterP, out);
    // Drift away from the spawn point (ease-out: fast at first, settling), so spawns don't stack.
    const drift = easeOut(clamp01(tb / 1500)) * 1500;
    out.x += e.vx * drift;
    out.y += e.vy * drift;
    if (e.behavior !== 'spin-breathe' && e.behavior !== 'hold') {
      themedIdle(e, tb, out);
    } else if (e.behavior === 'spin-breathe') {
      const idleT = Math.max(0, tb - ENTER_MS);
      out.rotation = Math.sin(e.seed * 6.283 + tb / 700) * 0.35 + idleT * 0.0004 * (e.seed - 0.5);
      const breathe = 1 + 0.05 * Math.sin(e.seed * 6.283 + tb / 260) * clamp01(idleT / 200);
      out.scaleX *= breathe;
      out.scaleY *= breathe;
    } else if (e.kind === 'glyph' && tb > ENTER_MS) {
      // One wobble right after the pop, then hold still so the child can read the shape.
      const w = clamp01((tb - ENTER_MS) / 450);
      out.rotation = Math.sin(w * Math.PI * 2) * 0.12 * (1 - w);
    }
  }

  if (now > e.exitAt) {
    const p = clamp01((now - e.exitAt) / e.exitMs);
    const k = 1 - easeOut(p);
    out.alpha *= k;
    if (!reduced) {
      out.scaleX *= k;
      out.scaleY *= k;
    }
  }
}

/** Particle position/alpha at `now`; returns false when it has expired. Analytic, no integration. */
export function particleState(
  p: Particle,
  now: number,
  out: { x: number; y: number; alpha: number; scale: number },
): boolean {
  const t = now - p.bornAt;
  if (t >= p.lifeMs) return false;
  const k = t / p.lifeMs;
  out.x = p.x + p.vx * t;
  out.y = p.y + p.vy * t + 0.5 * p.g * t * t;
  out.alpha = 1 - k * k;
  out.scale = p.kind === 'ring' ? 0.4 + easeOut(k) * 1.6 : 1 - k * 0.5;
  return true;
}

/** Ripple progress 0..1, or -1 when finished. */
export function rippleProgress(r: Ripple, now: number): number {
  const p = (now - r.bornAt) / RIPPLE_MS;
  return p >= 1 ? -1 : p < 0 ? 0 : p;
}

/**
 * Fast mashing (≥ COMBO_INPUTS within COMBO_WINDOW_MS) triggers a celebration, at most once per
 * COMBO_COOLDOWN_MS (§3.7.3). A small ring of timestamps; no allocation after construction.
 */
export class ComboDetector {
  readonly #stamps = new Float64Array(COMBO_INPUTS);
  #head = 0;
  #filled = 0;
  #lastFireAt = -Infinity;

  /** Record one input at `now`. Returns true when this input fires a combo. */
  record(now: number): boolean {
    this.#stamps[this.#head] = now;
    this.#head = (this.#head + 1) % COMBO_INPUTS;
    if (this.#filled < COMBO_INPUTS) this.#filled++;
    if (this.#filled < COMBO_INPUTS) return false;
    const oldest = this.#stamps[this.#head] ?? now; // the slot about to be overwritten is the oldest
    if (now - oldest > COMBO_WINDOW_MS) return false;
    if (now - this.#lastFireAt < COMBO_COOLDOWN_MS) return false;
    this.#lastFireAt = now;
    this.#filled = 0; // a new combo needs a fresh run of inputs
    return true;
  }

  reset(): void {
    this.#filled = 0;
    this.#head = 0;
    this.#lastFireAt = -Infinity;
  }
}
