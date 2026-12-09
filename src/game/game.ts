import {
  AMBIENT_IDLE_MS,
  AMBIENT_SPAWN_MS,
  BURST_PARTICLES,
  CELEBRATION_MS,
  CELEBRATION_PARTICLES_PER_FRAME,
  CURSOR_SMOOTHING_PER_MS,
  ENTER_MS,
  ENTITY_DYING_SLOTS,
  EXIT_MS,
  FAST_EXIT_MS,
  IDLE_PHASE_MS,
  LETTER_IDLE_MS,
  LETTER_SCALE,
  MAX_ENTITIES,
  MAX_PARTICLES,
  MAX_RIPPLES,
  MAX_SPAWNS_PER_FRAME,
  PARTICLE_LIFE_MS,
  RIPPLE_MS,
  TRAIL_PARTICLE_LIFE_MS,
} from '../core/config';
import type { Intent, IntentQueue } from '../input/intent-queue';
import type { ThemePack } from '../themes/theme';
import type { GameEvent, GameEventListener } from './game-events';
import { createEntity, createParticle, type Entity, type Particle, type Ripple } from './entity';
import { ComboDetector } from './motion';
import { PeekABoo } from './peekaboo';
import { Pool, RingPool } from './pool';

export type GameMode = 'play' | 'ambient' | 'thumbnail';

export interface GameOptions {
  theme: ThemePack;
  intents: IntentQueue;
  reducedMotion: () => boolean;
  /** Injected for deterministic tests. */
  random?: () => number;
  mode?: GameMode;
  /** Optional sink for sound etc. Never called in ambient mode. */
  onEvent?: GameEventListener;
}

export interface Cursor {
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  visible: boolean;
  /** Frame time of the last press, for the squish. */
  pressedAt: number;
}

const COLORS = 5;
/** Gravity (px/ms²) by particle style: bubbles rise, petals and stardust float, confetti falls. */
const GRAVITY = {
  confetti: { burst: 0.0004, trail: 0.00005, shower: 0.0002 },
  stardust: { burst: 0.00012, trail: 0.00002, shower: 0.0001 },
  bubble: { burst: -0.0003, trail: -0.00012, shower: -0.0001 },
  petal: { burst: 0.00015, trail: 0.00003, shower: 0.00008 },
} as const;
const CURSOR_SQUISH_MS = 160;
const RIPPLE_MIN_GAP_MS = 120;

/**
 * Play state and rules (§6.6): consumes intents, spawns entities and particles from preallocated
 * pools, and answers "may the loop sleep?". It never draws and never touches the DOM or timers;
 * everything is a function of the frame clock `now`.
 * Modes: `play` (input-driven) and `ambient` (menu background: a director spawns a slow
 * character every AMBIENT_SPAWN_MS, input is ignored, the loop never sleeps).
 */
export class Game {
  readonly entities = new Pool<Entity>(MAX_ENTITIES + ENTITY_DYING_SLOTS, createEntity);
  readonly particles = new RingPool<Particle>(MAX_PARTICLES, createParticle);
  readonly ripples: Ripple[] = Array.from({ length: MAX_RIPPLES }, () => ({
    active: false,
    x: 0,
    y: 0,
    bornAt: 0,
    colorIdx: 0,
  }));
  /** Entities in spawn order = draw order (sorted at insertion, never per frame). */
  readonly drawList: Entity[] = [];
  readonly cursor: Cursor = { x: 0, y: 0, targetX: 0, targetY: 0, visible: false, pressedAt: -1e9 };
  width = 1280;
  height = 720;
  mode: GameMode;

