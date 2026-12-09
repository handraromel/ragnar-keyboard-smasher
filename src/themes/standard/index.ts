import type { ThemePack } from '../theme';
import { standardSound, standardSounds } from './sounds';

/**
 * Standard theme (§3.5): shapes, a soft background that slowly cycles through the scheme's
 * colours, and a faint pre-rendered dot pattern. Lives in the main bundle, so the app always has
 * a working theme.
 */
export const standardTheme: ThemePack = {
  id: 'standard',
  label: 'Standard',
  characters: [
    { id: 'circle', behavior: 'spin-breathe' },
    { id: 'star', behavior: 'spin-breathe' },
    { id: 'heart', behavior: 'spin-breathe' },
    { id: 'triangle', behavior: 'spin-breathe' },
    { id: 'square', behavior: 'spin-breathe' },
    { id: 'hexagon', behavior: 'spin-breathe' },
    { id: 'cloud', behavior: 'spin-breathe' },
  ],
  cursor: { id: 'star', behavior: 'spin-breathe' },
  art: null,
  letterStyle: 'fill',
  particles: 'confetti',
  wheel: 'ripple',
  peekabooFrame: null,
  sounds: standardSounds,
  sound: standardSound,
  scene: {
    buildStatic(ctx, w, h, tokens) {
      // A loose grid of soft dots, drawn once per resize.
      const step = Math.max(72, Math.round(Math.min(w, h) / 9));
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = tokens.dots;
      for (let row = 0, y = step / 2; y < h + step; row++, y += step) {
        for (let x = (row % 2) * (step / 2); x < w + step; x += step) {
          ctx.beginPath();
          ctx.arc(x, y, step * 0.09, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    },
    drawBackground(ctx, t, w, h, bg) {
      ctx.fillStyle = bg.colorAt(t);
      ctx.fillRect(0, 0, w, h);
    },
  },
};
