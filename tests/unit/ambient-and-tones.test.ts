import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderAmbient } from '../../src/audio/ambient';
import { AudioEngine } from '../../src/audio/audio-engine';
import type { AmbientRecipe } from '../../src/audio/sound-profile';
import { resetErrorState, setErrorSink } from '../../src/core/errors';
import { standardSound } from '../../src/themes/standard/sounds';
import { farmTheme } from '../../src/themes/farm';
import { galaxyTheme } from '../../src/themes/galaxy';
import { oceanTheme } from '../../src/themes/ocean';
import { FakeContext, fakeFetch } from './fake-audio';

const SR = 22_050;
const RECIPES: readonly AmbientRecipe[] = [
  { kind: 'hum', baseHz: 55, seconds: 8 },
  { kind: 'waves', seconds: 10 },
  { kind: 'birds', seconds: 12 },
  { kind: 'crickets', seconds: 8 },
];

describe('synthesized ambient beds (docs/assets.md)', () => {
  it.each(RECIPES)('$kind: right length, finite, quiet, not silent', (recipe) => {
    const buf = renderAmbient(recipe, SR);
    expect(buf).toHaveLength(Math.round(recipe.seconds * SR));
    let peak = 0;
    let energy = 0;
    for (const x of buf) {
      expect(Number.isFinite(x)).toBe(true);
      peak = Math.max(peak, Math.abs(x));
      energy += x * x;
    }
    expect(peak).toBeGreaterThan(0.02); // audible
    expect(peak).toBeLessThanOrEqual(0.5); // quiet (the engine adds ×0.25 on top)
    expect(energy / buf.length).toBeGreaterThan(1e-5);
  });

  it.each(RECIPES)('$kind: deterministic (same samples every time)', (recipe) => {
    const a = renderAmbient(recipe, SR);
    const b = renderAmbient(recipe, SR);
    expect(a.every((x, i) => x === b[i])).toBe(true);
  });

  it.each(RECIPES)(
    '$kind: loops without a click (the seam is as smooth as the signal)',
    (recipe) => {
      const buf = renderAmbient(recipe, SR);
      const jump = Math.abs((buf[0] ?? 0) - (buf.at(-1) ?? 0));
      // The largest step between neighbours anywhere inside the loop.
      let maxStep = 0;
      for (let i = 1; i < buf.length; i++)
        maxStep = Math.max(maxStep, Math.abs((buf[i] ?? 0) - (buf[i - 1] ?? 0)));
      expect(jump).toBeLessThanOrEqual(maxStep * 1.05 + 1e-4);
    },
  );
});

let ctx: FakeContext;
const make = (): AudioEngine =>
  new AudioEngine({ createContext: () => ctx, fetchBytes: fakeFetch, random: () => 0.5 });

