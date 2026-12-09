import type { SoundProfile, ThemeSounds } from '../../audio/sound-profile';

/**
 * Ocean & Beach sounds: all synthesized (docs/assets.md). Bloops and bubbles for the fish and the
 * turtle, a click-click for the crab, a whale song, a bouncing beach ball; letters get a marimba
 * with a pitch "bloop"; gentle waves loop under the play.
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
      hz: 300,
      sweep: 3,
      attackMs: 3,
      decayMs: 180,
      gain: 0.5,
      repeat: { count: 3, gapMs: 70, pitchStep: 1.25 },
    }, // fish: bubbly bloops
    {
      wave: 'square',
      hz: 1800,
      attackMs: 2,
      decayMs: 25,
      gain: 0.18,
      repeat: { count: 3, gapMs: 55 },
    }, // crab: click-click-click
    {
      wave: 'sine',
      hz: 1200,
      attackMs: 3,
      decayMs: 360,
      gain: 0.3,
      fm: { ratio: 2.5, depth: 300 },
      echo: true,
    }, // starfish: twinkle
    {
      wave: 'triangle',
      hz: 700,
      sweep: 0.8,
      attackMs: 3,
      decayMs: 500,
      gain: 0.35,
      lowpassHz: 2500,
      echo: true,
    }, // shell: soft chime
    {
      wave: 'sine',
      hz: 200,
      sweep: 2,
      attackMs: 8,
      decayMs: 380,
      gain: 0.5,
      vibrato: { hz: 14, depth: 30 },
    }, // jellyfish: squelch
    {
      wave: 'sine',
      hz: 150,
      sweep: 2.2,
      attackMs: 120,
      decayMs: 1200,
      gain: 0.5,
      vibrato: { hz: 5, depth: 12 },
      lowpassHz: 800,
      echo: true,
    }, // whale: song
    {
      wave: 'sine',
      hz: 220,
      sweep: 0.45,
      attackMs: 3,
      decayMs: 160,
      gain: 0.6,
      repeat: { count: 3, gapMs: 140 },
    }, // beach ball: boing-boing
    {
      wave: 'triangle',
      hz: 260,
      sweep: 1.5,
      attackMs: 4,
      decayMs: 220,
      gain: 0.5,
      repeat: { count: 2, gapMs: 150 },
    }, // turtle: bloop-bloop
  ],
  wheel: {
    wave: 'sine',
    hz: 90,
    sweep: 2.2,
    attackMs: 150,
    decayMs: 800,
    gain: 0.3,
    lowpassHz: 700,
    echo: true,
  },
};
