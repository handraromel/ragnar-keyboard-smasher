import type { ThemePack } from '../theme';
import { oceanScene } from './scene';
import { oceanSounds, oceanSound } from './sounds';
import { oceanSprites } from './sprites';

/** Ocean & Beach (§3.5): sea creatures and a beach ball by the waves. */
export const oceanTheme: ThemePack = {
  id: 'ocean',
  label: 'Ocean & Beach',
  characters: [
    { id: 'fish', behavior: 'swim' },
    { id: 'crab', behavior: 'scuttle' },
    { id: 'starfish', behavior: 'spin-breathe' },
    { id: 'shell', behavior: 'sway' },
    { id: 'jellyfish', behavior: 'pulse' },
    { id: 'whale', behavior: 'swim' },
    { id: 'ball', behavior: 'hop' },
    { id: 'turtle', behavior: 'swim' },
  ],
  cursor: { id: 'fish', behavior: 'swim' },
  art: { sprites: oceanSprites },
  letterStyle: 'bubble',
  particles: 'bubble',
  wheel: 'swell',
  peekabooFrame: 'frame',
  sounds: oceanSounds,
  sound: oceanSound,
  scene: oceanScene,
};