  #theme: ThemePack;
  readonly #intents: IntentQueue;
  readonly #reduced: () => boolean;
  readonly #random: () => number;
  readonly #onEvent: GameEventListener | null;
  readonly #event: GameEvent = { type: 'shape', glyph: '', sprite: -1 };
  readonly #combo = new ComboDetector();
  readonly peek: PeekABoo;
  readonly #move = { x: 0, y: 0 };
  #live = 0; // entities that count toward the cap (not dying)
  #activeParticles = 0;
  #rippleNext = 0;
  #lastRippleAt = -1e9;
  #lastInputAt = 0;
  #showerUntil = 0;
  #nextAmbientAt = 0;

  constructor(options: GameOptions) {
    this.#theme = options.theme;
    this.#intents = options.intents;
    this.#reduced = options.reducedMotion;
    this.#random = options.random ?? Math.random;
    this.mode = options.mode ?? 'play';
    this.#onEvent = options.onEvent ?? null;
    this.peek = new PeekABoo(this.#random);
  }

  get theme(): ThemePack {
    return this.#theme;
  }

  /** Another theme became active: its characters differ, so the caller also resets the game. */
  setTheme(theme: ThemePack): void {
    this.#theme = theme;
  }

  get liveEntities(): number {
    return this.#live;
  }

  get activeParticles(): number {
    return this.#activeParticles;
  }

  setViewport(w: number, h: number): void {
    this.width = w;
    this.height = h;
  }

  /** Fresh start (entering play): nothing on screen, the idle clock begins now. */
  reset(now: number): void {
    for (const e of this.entities.items) this.entities.release(e);
    this.drawList.length = 0;
    for (const p of this.particles.items) p.active = false;
    for (const r of this.ripples) r.active = false;
    this.#intents.clear();
    this.#combo.reset();
    this.peek.reset();
    this.#live = 0;
    this.#activeParticles = 0;
    this.#showerUntil = 0;
    this.#lastInputAt = now;
    this.#nextAmbientAt = now;
    this.cursor.visible = false;
  }

  /** One frame of game logic at frame time `now` (ms), `dt` already clamped. */
  update(now: number, dt: number): void {
    this.#expire(now);
    if (this.mode === 'thumbnail') return; // one still frame, populated by `populateThumbnail`
    if (this.mode === 'ambient') {
      this.#intents.clear();
      this.#direct(now);
    } else {
      this.#consumeIntents(now);
      this.#updateCursor(now, dt);
      if (now < this.#showerUntil) this.#shower(now);
    }
  }

  /** May the loop stop scheduling frames? (§3.7.4: nothing live, nothing pending, idle long enough.) */
  isIdle(now: number): boolean {
    if (this.mode === 'ambient') return false;
    if (this.mode === 'thumbnail') return true;
    return (
      this.#live === 0 &&
      this.entities.count === 0 &&
      this.#activeParticles === 0 &&
      !this.#ripplesActive(now) &&
      !this.#intents.pending &&
      !this.#cursorBusy(now) &&
      !this.peek.active(now) &&
      now >= this.#showerUntil &&
      now - this.#lastInputAt >= AMBIENT_IDLE_MS
    );
  }

  // ---- internals -------------------------------------------------------------------------

  #expire(now: number): void {
    let live = 0;
    const list = this.drawList;
    let w = 0;
    for (const e of list) {
      if (now >= e.exitAt + e.exitMs) {
        this.entities.release(e);
        continue;
      }
      if (!e.dying) live++;
      list[w++] = e;
    }
    list.length = w;
    this.#live = live;

    let active = 0;
    for (const p of this.particles.items) {
      if (!p.active) continue;
      if (now - p.bornAt >= p.lifeMs) p.active = false;
      else active++;
    }
    this.#activeParticles = active;
    for (const r of this.ripples) if (r.active && now - r.bornAt >= RIPPLE_MS) r.active = false;
  }

  #consumeIntents(now: number): void {
    const total = this.#intents.drain(MAX_SPAWNS_PER_FRAME, (i) => {
      this.#handle(i, now);
    });
    if (total > 0) this.#lastInputAt = now;
    if (this.#intents.takeMove(this.#move)) {
      this.#lastInputAt = now;
      this.#pointerMoved(this.#move.x, this.#move.y);
      this.#trail(this.#move.x, this.#move.y, now);
    }
  }

  #handle(i: Intent, now: number): void {
    switch (i.type) {
      case 'key': {
        if (i.char !== null) this.#spawnEntity('glyph', i.char.toUpperCase(), -1, -1, -1, now);
        else this.#spawnEntity('shape', '', -1, -1, -1, now);
        if (!i.repeat) this.#countInput(now); // holding a key must not look like mashing
        break;
      }
      case 'pointer':
        this.#pointerMoved(i.x, i.y);
        this.cursor.pressedAt = now;
        this.#spawnEntity('shape', '', -1, i.x, i.y, now);
        this.#countInput(now);
        break;
      case 'wheel':
        this.#pointerMoved(i.x, i.y);
        this.#ripple(i.x, i.y, now);
        break;
      case 'move':
        break; // moves travel through the coalesced path, not the ring
    }
  }

  /**
   * One key / click: feeds the combo detector and Ragnar's peek-a-boo counter. If this input both
   * completes a combo and starts a peek-a-boo, the peek-a-boo is what you hear ("ta-da", "Peek-a-boo!"):
   * the shower still falls, but the arpeggio and the "Wow!" would only talk over it.
   */
  #countInput(now: number): void {
    const combo = this.#combo.record(now) && !this.#reduced();
    if (combo) this.#showerUntil = now + CELEBRATION_MS;
    if (this.peek.input(now, combo)) this.#emit('peekaboo', '', -1);
    else if (combo) this.#emit('combo', '', -1);
  }

  #emit(type: GameEvent['type'], glyph: string, sprite: number): void {
    const listener = this.#onEvent;
    if (listener === null || this.mode === 'ambient') return;
    const ev = this.#event;
    ev.type = type;
    ev.glyph = glyph;
    ev.sprite = sprite;
    listener(ev);
  }

  #spawnEntity(
    kind: Entity['kind'],
    glyph: string,
    sprite: number,
    x: number,
    y: number,
    now: number,
  ): void {
    const reduced = this.#reduced();
    const rnd = this.#random;
    const entities = this.entities;

    // Hard cap: the oldest live entity plays a fast exit instead of vanishing (§3.1).
    if (this.#live >= MAX_ENTITIES) {
      const victim = entities.oldest((e) => !e.dying);
      if (victim !== null) {
        victim.dying = true;
        victim.exitAt = now;
        victim.exitMs = FAST_EXIT_MS;
        this.#live--;
      }
    }
    let e = entities.acquire();
    if (e === null) {
      // Storage is full of fast exits already: drop the oldest one outright.
      const drop = entities.oldest(() => true);
      if (drop === null) return;
      this.#removeFromDrawList(drop);
      entities.release(drop);
      e = entities.acquire();
      if (e === null) return;
    }

    const base = Math.min(this.width, this.height);
    const size = Math.max(90, Math.min(240, base * 0.17)) * (0.8 + rnd() * 0.45);
    const letter = kind === 'glyph';
    e.kind = kind;
    e.glyph = glyph;
    e.sprite = sprite >= 0 ? sprite : Math.floor(rnd() * this.#theme.characters.length);
    e.colorIdx = Math.floor(rnd() * COLORS);
    e.size = letter ? size * LETTER_SCALE : size;
    e.behavior = letter ? 'hold' : (this.#theme.characters[e.sprite]?.behavior ?? 'spin-breathe');
    const margin = e.size * 0.6;
    e.x = x >= 0 ? x : margin + rnd() * Math.max(1, this.width - 2 * margin);
    e.y = y >= 0 ? y : margin + rnd() * Math.max(1, this.height - 2 * margin);
    if (reduced) {
      e.vx = 0;
      e.vy = 0;
    } else {
      const a = rnd() * Math.PI * 2;
      const speed = 0.02 + rnd() * 0.03; // px/ms of "drift time" (see motion.pose)
      e.vx = Math.cos(a) * speed;
      e.vy = Math.sin(a) * speed;
    }
    e.seed = rnd();
    e.bornAt = now;
    e.exitAt = now + ENTER_MS + (letter ? LETTER_IDLE_MS : IDLE_PHASE_MS);
    e.exitMs = EXIT_MS;
    e.dying = false;
    this.drawList.push(e);
    this.#live++;
    if (letter) this.#emit('letter', glyph, -1);
    else this.#emit('shape', '', e.sprite);
    if (!reduced) this.#burst(e.x, e.y, now);
  }

  #removeFromDrawList(e: Entity): void {
    const list = this.drawList;
    const at = list.indexOf(e);
    if (at < 0) return;
    for (let i = at; i < list.length - 1; i++) list[i] = list[i + 1]!;
    list.length -= 1;
  }

  /** 6–10 confetti dots plus a soft ring at the spawn point (§3.7.3). */
  #burst(x: number, y: number, now: number): void {
    const rnd = this.#random;
    const n =
      BURST_PARTICLES[0] + Math.floor(rnd() * (BURST_PARTICLES[1] - BURST_PARTICLES[0] + 1));
    for (let i = 0; i < n; i++) {
      const p = this.particles.acquire();
      const a = rnd() * Math.PI * 2;
      const speed = 0.1 + rnd() * 0.25;
      p.kind = 'dot';
      p.x = x;
      p.y = y;
      p.vx = Math.cos(a) * speed;
      p.vy = Math.sin(a) * speed;
      p.g = GRAVITY[this.#theme.particles].burst;
      p.bornAt = now;
      p.lifeMs = PARTICLE_LIFE_MS * (0.7 + rnd() * 0.6);
      p.size = 6 + rnd() * 8;
      p.colorIdx = Math.floor(rnd() * COLORS);
    }
    const ring = this.particles.acquire();
    ring.kind = 'ring';
    ring.x = x;
    ring.y = y;
    ring.vx = 0;
    ring.vy = 0;
    ring.g = 0;
    ring.bornAt = now;
    ring.lifeMs = 450;
    ring.size = 60;
    ring.colorIdx = Math.floor(rnd() * COLORS);
  }

  /** Mouse trail: one sparkle per frame (the coalesced move), never under reduced motion. */
  #trail(x: number, y: number, now: number): void {
    if (this.#reduced()) return;
    const rnd = this.#random;
    const p = this.particles.acquire();
    p.kind = 'dot';
    p.x = x;
    p.y = y;
    p.vx = (rnd() - 0.5) * 0.06;
    p.vy = (rnd() - 0.5) * 0.06;
    p.g = GRAVITY[this.#theme.particles].trail;
    p.bornAt = now;
    p.lifeMs = TRAIL_PARTICLE_LIFE_MS;
    p.size = 5 + rnd() * 6;
    p.colorIdx = Math.floor(rnd() * COLORS);
  }

  #shower(now: number): void {
    const rnd = this.#random;
    for (let i = 0; i < CELEBRATION_PARTICLES_PER_FRAME; i++) {
      const p = this.particles.acquire();
      p.kind = 'dot';
      p.x = rnd() * this.width;
      p.y = -10;
      p.vx = (rnd() - 0.5) * 0.08;
      p.vy = 0.12 + rnd() * 0.18;
      p.g = GRAVITY[this.#theme.particles].shower;
      p.bornAt = now;
      p.lifeMs = 1600;
      p.size = 8 + rnd() * 8;
      p.colorIdx = Math.floor(rnd() * COLORS);
    }
  }

  /** Wheel effect: a colour ripple. Rate-limited so a trackpad flick is one ripple, not thirty. */
  #ripple(x: number, y: number, now: number): void {
    if (now - this.#lastRippleAt < RIPPLE_MIN_GAP_MS) return;
    this.#lastRippleAt = now;
    const r = this.ripples[this.#rippleNext];
    this.#rippleNext = (this.#rippleNext + 1) % this.ripples.length;
    if (r === undefined) return;
    r.active = true;
    r.x = x;
    r.y = y;
    r.bornAt = now;
    r.colorIdx = Math.floor(this.#random() * COLORS);
    this.#emit('wheel', '', -1);
  }

  #ripplesActive(now: number): boolean {
    for (const r of this.ripples) if (r.active && now - r.bornAt < RIPPLE_MS) return true;
    return false;
  }

  #pointerMoved(x: number, y: number): void {
    const c = this.cursor;
    c.targetX = x;
    c.targetY = y;
    if (!c.visible) {
      c.visible = true;
      c.x = x;
      c.y = y;
    }
  }

  /** Light smoothing, frame-rate independent; snaps under reduced motion. */
  #updateCursor(_now: number, dt: number): void {
    const c = this.cursor;
    if (!c.visible) return;
    if (this.#reduced()) {
      c.x = c.targetX;
      c.y = c.targetY;
      return;
    }
    const k = 1 - Math.exp(-CURSOR_SMOOTHING_PER_MS * dt);
    c.x += (c.targetX - c.x) * k;
    c.y += (c.targetY - c.y) * k;
    if (Math.abs(c.targetX - c.x) < 0.5 && Math.abs(c.targetY - c.y) < 0.5) {
      c.x = c.targetX;
      c.y = c.targetY;
    }
  }

  #cursorBusy(now: number): boolean {
    const c = this.cursor;
    if (!c.visible) return false;
    return c.x !== c.targetX || c.y !== c.targetY || now - c.pressedAt < CURSOR_SQUISH_MS;
  }

  /**
   * `thumbnail` mode (Settings cards): three characters of the theme, fully entered and still,
   * so one `draw()` gives a picture of the scene and its cast. Deterministic, no randomness.
   */
  populateThumbnail(now: number): void {
    this.reset(now);
    const picks = [0, 2, 4].map((i) => i % Math.max(1, this.#theme.characters.length));
    const spots = [
      [0.22, 0.66],
      [0.5, 0.44],
      [0.78, 0.66],
    ] as const;
    const colors = [0, 2, 3];
    picks.forEach((sprite, i) => {
      const e = this.entities.acquire();
      const spot = spots[i];
      if (e === null || spot === undefined) return;
      e.kind = 'shape';
      e.glyph = '';
      e.sprite = sprite;
      e.colorIdx = colors[i] ?? 0;
      e.size = this.height * 0.5;
      e.behavior = this.#theme.characters[sprite]?.behavior ?? 'spin-breathe';
      e.x = spot[0] * this.width;
      e.y = spot[1] * this.height;
      e.vx = 0;
      e.vy = 0;
      e.seed = 0.25 + i * 0.2;
      e.bornAt = now - ENTER_MS;
      e.exitAt = now + 1e9;
      e.exitMs = EXIT_MS;
      e.dying = false;
      this.drawList.push(e);
      this.#live++;
    });
  }

  /** Ambient director: one slow character every AMBIENT_SPAWN_MS from the frame clock, no timers. */
  #direct(now: number): void {
    if (now < this.#nextAmbientAt) return;
    this.#nextAmbientAt = now + AMBIENT_SPAWN_MS;
    this.#spawnEntity('shape', '', -1, -1, -1, now);
    this.#lastInputAt = now;
  }
}

/** Squish factor 1 → 0.75 → 1 right after a press, for the cursor (renderer). */
export function cursorSquish(c: Cursor, now: number, reduced: boolean): number {
  if (reduced) return 1;
  const t = (now - c.pressedAt) / CURSOR_SQUISH_MS;
  if (t < 0 || t >= 1) return 1;
  return 1 - 0.25 * Math.sin(t * Math.PI);
}
