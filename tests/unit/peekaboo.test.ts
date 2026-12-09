import { describe, expect, it } from 'vitest';
import {
  COMBO_INPUTS,
  MAX_ENTITIES,
  PEEKABOO_COOLDOWN_MS,
  PEEKABOO_MS,
  PEEKABOO_SLIDE_MS,
} from '../../src/core/config';
import { Game } from '../../src/game/game';
import type { GameEvent } from '../../src/game/game-events';
import { PeekABoo } from '../../src/game/peekaboo';
import { IntentQueue } from '../../src/input/intent-queue';
import { standardTheme } from '../../src/themes/standard';

describe('PeekABoo (§3.7.3)', () => {
  it('starts on a combo', () => {
    const p = new PeekABoo(() => 0.5);
    expect(p.input(1000, true)).toBe(true);
    expect(p.active(1000)).toBe(true);
  });

  it('starts at random after 15–40 inputs (never before 15)', () => {
    const low = new PeekABoo(() => 0); // threshold 15
    let started = -1;
    for (let i = 1; i <= 60; i++)
      if (low.input(i * 100, false)) started = started < 0 ? i : started;
    expect(started).toBe(15);
    const high = new PeekABoo(() => 0.999); // threshold 40
    started = -1;
    for (let i = 1; i <= 60; i++)
      if (high.input(i * 100, false)) started = started < 0 ? i : started;
    expect(started).toBe(40);
  });

  it('at most once per cooldown, however much is mashed', () => {
    const p = new PeekABoo(() => 0);
    let starts = 0;
    for (let t = 0; t < PEEKABOO_COOLDOWN_MS - 1; t += 50) if (p.input(t, t % 200 === 0)) starts++;
    expect(starts).toBe(1);
    expect(p.input(PEEKABOO_COOLDOWN_MS, true)).toBe(true); // the cooldown is over
  });

  it('visibility slides in, holds, slides out, and is 0 outside the window', () => {
    const p = new PeekABoo(() => 0.5);
    p.input(0, true);
    expect(p.visibility(0)).toBe(0);
    expect(p.visibility(PEEKABOO_SLIDE_MS / 2)).toBeGreaterThan(0);
    expect(p.visibility(PEEKABOO_SLIDE_MS / 2)).toBeLessThan(1);
    expect(p.visibility(PEEKABOO_MS / 2)).toBe(1);
    expect(p.visibility(PEEKABOO_MS - PEEKABOO_SLIDE_MS / 2)).toBeLessThan(1);
    expect(p.visibility(PEEKABOO_MS)).toBe(0);
    expect(p.visibility(-5)).toBe(0);
    expect(p.active(PEEKABOO_MS)).toBe(false);
  });

  it('picks a valid edge and position along it', () => {
    for (const r of [0, 0.3, 0.6, 0.99, 0.9999]) {
      const p = new PeekABoo(() => r);
      p.input(0, true);
      expect([0, 1, 2, 3]).toContain(p.edge);
      expect(p.along).toBeGreaterThanOrEqual(0.2);
      expect(p.along).toBeLessThanOrEqual(0.8);
    }
  });
});

describe('Game + peek-a-boo', () => {
  function play(random = () => 0.5) {
    const intents = new IntentQueue();
    const events: string[] = [];
    const game = new Game({
      theme: standardTheme,
      intents,
      reducedMotion: () => false,
      random,
      onEvent: (e: Readonly<GameEvent>) => events.push(e.type),
    });
    game.setViewport(1280, 720);
    game.reset(0);
    return { game, intents, events };
  }

  it('a combo that starts him emits ONE `peekaboo` (not also `combo`), and the loop stays awake while he is in view', () => {
    const { game, intents, events } = play();
    for (let i = 0; i < COMBO_INPUTS; i++) intents.pushKey('Space', null, false);
    game.update(16, 16);
    expect(events.filter((e) => e === 'peekaboo')).toHaveLength(1);
    expect(events).not.toContain('combo');
    expect(game.peek.active(100)).toBe(true);
    expect(game.isIdle(9000)).toBe(false);
  });

  it('never adds an entity: the cap holds while he peeks', () => {
    const { game, intents } = play();
    for (let f = 0; f < 40; f++) {
      for (let i = 0; i < 8; i++) intents.pushKey('Space', null, false);
      game.update(f * 16, 16);
    }
    expect(game.liveEntities).toBeLessThanOrEqual(MAX_ENTITIES);
  });

  it('works under reduced motion (no combo there, so it comes from the random count)', () => {
    const intents = new IntentQueue();
    const events: string[] = [];
    const game = new Game({
      theme: standardTheme,
      intents,
      reducedMotion: () => true,
      random: () => 0,
      onEvent: (e) => events.push(e.type),
    });
    game.setViewport(800, 600);
    game.reset(0);
    for (let f = 0; f < 4; f++) {
      for (let i = 0; i < 6; i++) intents.pushKey('Space', null, false);
      game.update(f * 400, 16);
    }
    expect(events).not.toContain('combo');
    expect(events).toContain('peekaboo');
  });

  it('a combo during the cooldown is a plain `combo` again', () => {
    const { game, intents, events } = play();
    for (let i = 0; i < COMBO_INPUTS; i++) intents.pushKey('Space', null, false);
    game.update(16, 16);
    events.length = 0;
    for (let i = 0; i < COMBO_INPUTS; i++) intents.pushKey('Space', null, false);
    game.update(6000, 16); // past the combo cooldown (5 s), inside the peek-a-boo cooldown (20 s)
    expect(events).toContain('combo');
    expect(events).not.toContain('peekaboo');
  });

  it('reset() clears it', () => {
    const { game, intents } = play();
    for (let i = 0; i < COMBO_INPUTS; i++) intents.pushKey('Space', null, false);
    game.update(16, 16);
    game.reset(50);
    expect(game.peek.active(60)).toBe(false);
  });
});
