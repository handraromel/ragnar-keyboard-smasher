import type { ThemePack } from '../theme';
import { galaxyScene } from './scene';
import { galaxySounds, galaxySound } from './sounds';
import { galaxySprites } from './sprites';

/** Galaxy (§3.5): planets, a rocket, a comet and a friendly alien on a deep-space scene. */
export const galaxyTheme: ThemePack = {
  id: 'galaxy',
  label: 'Galaxy',
  characters: [
    { id: 'planet', behavior: 'orbit' },
    { id: 'ringed', behavior: 'orbit' },
    { id: 'star', behavior: 'spin-breathe' },
    { id: 'moon', behavior: 'sway' },
    { id: 'rocket', behavior: 'rise' },
    { id: 'comet', behavior: 'dash' },
    { id: 'alien', behavior: 'hop' },
  ],
  cursor: { id: 'rocket', behavior: 'rise' },
  art: { sprites: galaxySprites },
  letterStyle: 'glow',
  particles: 'stardust',
  wheel: 'warp',
  peekabooFrame: 'frame',
  sounds: galaxySounds,
  sound: galaxySound,
  scene: galaxyScene,
};
