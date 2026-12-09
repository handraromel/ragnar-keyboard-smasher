import type { AmbientRecipe, SoundProfile, ThemeSounds } from '../../audio/sound-profile';

/**
 * Mountain Farm sounds: all synthesized (docs/assets.md). A moo, a baa, a cluck, an oink, a quack,
 * a putt-putt tractor, a flower chime and an apple crunch; letters get a xylophone / wood-block
 * note; birds and a breeze loop under the play (crickets in Night).
 */
export const farmSounds: ThemeSounds = {
  perCharacter: [],
  ambient: { kind: 'birds', seconds: 12 },
  tada: null,
};

export const farmNightAmbient: AmbientRecipe = { kind: 'crickets', seconds: 8 };

export const farmSound: SoundProfile = {
  scale: [0, 2, 4, 7, 9],
  baseHz: 523.25,
  note: {
    wave: 'sine',
    hz: 523.25,
    attackMs: 2,
    decayMs: 230,
    gain: 0.5,
    fm: { ratio: 3, depth: 260 },
  },
  characters: [
    {
      wave: 'sawtooth',
      hz: 130,
      sweep: 1.25,
      attackMs: 60,
      decayMs: 900,
      gain: 0.5,
      lowpassHz: 700,
      vibrato: { hz: 5, depth: 6 },
    }, // cow: moo
    {
      wave: 'sawtooth',
      hz: 330,
      sweep: 0.85,
      attackMs: 20,
      decayMs: 600,
      gain: 0.34,
      lowpassHz: 1500,
      vibrato: { hz: 22, depth: 30 },
    }, // sheep: baa
    {
      wave: 'square',
      hz: 520,
      sweep: 0.6,
      attackMs: 3,
      decayMs: 80,
      gain: 0.22,
      lowpassHz: 2200,
      repeat: { count: 3, gapMs: 85, pitchStep: 0.93 },
    }, // chicken: cluck-cluck
    {
      wave: 'sawtooth',
      hz: 160,
      sweep: 0.6,
      attackMs: 5,
      decayMs: 260,
      gain: 0.42,
      lowpassHz: 900,
      repeat: { count: 2, gapMs: 190, pitchStep: 1.1 },
    }, // pig: oink-oink
    {
      wave: 'sawtooth',
      hz: 80,
      sweep: 0.8,
      attackMs: 4,
      decayMs: 120,
      gain: 0.55,
      lowpassHz: 300,
      repeat: { count: 4, gapMs: 120 },
    }, // tractor: putt-putt
    {
      wave: 'sine',
      hz: 880,
      attackMs: 3,
      decayMs: 500,
      gain: 0.34,
      fm: { ratio: 3, depth: 200 },
      echo: true,
    }, // sunflower: ting
    {
      wave: 'square',
      hz: 900,
      sweep: 0.3,
      attackMs: 2,
      decayMs: 50,
      gain: 0.22,
      lowpassHz: 3000,
      repeat: { count: 2, gapMs: 45 },
    }, // apple: crunch
    {
      wave: 'sawtooth',
      hz: 420,
      sweep: 0.7,
      attackMs: 4,
      decayMs: 130,
      gain: 0.3,
      lowpassHz: 1800,
      repeat: { count: 2, gapMs: 140, pitchStep: 0.92 },
    }, // duck: quack-quack
  ],
  wheel: {
    wave: 'sawtooth',
    hz: 200,
    sweep: 0.5,
    attackMs: 150,
    decayMs: 700,
    gain: 0.18,
    lowpassHz: 600,
  },
};
