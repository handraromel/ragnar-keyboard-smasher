import type { SoundProfile, ThemeSounds } from '../../audio/sound-profile';

/**
 * Galaxy sounds: all synthesized (docs/assets.md). Whooshes for planets, a sparkle chime for the
 * star, a rumble for the rocket, a "zing" for the comet and a beep-boop for the alien; letters get
 * a bell-like FM note with a soft echo; a quiet space hum loops under the play.
 */
export const galaxySounds: ThemeSounds = {
  perCharacter: [],
  ambient: { kind: 'hum', baseHz: 55, seconds: 8 },
  tada: null,
};

export const galaxySound: SoundProfile = {
  scale: [0, 2, 4, 7, 9],
  baseHz: 440,
  note: {
    wave: 'sine',
    hz: 440,
    sweep: 1.01,
    attackMs: 4,
    decayMs: 700,
    gain: 0.38,
    fm: { ratio: 2, depth: 300 },
    echo: true,
  },
  characters: [
    { wave: 'triangle', hz: 180, sweep: 2.6, attackMs: 80, decayMs: 500, gain: 0.42, echo: true }, // planet: whoosh
    { wave: 'triangle', hz: 300, sweep: 0.45, attackMs: 40, decayMs: 560, gain: 0.4, echo: true }, // ringed: falling whoosh
    {
      wave: 'sine',
      hz: 1760,
      attackMs: 3,
      decayMs: 700,
      gain: 0.28,
      fm: { ratio: 3.5, depth: 500 },
      echo: true,
      repeat: { count: 2, gapMs: 90, pitchStep: 1.26 },
    }, // star: sparkle chime
    {
      wave: 'sine',
      hz: 330,
      attackMs: 4,
      decayMs: 900,
      gain: 0.4,
      fm: { ratio: 2, depth: 200 },
      echo: true,
    }, // moon: low bell
    { wave: 'sawtooth', hz: 70, sweep: 3, attackMs: 120, decayMs: 900, gain: 0.5, lowpassHz: 400 }, // rocket: rumble
    {
      wave: 'sawtooth',
      hz: 400,
      sweep: 6,
      attackMs: 5,
      decayMs: 380,
      gain: 0.2,
      lowpassHz: 3200,
      echo: true,
    }, // comet: zing
    {
      wave: 'square',
      hz: 700,
      attackMs: 4,
      decayMs: 90,
      gain: 0.16,
      lowpassHz: 2500,
      repeat: { count: 2, gapMs: 110, pitchStep: 0.7 },
    }, // alien: beep-boop
  ],
  wheel: {
    wave: 'sawtooth',
    hz: 120,
    sweep: 5,
    attackMs: 120,
    decayMs: 700,
    gain: 0.22,
    lowpassHz: 800,
    echo: true,
  },
};
