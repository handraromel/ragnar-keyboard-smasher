import type { SoundProfile, ThemeSounds } from '../../audio/sound-profile';

/**
 * Galaxy sounds: all synthesized (docs/assets.md). Playful space toys in a major key: bwoops and
 * arpeggios for the planets, a twinkle for the star, a "whee!" for the rocket and a beep-boop-bip
 * for the UFO; letters get a bell with a soft echo; gentle twinkles loop under the play.
 */
export const galaxySounds: ThemeSounds = {
  perCharacter: [],
  ambient: { kind: 'hum', baseHz: 130.81, seconds: 8 },
  tada: null,
};

export const galaxySound: SoundProfile = {
  scale: [0, 2, 4, 7, 9],
  baseHz: 523.25,
  note: {
    wave: 'sine',
    hz: 523.25,
    sweep: 1.01,
    attackMs: 4,
    decayMs: 500,
    gain: 0.4,
    fm: { ratio: 2, depth: 180 },
    echo: true,
  },
  characters: [
    { wave: 'sine', hz: 329.63, sweep: 2, attackMs: 20, decayMs: 340, gain: 0.5, echo: true }, // planet: bwoop!
    {
      wave: 'triangle',
      hz: 523.25,
      attackMs: 4,
      decayMs: 260,
      gain: 0.4,
      echo: true,
      repeat: { count: 3, gapMs: 90, semitones: [0, 7, 12] },
    }, // ringed: round and up
    {
      wave: 'sine',
      hz: 1318.51,
      attackMs: 3,
      decayMs: 450,
      gain: 0.28,
      fm: { ratio: 3.5, depth: 220 },
      echo: true,
      repeat: { count: 3, gapMs: 80, semitones: [0, 3, 8] },
    }, // star: twinkle twinkle
    {
      wave: 'sine',
      hz: 659.25,
      attackMs: 6,
      decayMs: 800,
      gain: 0.4,
      fm: { ratio: 2, depth: 100 },
      echo: true,
    }, // moon: a soft bell
    { wave: 'triangle', hz: 261.63, sweep: 4, attackMs: 30, decayMs: 550, gain: 0.45, echo: true }, // rocket: wheee!
    {
      wave: 'sine',
      hz: 1046.5,
      attackMs: 3,
      decayMs: 200,
      gain: 0.3,
      echo: true,
      repeat: { count: 4, gapMs: 50, semitones: [0, 4, 7, 12] },
    }, // comet: zip up
    {
      wave: 'square',
      hz: 783.99,
      attackMs: 4,
      decayMs: 90,
      gain: 0.15,
      lowpassHz: 2500,
      repeat: { count: 3, gapMs: 110, semitones: [0, 5, 2] },
    }, // UFO: beep-boop-bip
  ],
  wheel: { wave: 'sine', hz: 392, sweep: 2.5, attackMs: 60, decayMs: 600, gain: 0.25, echo: true },
};
