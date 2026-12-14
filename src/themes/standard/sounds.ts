import type { SoundProfile, ThemeSounds } from '../../audio/sound-profile';

/**
 * Standard theme sounds: all self-synthesized (docs/assets.md), so there are no audio files.
 * Pentatonic notes sound pleasant in any order; the character recipes are pops, boings, a squeak,
 * a wood block and a slide whistle (§3.5).
 */
export const standardSounds: ThemeSounds = { perCharacter: [], ambient: null, tada: null };

export const standardSound: SoundProfile = {
  scale: [0, 2, 4, 7, 9],
  baseHz: 523.25, // C5
  // Toy glockenspiel: a short FM bell with a small upward "bloop" and a touch of echo.
  note: {
    wave: 'sine',
    hz: 523.25,
    sweep: 1.04,
    attackMs: 3,
    decayMs: 380,
    gain: 0.45,
    fm: { ratio: 4, depth: 420 },
    echo: true,
  },
  characters: [
    { wave: 'sine', hz: 380, sweep: 2.6, attackMs: 3, decayMs: 150, gain: 0.65 }, // circle: bubble "bloop"
    {
      wave: 'sine',
      hz: 1568,
      attackMs: 3,
      decayMs: 560,
      gain: 0.32,
      fm: { ratio: 3.5, depth: 420 },
      echo: true,
    }, // star: sparkle chime
    { wave: 'triangle', hz: 261.63, sweep: 2.6, attackMs: 6, decayMs: 340, gain: 0.6 }, // heart: springy boing
    { wave: 'sine', hz: 1174.66, sweep: 1.6, attackMs: 4, decayMs: 160, gain: 0.34 }, // triangle: rubber-toy squeak
    {
      wave: 'sine',
      hz: 520,
      attackMs: 2,
      decayMs: 80,
      gain: 0.65,
      fm: { ratio: 2.7, depth: 200 },
    }, // square: wood-block "tok"
    { wave: 'sine', hz: 500, sweep: 3.5, attackMs: 14, decayMs: 450, gain: 0.42, echo: true }, // hexagon: slide whistle
    { wave: 'sine', hz: 260, sweep: 1.9, attackMs: 8, decayMs: 240, gain: 0.5, echo: true }, // cloud: soft "boop"
  ],
  wheel: { wave: 'sine', hz: 300, sweep: 2.4, attackMs: 40, decayMs: 420, gain: 0.25, echo: true },
};
