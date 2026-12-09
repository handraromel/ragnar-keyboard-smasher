import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioEngine } from '../../src/audio/audio-engine';
import { resetErrorState, setErrorSink } from '../../src/core/errors';
import { standardSound } from '../../src/themes/standard/sounds';
import type { ThemeSounds } from '../../src/audio/sound-profile';
import { FakeContext, fakeFetch } from './fake-audio';

// The real Standard note is an FM bell (two oscillators per note); these tests count notes.
const plainNote = Object.fromEntries(
  Object.entries(standardSound.note).filter(([key]) => key !== 'fm'),
) as typeof standardSound.note;
const singleOscSound = { ...standardSound, note: plainNote };
const NO_FILES: ThemeSounds = { perCharacter: [], ambient: null, tada: null };
const flush = async (): Promise<void> => {
  await new Promise((r) => setTimeout(r, 0));
};

let ctx: FakeContext;
let toast: ReturnType<typeof vi.fn<(message: string) => void>>;

function make(max?: number): AudioEngine {
  return new AudioEngine({
    createContext: () => ctx,
    fetchBytes: fakeFetch,
    random: () => 0.5,
    ...(max !== undefined ? { maxVoices: max } : {}),
  });
}

/** Advance the audio clock past the spacing guard between plays. */
const tick = (): void => {
  ctx.currentTime += 0.05;
};

