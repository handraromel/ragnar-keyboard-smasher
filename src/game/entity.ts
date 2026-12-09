import type { Poolable } from './pool';

// Particles live in a RingPool, which only needs `active`; they keep the same shape as Poolable
// so either pool can hold them.

export type EntityKind = 'shape' | 'glyph';

/** A character on screen. Plain preallocated object; the pose is a pure function of time (§3.7.1). */
export interface Entity extends Poolable {
  kind: EntityKind;
  /** Index into the theme's characters (kind 'shape'). */
  sprite: number;
  /** The character to draw (kind 'glyph'). */
  glyph: string;
  colorIdx: number;
  x: number;
  y: number;
  /** Drift velocity in px/ms (zero under reduced motion). */
  vx: number;
  vy: number;
  bornAt: number;
  /** When the exit phase starts; `Infinity`-free: computed at spawn, moved earlier on recycle. */
  exitAt: number;
  exitMs: number;
  seed: number;
  /** Visual size in CSS px (diameter). */
  size: number;
  behavior: Behavior;
  /** True after a recycle: it is playing the fast exit and no longer counts toward the cap. */
  dying: boolean;
}

/**
 * Idle behaviours (§3.5). `spin-breathe` is Standard's; `hold` is for letters. The rest are the
 * themed ones: planets `orbit`, rockets `rise`, comets `dash`, fish `swim`, crabs `scuttle`,
 * jellyfish `pulse`, animals `hop`, flowers `sway`, the tractor `roll`.
 */
export type Behavior =
  | 'spin-breathe'
  | 'hold'
  | 'orbit'
  | 'rise'
  | 'dash'
  | 'swim'
  | 'scuttle'
  | 'pulse'
  | 'hop'
  | 'sway'
  | 'roll';

export function createEntity(): Entity {
  return {
    active: false,
    seq: 0,
    index: 0,
    kind: 'shape',
    sprite: 0,
    glyph: '',
    colorIdx: 0,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    bornAt: 0,
    exitAt: 0,
    exitMs: 0,
    seed: 0,
    size: 0,
    behavior: 'spin-breathe',
    dying: false,
  };
}

export type ParticleKind = 'dot' | 'ring';

/** A burst / trail / shower particle. Position is analytic in time, so nothing integrates per frame. */
export interface Particle {
  active: boolean;
  kind: ParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Gravity in px/ms². */
  g: number;
  bornAt: number;
  lifeMs: number;
  size: number;
  colorIdx: number;
}

export function createParticle(): Particle {
  return {
    active: false,
    kind: 'dot',
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    g: 0,
    bornAt: 0,
    lifeMs: 0,
    size: 0,
    colorIdx: 0,
  };
}

/** A wheel "world" effect (Standard: colour ripple). A tiny fixed list, not a pool. */
export interface Ripple {
  active: boolean;
  x: number;
  y: number;
  bornAt: number;
  colorIdx: number;
}
