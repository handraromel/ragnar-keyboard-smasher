/**
 * Ocean & Beach art. Order = `oceanTheme.characters`, then the peek-a-boo frame. Most characters
 * are Noto Emoji (Apache-2.0, docs/assets.md); the starfish, beach ball and frame are drawn here.
 */
import { face, softStarPath, svg } from '../art';
import crab from './art/crab.svg?raw';
import fish from './art/fish.svg?raw';
import jellyfish from './art/jellyfish.svg?raw';
import shell from './art/shell.svg?raw';
import turtle from './art/turtle.svg?raw';
import whale from './art/whale.svg?raw';

const starfish = svg(
  `<defs><radialGradient id="s" cx=".4" cy=".35" r=".75"><stop offset="0" stop-color="#ffd36b"/>` +
    `<stop offset=".6" stop-color="#ff9a3d"/><stop offset="1" stop-color="#f4642f"/></radialGradient></defs>` +
    `<path d="${softStarPath(50, 53, 50, 25)}" fill="url(#s)"/>` +
    [
      [50, 16],
      [50, 26],
      [18, 43],
      [28, 46],
      [82, 43],
      [72, 46],
      [31, 82],
      [36, 74],
      [69, 82],
      [64, 74],
    ]
      .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.6" fill="#ffe3a6"/>`)
      .join('') +
    face(50, 51, 1),
);

// A beach ball: white with three tinted wedges and a soft shade.
const ball = svg(
  `<defs><radialGradient id="v" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".55"/>` +
    `<stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#1a1040" stop-opacity=".3"/></radialGradient></defs>` +
    `<circle cx="50" cy="50" r="45" fill="#fff"/>` +
    `<path d="M50 30 C62 18 66 9 70 9.5 A45 45 0 0 1 93 39 C80 30 65 27 50 30Z" fill="{{b}}"/>` +
    `<path d="M50 30 C78 36 90 55 88 74 A45 45 0 0 1 58 94 C70 75 68 48 50 30Z" fill="{{a}}"/>` +
    `<path d="M50 30 C28 38 16 56 14 77 A45 45 0 0 1 7 38 C18 28 34 25 50 30Z" fill="#ffc531"/>` +
    `<circle cx="50" cy="50" r="45" fill="url(#v)"/>` +
    `<circle cx="50" cy="30" r="6" fill="#fff" stroke="#d8d3ea" stroke-width="2"/>` +
    `<ellipse cx="32" cy="24" rx="9" ry="6" fill="#fff" opacity=".75" transform="rotate(-35 32 24)"/>`,
);

export const oceanSprites: Readonly<Record<string, string>> = {
  fish,
  crab,
  starfish,
  shell,
  jellyfish,
  whale,
  ball,
  turtle,
  // Peek-a-boo frame: a lifebuoy. The photo sits in the middle.
  frame: svg(
    `<circle cx="50" cy="50" r="39" fill="none" stroke="#b9324a" stroke-width="18"/>` +
      `<circle cx="50" cy="50" r="39" fill="none" stroke="#fff" stroke-width="15"/>` +
      `<circle cx="50" cy="50" r="39" fill="none" stroke="#ff4d63" stroke-width="15" stroke-dasharray="30.63 30.63" stroke-dashoffset="15.3"/>` +
      `<path d="M16 37 A36 36 0 0 1 45 14" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" opacity=".85"/>` +
      `<circle cx="50" cy="50" r="47.5" fill="none" stroke="#ffd58a" stroke-width="2.2" stroke-dasharray="7 4" stroke-linecap="round"/>`,
  ),
};
