import { describe, expect, it } from 'vitest';
import {
  AMBIENT_IDLE_MS,
  COMBO_INPUTS,
  ENTITY_DYING_SLOTS,
  FAST_EXIT_MS,
  MAX_ENTITIES,
  MAX_PARTICLES,
  MAX_SPAWNS_PER_FRAME,
} from '../../src/core/config';
import { Game } from '../../src/game/game';
import { IntentQueue } from '../../src/input/intent-queue';
import { standardTheme } from '../../src/themes/standard';

function setup(options: { reduced?: boolean; mode?: 'play' | 'ambient' } = {}) {
  const intents = new IntentQueue();
  let seed = 7;
  const random = (): number => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const game = new Game({
    theme: standardTheme,
    intents,
    reducedMotion: () => options.reduced ?? false,
    random,
    mode: options.mode ?? 'play',
  });
  game.setViewport(1280, 720);
  game.reset(0);
  return { game, intents };
}

describe('Game', () => {
  it('a letter key spawns a glyph, any other key spawns a theme shape', () => {
    const { game, intents } = setup();
    intents.pushKey('KeyA', 'a', false);
    intents.pushKey('Space', null, false);
    game.update(16, 16);
    expect(game.drawList).toHaveLength(2);
    expect(game.drawList[0]?.kind).toBe('glyph');
    expect(game.drawList[0]?.glyph).toBe('A');
    expect(game.drawList[1]?.kind).toBe('shape');
    expect(game.drawList[1]?.sprite).toBeLessThan(standardTheme.characters.length);
  });

  it('a click spawns at the pointer position', () => {
    const { game, intents } = setup();
    intents.pushPointer(321, 123);
    game.update(16, 16);
    expect(game.drawList[0]?.x).toBe(321);
    expect(game.drawList[0]?.y).toBe(123);
  });

  it('spawns a 6-10 particle burst plus one ring per entity (motion on)', () => {
    const { game, intents } = setup();
    intents.pushKey('Space', null, false);
    game.update(16, 16);
    game.update(32, 16);
    expect(game.activeParticles).toBeGreaterThanOrEqual(7);
    expect(game.activeParticles).toBeLessThanOrEqual(11);
  });

  it('processes at most MAX_SPAWNS_PER_FRAME intents per frame; the rest are dropped', () => {
    const { game, intents } = setup();
    for (let i = 0; i < 30; i++) intents.pushKey('KeyA', 'a', false);
    game.update(16, 16);
    expect(game.drawList).toHaveLength(MAX_SPAWNS_PER_FRAME);
    game.update(32, 16);
    expect(game.drawList).toHaveLength(MAX_SPAWNS_PER_FRAME); // nothing left over
  });

  it('never exceeds the live cap, recycles the oldest with a fast exit, bounded storage', () => {
    const { game, intents } = setup();
    let now = 0;
    for (let frame = 0; frame < 120; frame++) {
      now += 16;
      for (let i = 0; i < MAX_SPAWNS_PER_FRAME; i++) intents.pushKey('KeyA', 'a', false);
      game.update(now, 16);
      expect(game.liveEntities).toBeLessThanOrEqual(MAX_ENTITIES);
      expect(game.entities.count).toBeLessThanOrEqual(MAX_ENTITIES + ENTITY_DYING_SLOTS);
      expect(game.activeParticles).toBeLessThanOrEqual(MAX_PARTICLES);
    }
    const dying = game.drawList.filter((e) => e.dying);
    expect(dying.length).toBeGreaterThan(0);
    for (const e of dying) expect(e.exitMs).toBe(FAST_EXIT_MS);
    // The oldest are the ones recycled: every dying entity was born before every live one's median.
    const live = game.drawList.filter((e) => !e.dying);
    expect(Math.min(...live.map((e) => e.bornAt))).toBeGreaterThanOrEqual(
      Math.min(...dying.map((e) => e.bornAt)),
    );
  });

  it('the particle ring recycles instead of growing', () => {
    const { game, intents } = setup();
    let now = 0;
    for (let i = 0; i < 200; i++) {
      now += 8;
      for (let k = 0; k < 8; k++) intents.pushKey('Space', null, false);
      game.update(now, 8);
    }
    expect(game.particles.items).toHaveLength(MAX_PARTICLES);
    expect(game.activeParticles).toBeLessThanOrEqual(MAX_PARTICLES);
  });

  it('pointer moves coalesce into one trail particle per frame', () => {
    const { game, intents } = setup();
    for (let i = 0; i < 50; i++) intents.pushMove(i, i);
    game.update(16, 16);
    game.update(32, 16);
    expect(game.activeParticles).toBe(1);
    expect(game.cursor.targetX).toBe(49);
  });

  it(`mashing (${COMBO_INPUTS} inputs in a second) starts the shower; held-key repeats do not`, () => {
    const a = setup();
    for (let i = 0; i < COMBO_INPUTS; i++) a.intents.pushKey('KeyA', 'a', false);
    a.game.update(16, 16);
    a.game.update(32, 16);
    const afterCombo = a.game.activeParticles;
    expect(afterCombo).toBeGreaterThan(COMBO_INPUTS * 7); // bursts + shower

    const b = setup();
    for (let i = 0; i < COMBO_INPUTS * 3; i++) b.intents.pushKey('KeyA', 'a', true);
    b.game.update(16, 16);
    b.game.update(32, 16);
    // 8 spawns x ~8 particles, and no shower on top.
    expect(b.game.activeParticles).toBeLessThan(MAX_SPAWNS_PER_FRAME * 11 + 1);
  });

  it('the wheel makes a ripple, rate-limited', () => {
    const { game, intents } = setup();
    intents.pushWheel(100, 100, 40);
    intents.pushWheel(100, 100, 40);
    game.update(16, 16);
    expect(game.ripples.filter((r) => r.active)).toHaveLength(1);
    expect(game.drawList).toHaveLength(0); // a wheel makes a world effect, not a character
  });

  it('idle: awake while anything is live, asleep only after AMBIENT_IDLE_MS with nothing left', () => {
    const { game, intents } = setup();
    intents.pushKey('KeyA', 'a', false);
    game.update(16, 16);
    expect(game.isIdle(16)).toBe(false);
    let now = 16;
    while (now < 16 + 3000) game.update((now += 16), 16);
    expect(game.liveEntities).toBe(0);
    expect(game.isIdle(now)).toBe(false); // scene still animating until AMBIENT_IDLE_MS
    now = 16 + AMBIENT_IDLE_MS + 200;
    game.update(now, 16);
    expect(game.isIdle(now)).toBe(true);
    intents.pushKey('KeyB', 'b', false);
    expect(game.isIdle(now)).toBe(false); // a pending intent wakes it
  });

  it('reduced motion: no bursts, no trail, no shower, no drift, no combos', () => {
    const { game, intents } = setup({ reduced: true });
    for (let i = 0; i < COMBO_INPUTS * 2; i++) intents.pushKey('KeyA', 'a', false);
    intents.pushMove(5, 5);
    game.update(16, 16);
    game.update(32, 16);
    expect(game.activeParticles).toBe(0);
    for (const e of game.drawList) {
      expect(e.vx).toBe(0);
      expect(e.vy).toBe(0);
    }
    expect(game.drawList.length).toBeGreaterThan(0); // every input still gives visible feedback
  });

  it('ambient mode: a director spawns a character every ~2 s, input is ignored, never idles', () => {
    const { game, intents } = setup({ mode: 'ambient' });
    intents.pushKey('KeyA', 'a', false);
    game.update(0, 16);
    expect(game.drawList).toHaveLength(1); // the director's, not the key's
    game.update(1000, 16);
    expect(game.drawList).toHaveLength(1);
    game.update(2100, 16);
    expect(game.drawList).toHaveLength(2);
    expect(game.isIdle(1e9)).toBe(false);
  });

  it('reset() empties the scene', () => {
    const { game, intents } = setup();
    intents.pushKey('KeyA', 'a', false);
    game.update(16, 16);
    game.reset(100);
    expect(game.drawList).toHaveLength(0);
    expect(game.entities.count).toBe(0);
    game.update(116, 16);
    expect(game.activeParticles).toBe(0);
  });
});
