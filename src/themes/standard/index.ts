import { seeded } from '../../core/rng';
import { shapePaths } from '../../game/shapes';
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
      // A loose confetti of soft dots, stars and hearts, drawn once per resize.
      const step = Math.max(90, Math.round(Math.min(w, h) / 7));
      const r = seeded(9);
      const paths = shapePaths();
      const marks = [paths.get('circle'), paths.get('star'), paths.get('heart')];
      ctx.fillStyle = tokens.dots;
      for (let row = 0, y = step / 2; y < h + step; row++, y += step) {
        for (let x = (row % 2) * (step / 2); x < w + step; x += step) {
          const mark = marks[Math.floor(r() * marks.length)];
          if (mark === undefined) continue;
          const size = step * (0.07 + r() * 0.1);
          ctx.save();
          ctx.translate(x + (r() - 0.5) * step * 0.4, y + (r() - 0.5) * step * 0.4);
          ctx.rotate((r() - 0.5) * 1.2);
          ctx.scale(size, size);
          ctx.globalAlpha = 0.45 + r() * 0.35;
          ctx.fill(mark);
          ctx.restore();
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
