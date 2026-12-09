import type { ThemePack } from '../theme';
import { farmScene } from './scene';
import { farmNightAmbient, farmSounds, farmSound } from './sounds';
import { farmSprites } from './sprites';

/** Mountain Farm (§3.5): farm animals, a tractor and flowers on rolling hills. */
export const farmTheme: ThemePack = {
  id: 'farm',
  label: 'Mountain Farm',
  characters: [
    { id: 'cow', behavior: 'hop' },
    { id: 'sheep', behavior: 'hop' },
    { id: 'chicken', behavior: 'hop' },
    { id: 'pig', behavior: 'hop' },
    { id: 'tractor', behavior: 'roll' },
    { id: 'sunflower', behavior: 'sway' },
    { id: 'apple', behavior: 'sway' },
    { id: 'duck', behavior: 'hop' },
  ],
  cursor: { id: 'sunflower', behavior: 'sway' },
  art: { sprites: farmSprites },
  letterStyle: 'sign',
  particles: 'petal',
  wheel: 'gust',
  peekabooFrame: 'frame',
  sounds: farmSounds,
  nightAmbient: farmNightAmbient,
  sound: farmSound,
  scene: farmScene,
};