beforeEach(() => {
  ctx = new FakeContext();
  ctx.state = 'running';
  resetErrorState();
  setErrorSink({ toast: vi.fn() });
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

const NO_FILES = { perCharacter: [], tada: null };

describe('AudioEngine: ambient recipes and richer tones', () => {
  it('turns an ambient recipe into one buffer (no fetch, no file) and loops it while wanted', async () => {
    const e = make();
    await e.loadTheme(
      { ...NO_FILES, ambient: { kind: 'hum', baseHz: 55, seconds: 2 } },
      standardSound,
    );
    expect(ctx.createdBuffers).toHaveLength(1);
    expect(ctx.createdBuffers[0]?.sampleRate).toBe(SR);
    expect(ctx.decoded).toHaveLength(0);
    expect(e.bufferCount).toBe(1);
    e.setAmbient(true);
    expect(ctx.bufferSources.at(-1)?.loop).toBe(true);
    e.setAmbient(false);
    expect(ctx.bufferSources.at(-1)?.stopped).not.toBeNull();
  });

  it('a theme switch swaps the ambient bed and drops the old buffer', async () => {
    const e = make();
    e.setAmbient(true);
    await e.loadTheme({ ...NO_FILES, ambient: { kind: 'waves', seconds: 2 } }, standardSound);
    const first = ctx.bufferSources.at(-1);
    await e.loadTheme({ ...NO_FILES, ambient: { kind: 'crickets', seconds: 2 } }, standardSound);
    expect(first?.stopped).not.toBeNull();
    expect(ctx.bufferSources.at(-1)).not.toBe(first);
    expect(e.bufferCount).toBe(1);
  });

  it('a low-pass recipe routes the oscillator through a biquad filter', async () => {
    const e = make();
    const cow = farmTheme.sound.characters[0]!;
    await e.loadTheme(NO_FILES_WITH_AMBIENT_NULL, farmTheme.sound);
    e.playCharacter(0);
    expect(ctx.filters).toHaveLength(1);
    expect(ctx.filters[0]?.type).toBe('lowpass');
    expect(ctx.filters[0]?.frequency.value).toBe(cow.lowpassHz);
  });

  it('vibrato adds an LFO oscillator that is stopped with the tone', async () => {
    const e = make();
    await e.loadTheme(NO_FILES_WITH_AMBIENT_NULL, farmTheme.sound);
    e.playCharacter(0); // the cow: vibrato
    expect(ctx.oscs).toHaveLength(2); // voice + LFO
    expect(ctx.oscs[1]?.stopped).not.toBeNull();
  });

  it('repeat plays the tone several times, each one pitchStep higher, on the audio clock', async () => {
    const e = make();
    await e.loadTheme(NO_FILES_WITH_AMBIENT_NULL, farmTheme.sound);
    ctx.currentTime = 10;
    e.playCharacter(2); // the chicken: cluck ×3
    const voices = ctx.oscs.filter((o) => o.started !== null);
    expect(voices).toHaveLength(3);
    const starts = voices.map((o) => o.started ?? 0);
    expect(starts[1]).toBeGreaterThan(starts[0] ?? 0);
    expect(starts[2]).toBeGreaterThan(starts[1] ?? 0);
    const hz = voices.map((o) => o.frequency.calls[0] ?? '');
    expect(hz[0]).not.toBe(hz[1]);
  });

  it('every theme tone is playable without throwing, at any voice cap', async () => {
    for (const theme of [galaxyTheme, oceanTheme, farmTheme]) {
      ctx = new FakeContext();
      ctx.state = 'running';
      const e = new AudioEngine({ createContext: () => ctx, random: () => 0.5, maxVoices: 3 });
      await e.loadTheme(NO_FILES_WITH_AMBIENT_NULL, theme.sound);
      theme.sound.characters.forEach((_r, i) => {
        ctx.currentTime += 0.05;
        expect(() => e.playCharacter(i)).not.toThrow();
      });
      expect(() => e.playLetter('Q')).not.toThrow();
      expect(() => e.playWheel()).not.toThrow();
      expect(e.activeVoices).toBeLessThanOrEqual(3);
    }
  });
});

const NO_FILES_WITH_AMBIENT_NULL = { perCharacter: [], ambient: null, tada: null };

describe('theme tone recipes are sane (each ≤ 1.5 s, gain ≤ 0.7, repeats ≤ 4)', () => {
  it.each([galaxyTheme, oceanTheme, farmTheme].map((t) => [t.id, t.sound] as const))(
    '%s',
    (_id, sound) => {
      for (const r of [...sound.characters, sound.note, sound.wheel]) {
        const total =
          r.attackMs + r.decayMs + (r.repeat ? (r.repeat.count - 1) * r.repeat.gapMs : 0);
        expect(total).toBeLessThanOrEqual(1500);
        expect(r.gain).toBeLessThanOrEqual(0.7);
        expect(r.repeat?.count ?? 1).toBeLessThanOrEqual(4);
      }
    },
  );
});
