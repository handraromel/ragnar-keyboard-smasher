/**
 * Galaxy art. Order = `galaxyTheme.characters`, then the peek-a-boo frame. The characters are
 * Noto Emoji (Apache-2.0, docs/assets.md); the frame is drawn here.
 */
import { svg } from '../art';
import alien from './art/alien.svg?raw';
import comet from './art/comet.svg?raw';
import moon from './art/moon.svg?raw';
import planet from './art/planet.svg?raw';
import ringed from './art/ringed.svg?raw';
import rocket from './art/rocket.svg?raw';
import star from './art/star.svg?raw';

export const galaxySprites: Readonly<Record<string, string>> = {
  planet,
  ringed,
  star,
  moon,
  rocket,
  comet,
  alien,
  // Peek-a-boo frame: an astronaut-helmet ring with a visor glint. The photo sits in the middle.
  frame: svg(
    `<defs><linearGradient id="m" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/>` +
      `<stop offset=".55" stop-color="#c9d4ff"/><stop offset="1" stop-color="#7f8bd1"/></linearGradient></defs>` +
      `<circle cx="50" cy="50" r="39" fill="none" stroke="#3b3f8f" stroke-width="18"/>` +
      `<circle cx="50" cy="50" r="39" fill="none" stroke="url(#m)" stroke-width="14"/>` +
      `<path d="M19 36 A34 34 0 0 1 46 16" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"/>` +
      [0, 1, 2, 3, 4, 5]
        .map((i) => {
          const a = (i / 6) * Math.PI * 2;
          const x = (50 + 39 * Math.cos(a)).toFixed(1);
          const y = (50 + 39 * Math.sin(a)).toFixed(1);
          return `<circle cx="${x}" cy="${y}" r="3" fill="${i % 2 === 0 ? '#ff5f8f' : '#35dcc5'}" stroke="#fff" stroke-width="1"/>`;
        })
        .join(''),
  ),
};
