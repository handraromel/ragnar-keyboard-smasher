import type { SoundProfile, ThemeSounds } from '../../audio/sound-profile';

/**
 * Ocean & Beach sounds: all synthesized (docs/assets.md). Rising bubbles for the fish, xylophone
 * taps for the crab, twinkles for the starfish, a happy whale song and a bouncing beach ball, all
 * in a major key; letters get a marimba with a pitch "bloop"; gentle waves loop under the play.
 */
export const oceanSounds: ThemeSounds = {
  perCharacter: [],
  ambient: { kind: 'waves', seconds: 10 },
  tada: null,
};

export const oceanSound: SoundProfile = {
  scale: [0, 2, 4, 7, 9],
  baseHz: 523.25,
  note: {
    wave: 'sine',
    hz: 523.25,
    sweep: 1.03,
    attackMs: 3,
    decayMs: 300,
    gain: 0.5,
    fm: { ratio: 4, depth: 150 },
  },
  characters: [
    {
      wave: 'sine',
      hz: 523.25,
      sweep: 1.8,
      attackMs: 3,
      decayMs: 130,
      gain: 0.5,
      repeat: { count: 3, gapMs: 80, semitones: [0, 4, 7] },
    }, // fish: bubbles going up
    {
      wave: 'triangle',
      hz: 1046.5,
      attackMs: 2,
      decayMs: 90,
      gain: 0.4,
      repeat: { count: 3, gapMs: 90, semitones: [0, 0, 7] },
    }, // crab: tap-tap-tip
    {
      wave: 'sine',
      hz: 1046.5,
      attackMs: 3,
      decayMs: 360,
      gain: 0.3,
      fm: { ratio: 2.5, depth: 180 },
      echo: true,
      repeat: { count: 3, gapMs: 85, semitones: [0, 4, 7] },
    }, // starfish: twinkle
    {
      wave: 'triangle',
      hz: 783.99,
      attackMs: 4,
      decayMs: 550,
      gain: 0.38,
      lowpassHz: 3000,
      echo: true,
    }, // shell: soft chime
    {
      wave: 'sine',
      hz: 440,
      sweep: 1.5,
      attackMs: 8,
      decayMs: 380,
      gain: 0.45,
      vibrato: { hz: 10, depth: 25 },
    }, // jellyfish: wibble-wobble
    {
      wave: 'sine',
      hz: 392,
      sweep: 1.5,
      attackMs: 60,
      decayMs: 750,
      gain: 0.45,
      vibrato: { hz: 5, depth: 8 },
      echo: true,
    }, // whale: a happy "hello"
    {
      wave: 'sine',
      hz: 329.63,
      sweep: 1.7,
      attackMs: 3,
      decayMs: 140,
      gain: 0.55,
      repeat: { count: 3, gapMs: 140, semitones: [0, 4, 7] },
    }, // beach ball: boing-boing-boing
    {
      wave: 'triangle',
      hz: 392,
      sweep: 1.25,
      attackMs: 4,
      decayMs: 220,
      gain: 0.5,
      repeat: { count: 2, gapMs: 160, semitones: [0, 5] },
    }, // turtle: bloop-bloop
  ],
  wheel: {
    wave: 'sine',
    hz: 261.63,
    sweep: 2,
    attackMs: 120,
    decayMs: 700,
    gain: 0.3,
    echo: true,
  },
};