beforeEach(() => {
  ctx = new FakeContext();
  toast = vi.fn();
  resetErrorState();
  setErrorSink({ toast });
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('AudioEngine: unlock', () => {
  it('creates exactly one context, which starts suspended; nothing plays until unlocked', async () => {
    const e = make();
    await e.loadTheme(NO_FILES, standardSound);
    e.playCharacter(0);
    expect(ctx.oscs).toHaveLength(0);
    await e.unlock();
    expect(ctx.state).toBe('running');
  });

  it('concurrent unlock calls share one resume()', async () => {
    const e = make();
    await Promise.all([e.unlock(), e.unlock(), e.unlock()]);
    expect(ctx.resumeCalls).toBe(1);
  });

  it('a blocked resume turns sound off with one toast and later plays are no-ops', async () => {
    ctx.resumeFails = true;
    const e = make();
    await e.loadTheme(NO_FILES, standardSound);
    await e.unlock();
    expect(e.available).toBe(false);
    expect(toast).toHaveBeenCalledWith('Sound is unavailable.');
    e.playCharacter(0);
    expect(ctx.oscs).toHaveLength(0);
  });

  it('context creation failure → unavailable + one toast, and no method throws', async () => {
    const e = new AudioEngine({
      createContext: () => {
        throw new Error('no audio device');
      },
    });
    expect(e.available).toBe(false);
    expect(toast).toHaveBeenCalledTimes(1);
    await e.loadTheme(NO_FILES, standardSound);
    e.playLetter('A');
    e.playCombo();
    e.setAmbient(true);
    e.setVolume(0.5);
    await e.unlock();
    e.dispose();
  });

  it('after a device change suspends the context, the next play resumes it again', async () => {
    const e = make();
    await e.loadTheme(NO_FILES, standardSound);
    await e.unlock();
    ctx.setState('suspended');
    e.playCharacter(0); // dropped, but triggers a resume
    await flush();
    expect(ctx.resumeCalls).toBe(2);
    tick();
    e.playCharacter(0);
    expect(ctx.oscs.length).toBeGreaterThan(0);
  });
});

describe('AudioEngine: voice cap and stealing (no audio pile-up)', () => {
  it('never exceeds the voice cap, and steals the oldest voice with a short fade', async () => {
    const e = make(8);
    await e.loadTheme(NO_FILES, standardSound);
    await e.unlock();
    for (let i = 0; i < 30; i++) {
      e.playCharacter(i % 7);
      tick();
      expect(e.activeVoices).toBeLessThanOrEqual(8);
    }
    expect(e.activeVoices).toBe(8);
    const carriers = ctx.oscs.filter((o) => o.stopped !== null);
    expect(carriers.length).toBeGreaterThan(0);
    // The 9th play (audio clock 0.40 s) stole voice #1: stopped 12 ms later, with a fade.
    const first = ctx.oscs[0]!;
    expect(first.stopped!).toBeCloseTo(0.412, 3);
  });

  it('a finished voice leaves the pool and is disconnected', async () => {
    const e = make();
    await e.loadTheme(NO_FILES, standardSound);
    await e.unlock();
    e.playCharacter(0);
    expect(e.activeVoices).toBe(1);
    ctx.oscs[0]!.end();
    expect(e.activeVoices).toBe(0);
    expect(ctx.oscs[0]!.connected).toBe(false);
  });

  it('a flood inside one frame is spaced out instead of starting a voice per call', async () => {
    const e = make();
    await e.loadTheme(NO_FILES, singleOscSound);
    await e.unlock();
    for (let i = 0; i < 8; i++) e.playLetter('A'); // same audio-clock instant
    expect(ctx.oscs).toHaveLength(1);
    expect(e.droppedPlays).toBe(7);
  });

  it('echo, delay and compressor are created once, never per note', async () => {
    const e = make();
    await e.loadTheme(NO_FILES, standardSound);
    await e.unlock();
    const gainsBefore = ctx.gains.length;
    for (let i = 0; i < 6; i++) {
      e.playCharacter(1); // the star has an echo send + FM
      tick();
    }
    // Per note: one envelope gain + one FM depth gain. Nothing else.
    expect(ctx.gains.length - gainsBefore).toBe(6 * 2);
  });

  it('a combo is a 4-note rising arpeggio', async () => {
    const e = make();
    await e.loadTheme(NO_FILES, singleOscSound);
    await e.unlock();
    e.playCombo();
    expect(ctx.oscs).toHaveLength(4);
    const starts = ctx.oscs.map((o) => o.started!);
    expect([...starts].sort((a, b) => a - b)).toEqual(starts);
    const hz = ctx.oscs.map((o) => Number(/set ([\d.]+)/.exec(o.frequency.calls[0]!)![1]));
    for (let i = 1; i < 4; i++) expect(hz[i]!).toBeGreaterThan(hz[i - 1]!);
  });

  it('the same letter always gets the same note; different letters differ', async () => {
    const e = make();
    await e.loadTheme(NO_FILES, standardSound);
    await e.unlock();
    const hzOf = (c: string): string => {
      tick();
      e.playLetter(c);
      return ctx.oscs.at(-1)!.frequency.calls[0]!.split('@')[0]!;
    };
    expect(hzOf('a')).toBe(hzOf('A'));
    expect(hzOf('A')).not.toBe(hzOf('B'));
  });
});

describe('AudioEngine: theme buffers', () => {
  const galaxy: ThemeSounds = {
    perCharacter: ['g/0.ogg', 'g/1.ogg'],
    ambient: 'g/ambient.ogg',
    tada: 'g/tada.ogg',
  };
  const ocean: ThemeSounds = { perCharacter: ['o/0.ogg'], ambient: null, tada: null };

  it('decodes every file once and plays characters from buffers with ±8 % rate jitter', async () => {
    const e = make();
    await e.loadTheme(galaxy, standardSound);
    expect(ctx.decoded).toEqual(['g/0.ogg', 'g/1.ogg', 'g/ambient.ogg', 'g/tada.ogg']);
    expect(e.bufferCount).toBe(4);
    await e.unlock();
    e.playCharacter(1);
    expect(ctx.oscs).toHaveLength(0);
    expect(ctx.bufferSources).toHaveLength(1);
    expect(ctx.bufferSources[0]!.buffer).toEqual({ label: 'g/1.ogg' });
    expect(ctx.bufferSources[0]!.playbackRate.value).toBeCloseTo(1, 5); // random() = 0.5 → no jitter
  });

  it('theme switch releases the old buffers, stops the old ambient loop and uses the new theme', async () => {
    const e = make();
    await e.loadTheme(galaxy, standardSound);
    await e.unlock();
    e.setAmbient(true);
    const loop = ctx.bufferSources[0]!;
    expect(loop.loop).toBe(true);
    expect(loop.started).not.toBeNull();

    await e.loadTheme(ocean, standardSound);
    expect(e.bufferCount).toBe(1); // only the new theme's file is held
    expect(loop.stopped).not.toBeNull();
    expect(loop.connected).toBe(false);
    tick();
    e.playCharacter(1); // Ocean has no file for 1 → tone fallback, not Galaxy's buffer
    expect(ctx.bufferSources.filter((b) => !b.loop)).toHaveLength(0);
    expect(ctx.oscs.length).toBeGreaterThan(0);
    // No new ambient: Ocean has none.
    expect(ctx.bufferSources.filter((b) => b.loop)).toHaveLength(1);
  });

  it('last request wins: a slow load finishing late cannot overwrite a newer theme', async () => {
    const slowFetch = vi.fn((url: string) =>
      url.startsWith('g/')
        ? new Promise<ArrayBuffer>((r) => setTimeout(() => void fakeFetch(url).then(r), 20))
        : fakeFetch(url),
    );
    const e = new AudioEngine({
      createContext: () => ctx,
      fetchBytes: slowFetch,
      random: () => 0.5,
    });
    const slow = e.loadTheme(galaxy, standardSound);
    await e.loadTheme(ocean, standardSound);
    await slow;
    expect(e.bufferCount).toBe(1);
  });

  it('a failed decode falls back to a tone for that character only; the others keep their files', async () => {
    ctx.failDecode.add(0); // g/0.ogg
    const e = make();
    await e.loadTheme(galaxy, standardSound);
    expect(e.bufferCount).toBe(3);
    expect(console.error).toHaveBeenCalled(); // logged, no toast
    expect(toast).not.toHaveBeenCalled();
    await e.unlock();
    e.playCharacter(0);
    expect(ctx.oscs).toHaveLength(1); // tone
    expect(ctx.bufferSources).toHaveLength(0);
    tick();
    e.playCharacter(1);
    expect(ctx.bufferSources).toHaveLength(1); // file
  });

  it('a failed fetch behaves like a failed decode', async () => {
    const e = new AudioEngine({
      createContext: () => ctx,
      fetchBytes: (u) => (u === 'g/1.ogg' ? Promise.reject(new Error('404')) : fakeFetch(u)),
      random: () => 0.5,
    });
    await e.loadTheme(galaxy, standardSound);
    expect(e.bufferCount).toBe(3);
  });

  it('the ambient loop starts only while wanted, stops when not, and ducks under effects', async () => {
    const e = make();
    await e.loadTheme(galaxy, standardSound);
    await e.unlock();
    expect(ctx.bufferSources).toHaveLength(0);
    e.setAmbient(true);
    e.setAmbient(true); // idempotent
    expect(ctx.bufferSources.filter((b) => b.loop)).toHaveLength(1);
    const ambientGain = ctx.gains.find((g) => g.gain.value === 0.25)!;
    const before = ambientGain.gain.calls.length;
    e.playCharacter(0);
    expect(ambientGain.gain.calls.length).toBeGreaterThan(before);
    expect(ambientGain.gain.calls.some((c) => c.startsWith('target 0.0875'))).toBe(true); // 0.25 × 0.35
    e.setAmbient(false);
    expect(ctx.bufferSources.find((b) => b.loop)!.stopped).not.toBeNull();
  });

  it('ambient wanted before the theme finished loading starts when it is ready', async () => {
    const e = make();
    e.setAmbient(true);
    await e.loadTheme(galaxy, standardSound);
    expect(ctx.bufferSources.filter((b) => b.loop)).toHaveLength(1);
  });
});

describe('AudioEngine: volume', () => {
  it('mute silences the master (and so the ambient loop); unmuting restores the volume', () => {
    const e = make();
    const master = ctx.gains[0]!;
    e.setVolume(0.6);
    expect(master.gain.value).toBe(0.6);
    e.setMuted(true);
    expect(master.gain.value).toBe(0);
    e.setMuted(false);
    expect(master.gain.value).toBe(0.6);
    e.setVolume(7);
    expect(master.gain.value).toBe(1);
  });

  it('reports platform latency in ms', () => {
    const e = make();
    expect(e.latencyMs).toBeCloseTo(15, 5);
  });

  it('dispose detaches the statechange listener and stops everything', async () => {
    const e = make();
    await e.loadTheme({ perCharacter: [], ambient: 'a.ogg', tada: null }, standardSound);
    await e.unlock();
    e.setAmbient(true);
    e.playCharacter(0);
    e.dispose();
    expect(ctx.listenerCount).toBe(0);
    expect(ctx.bufferSources[0]!.stopped).not.toBeNull();
  });
});
