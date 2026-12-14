import type { AmbientRecipe, SoundProfile, ThemeSounds } from '../../audio/sound-profile';

/**
 * Mountain Farm sounds: all synthesized (docs/assets.md). Cartoon animals rather than imitations:
 * a sunny moo, a giggly baa, cheeps, a bouncy oink, a toot-toot tractor, a flower arpeggio, apple
 * pops and two quacks, all bright and in a major key. Letters get a marimba note; birds sing under
 * the play (soft crickets in Night).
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
    attackMs: 3,
    decayMs: 320,
    gain: 0.5,
    fm: { ratio: 4, depth: 150 },
    echo: true,
  },
  characters: [
    {
      wave: 'triangle',
      hz: 261.63,
      sweep: 1.26,
      attackMs: 40,
      decayMs: 520,
      gain: 0.55,
      lowpassHz: 2000,
      vibrato: { hz: 5, depth: 4 },
    }, // cow: a sunny "moo" that goes up, like a smile
    {
      wave: 'triangle',
      hz: 523.25,
      sweep: 1.12,
      attackMs: 15,
      decayMs: 420,
      gain: 0.4,
      lowpassHz: 2800,
      vibrato: { hz: 9, depth: 18 },
    }, // sheep: a giggly "baa"
    {
      wave: 'sine',
      hz: 1568,
      sweep: 1.3,
      attackMs: 4,
      decayMs: 90,
      gain: 0.32,
      repeat: { count: 3, gapMs: 110, semitones: [0, 2, 5] },
    }, // chick: cheep-cheep-cheep
    {
      wave: 'triangle',
      hz: 392,
      sweep: 1.5,
      attackMs: 6,
      decayMs: 150,
      gain: 0.5,
      lowpassHz: 2200,
      repeat: { count: 2, gapMs: 170, semitones: [0, 4] },
    }, // pig: bouncy oink-oink
    {
      wave: 'square',
      hz: 523.25,
      attackMs: 8,
      decayMs: 160,
      gain: 0.18,
      lowpassHz: 1800,
      repeat: { count: 3, gapMs: 150, semitones: [0, 0, 7] },
    }, // tractor: toot-toot-toot!
    {
      wave: 'sine',
      hz: 1046.5,
      attackMs: 3,
      decayMs: 420,
      gain: 0.28,
      fm: { ratio: 3, depth: 120 },
      echo: true,
      repeat: { count: 4, gapMs: 75, semitones: [0, 4, 7, 12] },
    }, // sunflower: a rising chime
    {
      wave: 'sine',
      hz: 587.33,
      sweep: 2,
      attackMs: 2,
      decayMs: 90,
      gain: 0.45,
      repeat: { count: 2, gapMs: 100, semitones: [0, 5] },
    }, // apple: pop-pop
    {
      wave: 'square',
      hz: 659.25,
      sweep: 0.9,
      attackMs: 8,
      decayMs: 130,
      gain: 0.2,
      lowpassHz: 1700,
      repeat: { count: 2, gapMs: 160, semitones: [0, 0] },
    }, // duck: quack-quack
  ],
  wheel: {
    wave: 'sine',
    hz: 523.25,
    sweep: 2,
    attackMs: 60,
    decayMs: 500,
    gain: 0.25,
    echo: true,
  },
};
