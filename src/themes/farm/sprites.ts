/**
 * Mountain Farm art. Order = `farmTheme.characters`, then the peek-a-boo frame. The characters are
 * Noto Emoji (Apache-2.0, docs/assets.md); the frame is drawn here.
 */
import { svg } from '../art';
import apple from './art/apple.svg?raw';
import chicken from './art/chicken.svg?raw';
import cow from './art/cow.svg?raw';
import duck from './art/duck.svg?raw';
import pig from './art/pig.svg?raw';
import sheep from './art/sheep.svg?raw';
import sunflower from './art/sunflower.svg?raw';
import tractor from './art/tractor.svg?raw';

const petals = (count: number, turn: number, cy: number, ry: number, fill: string): string =>
  Array.from(
    { length: count },
    (_, i) =>
      `<ellipse cx="50" cy="${cy}" rx="7.5" ry="${ry}" transform="rotate(${((i + turn) * 360) / count} 50 50)" fill="${fill}" stroke="#e8890c" stroke-width="1"/>`,
  ).join('');

export const farmSprites: Readonly<Record<string, string>> = {
  cow,
  sheep,
  chicken,
  pig,
  tractor,
  sunflower,
  apple,
  duck,
  // Peek-a-boo frame: sunflower petals around the photo. The photo sits in the middle.
  frame: svg(
    petals(14, 0.5, 15, 14, '#ffab1f') +
      petals(14, 0, 16, 13, '#ffd83d') +
      `<circle cx="50" cy="50" r="33" fill="none" stroke="#7a4a22" stroke-width="8"/>` +
      `<circle cx="50" cy="50" r="33" fill="none" stroke="#b9813f" stroke-width="3" stroke-dasharray="1 5.9" stroke-linecap="round"/>`,
  ),
};
