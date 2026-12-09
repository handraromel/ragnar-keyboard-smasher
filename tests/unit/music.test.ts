import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MUSIC_IDS, MUSIC_TRACKS, MusicPlayer } from '../../src/audio/music';
import { DEFAULT_SETTINGS, validateSettings } from '../../src/core/settings';
import { FakeContext, FakeGain } from './fake-audio';

function setup() {
  const ctx = new FakeContext();
  ctx.state = 'running';
  const out = new FakeGain();
  const player = new MusicPlayer(() => ({ ctx, out }));
  return { ctx, out, player };
}

describe('MusicPlayer', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('has a distinct track for the menu and every theme', () => {
    expect(MUSIC_IDS).toEqual(['menu', 'standard', 'galaxy', 'ocean', 'farm']);
    const sigs = MUSIC_IDS.map((id) => {
      const t = MUSIC_TRACKS[id];
      return `${t.bpm}/${t.tonicHz}`;
    });
    expect(new Set(sigs).size).toBe(MUSIC_IDS.length);
  });

  it('schedules notes ahead on the audio clock and keeps topping up', () => {
    const { ctx, player } = setup();
    player.play('menu');
    const first = ctx.oscs.length;
    expect(first).toBeGreaterThan(0);
    expect(ctx.oscs.every((o) => o.started !== null && o.stopped !== null)).toBe(true);
    ctx.currentTime = 4;
    vi.advanceTimersByTime(300);
    expect(ctx.oscs.length).toBeGreaterThan(first);
  });

  it('ignores the same id, crossfades to a new one and stops with null', () => {
    const { ctx, player } = setup();
    player.play('menu');
    const gains = ctx.gains.length;
    player.play('menu');
    expect(ctx.gains.length).toBe(gains);
    const menuGain = ctx.gains[0];
    player.play('galaxy');
    expect(player.current).toBe('galaxy');
    expect(menuGain?.gain.calls.some((c) => c.startsWith('target 0'))).toBe(true);
    player.play(null);
    expect(player.current).toBeNull();
    const n = ctx.oscs.length;
    ctx.currentTime = 10;
    vi.advanceTimersByTime(1000);
    expect(ctx.oscs.length).toBe(n); // a stopped track schedules nothing more
  });

  it('is silent and safe when there is no audio', () => {
    const player = new MusicPlayer(() => null);
    expect(() => {
      player.play('farm');
    }).not.toThrow();
    expect(player.current).toBeNull();
  });
});

describe('music settings', () => {
  it('default to on at half volume, and old saves without them are not "damaged"', () => {
    expect(DEFAULT_SETTINGS.musicOn).toBe(true);
    expect(DEFAULT_SETTINGS.musicVolume).toBe(0.5);
    const { musicOn, musicVolume, ...old } = DEFAULT_SETTINGS;
    void musicOn;
    void musicVolume;
    const r = validateSettings(old);
    expect(r.repaired).toBe(false);
    expect(r.settings.musicOn).toBe(true);
    expect(validateSettings({ ...old, musicVolume: 3 }).repaired).toBe(true);
  });
});
