import { describe, expect, it, vi } from 'vitest';
import { createGameAudio } from '../../src/audio/game-audio';
import type { AudioEngine } from '../../src/audio/audio-engine';
import type { Speech } from '../../src/audio/speech';
import { COMBO_INPUTS } from '../../src/core/config';
import { Game } from '../../src/game/game';
import type { GameEvent } from '../../src/game/game-events';
import { IntentQueue } from '../../src/input/intent-queue';
import { standardTheme } from '../../src/themes/standard';

function game(mode: 'play' | 'ambient' = 'play', reduced = false) {
  const intents = new IntentQueue();
  const events: GameEvent[] = [];
  const g = new Game({
    theme: standardTheme,
    intents,
    reducedMotion: () => reduced,
    mode,
    onEvent: (e) => events.push({ ...e }), // copy: the event object is reused
  });
  g.setViewport(1280, 720);
  g.reset(0);
  return { g, intents, events };
}

describe('Game events', () => {
  it('a letter key emits `letter` with the upper-case glyph; another key emits `shape` with a valid sprite', () => {
    const { g, intents, events } = game();
    intents.pushKey('KeyA', 'a', false);
    intents.pushKey('Space', null, false);
    g.update(16, 16);
    expect(events[0]).toEqual({ type: 'letter', glyph: 'A', sprite: -1 });
    expect(events[1]?.type).toBe('shape');
    expect(events[1]?.sprite).toBeGreaterThanOrEqual(0);
    expect(events[1]?.sprite).toBeLessThan(standardTheme.characters.length);
  });

  it('a click emits `shape`; a wheel flick emits one `wheel` (rate-limited with the ripple)', () => {
    const { g, intents, events } = game();
    intents.pushPointer(100, 100);
    intents.pushWheel(100, 100, 120);
    intents.pushWheel(100, 100, 120);
    g.update(16, 16);
    expect(events.map((e) => e.type)).toEqual(['shape', 'wheel']);
  });

  it('mashing past the threshold celebrates (`combo`, or the `peekaboo` that replaces it), but not under reduced motion', () => {
    for (const reduced of [false, true]) {
      const { g, intents, events } = game('play', reduced);
      for (let i = 0; i < COMBO_INPUTS; i++) intents.pushKey('KeyA', 'a', false);
      g.update(16, 16);
      expect(events.some((e) => e.type === 'combo' || e.type === 'peekaboo')).toBe(!reduced);
      expect(
        events.filter((e) => e.type === 'combo' || e.type === 'peekaboo').length,
      ).toBeLessThanOrEqual(1);
    }
  });

  it('ambient mode is silent', () => {
    const { g, events } = game('ambient');
    for (let t = 0; t < 10_000; t += 16) g.update(t, 16);
    expect(g.drawList.length).toBeGreaterThan(0);
    expect(events).toHaveLength(0);
  });

  it('reuses one event object (no allocation per spawn)', () => {
    const intents = new IntentQueue();
    const seen = new Set<object>();
    const g = new Game({
      theme: standardTheme,
      intents,
      reducedMotion: () => false,
      onEvent: (e) => seen.add(e),
    });
    g.setViewport(800, 600);
    g.reset(0);
    for (let i = 0; i < 5; i++) intents.pushKey('Space', null, false);
    g.update(16, 16);
    expect(seen.size).toBe(1);
  });

  it('runs without a listener', () => {
    const intents = new IntentQueue();
    const g = new Game({ theme: standardTheme, intents, reducedMotion: () => false });
    g.setViewport(800, 600);
    g.reset(0);
    intents.pushKey('KeyA', 'a', false);
    expect(() => g.update(16, 16)).not.toThrow();
  });
});

describe('createGameAudio', () => {
  const mk = (prefs = { soundOn: true, sayLetters: true }) => {
    const engine = {
      playLetter: vi.fn(),
      playCharacter: vi.fn(),
      playCombo: vi.fn(),
      playWheel: vi.fn(),
      playTada: vi.fn(),
    };
    const speech = { speakLetter: vi.fn(), speakCheer: vi.fn() };
    const handler = createGameAudio(
      engine as unknown as AudioEngine,
      speech as unknown as Speech,
      () => prefs,
    );
    return { engine, speech, handler };
  };

  it('routes each event to the right sound; letters also speak', () => {
    const { engine, speech, handler } = mk();
    handler({ type: 'letter', glyph: 'Q', sprite: -1 });
    handler({ type: 'shape', glyph: '', sprite: 3 });
    handler({ type: 'combo', glyph: '', sprite: -1 });
    handler({ type: 'wheel', glyph: '', sprite: -1 });
    handler({ type: 'peekaboo', glyph: '', sprite: -1 });
    expect(engine.playLetter).toHaveBeenCalledWith('Q');
    expect(engine.playTada).toHaveBeenCalledTimes(1);
    expect(speech.speakCheer).toHaveBeenCalledWith('combo');
    expect(speech.speakCheer).toHaveBeenCalledWith('peekaboo');
    expect(speech.speakLetter).toHaveBeenCalledWith('Q');
    expect(engine.playCharacter).toHaveBeenCalledWith(3);
    expect(engine.playCombo).toHaveBeenCalledTimes(1);
    expect(engine.playWheel).toHaveBeenCalledTimes(1);
  });

  it('sound off → nothing; sayLetters off → tone but no speech', () => {
    const off = mk({ soundOn: false, sayLetters: true });
    off.handler({ type: 'letter', glyph: 'Q', sprite: -1 });
    expect(off.engine.playLetter).not.toHaveBeenCalled();
    expect(off.speech.speakLetter).not.toHaveBeenCalled();
    const quiet = mk({ soundOn: true, sayLetters: false });
    quiet.handler({ type: 'letter', glyph: 'Q', sprite: -1 });
    expect(quiet.engine.playLetter).toHaveBeenCalled();
    expect(quiet.speech.speakLetter).not.toHaveBeenCalled();
  });
});

describe('the human voice and the sound effects are separate switches', () => {
  it('with "say letter names" off every effect still plays', () => {
    const engine = {
      playLetter: vi.fn(),
      playCharacter: vi.fn(),
      playCombo: vi.fn(),
      playWheel: vi.fn(),
    };
    const speech = { speakLetter: vi.fn(), speakCheer: vi.fn() };
    const handler = createGameAudio(
      engine as unknown as AudioEngine,
      speech as unknown as Speech,
      () => ({ soundOn: true, sayLetters: false }),
    );
    handler({ type: 'letter', glyph: 'A', sprite: -1 });
    handler({ type: 'shape', glyph: '', sprite: 0 });
    handler({ type: 'combo', glyph: '', sprite: -1 });
    handler({ type: 'wheel', glyph: '', sprite: -1 });
    expect(engine.playLetter).toHaveBeenCalledOnce();
    expect(engine.playCharacter).toHaveBeenCalledOnce();
    expect(engine.playCombo).toHaveBeenCalledOnce();
    expect(engine.playWheel).toHaveBeenCalledOnce();
    expect(speech.speakLetter).not.toHaveBeenCalled();
  });
});

describe('Standard theme sound data', () => {
  it('has one synthesized recipe per character, so no character is silent without files', () => {
    expect(standardTheme.sound.characters).toHaveLength(standardTheme.characters.length);
    expect(standardTheme.sounds).toEqual({ perCharacter: [], ambient: null, tada: null });
  });
});
