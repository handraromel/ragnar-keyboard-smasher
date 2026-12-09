import { MOTION, ESC_HOLD_MS } from '../core/config.ts';
import { EASING_CSS } from './easing.ts';

/**
 * Colour-scheme token tables (§3.6): the one colour source. The canvas reads them from here and
 * `tokensCss()` renders the same table as CSS custom properties at build time (Vite plugin in
 * `vite.config.ts` → `src/styles/tokens.css`). No colour is written twice.
 */
export type SchemeId = 'bright' | 'pastel' | 'night';
export const SCHEME_IDS: readonly SchemeId[] = ['bright', 'pastel', 'night'];

/** Galaxy scene colours (§3.5). `edge` is the letter outline that must read on every backdrop. */
export interface GalaxyScene {
  readonly top: string;
  readonly bottom: string;
  readonly nebulaA: string;
  readonly nebulaB: string;
  readonly star: string;
  readonly edge: string;
}

export interface OceanScene {
  readonly skyTop: string;
  readonly skyBottom: string;
  readonly sea1: string;
  readonly sea2: string;
  readonly sea3: string;
  readonly sand: string;
  readonly sandDark: string;
  /** Sun by day, moon at night. */
  readonly sun: string;
  readonly edge: string;
  /** 0 by day; the stars' alpha at night. */
  readonly starAlpha: number;
}

export interface FarmScene {
  readonly skyTop: string;
  readonly skyBottom: string;
  readonly sun: string;
  readonly hill1: string;
  readonly hill2: string;
  readonly hill3: string;
  readonly grass: string;
  readonly fence: string;
  readonly cloud: string;
  readonly barn: string;
  readonly window: string;
  readonly edge: string;
  readonly starAlpha: number;
}

/** All scene colours for one scheme: Standard's own two, plus one block per themed scene. */
export interface SceneTokens {
  /** Standard scene: the background slowly cycles through these. */
  readonly bg: readonly [string, string, string];
  /** Colour of the static decoration drawn once per resize. */
  readonly dots: string;
  readonly galaxy: GalaxyScene;
  readonly ocean: OceanScene;
  readonly farm: FarmScene;
}

export interface SchemeTokens {
  readonly characters: readonly [string, string, string, string, string];
  readonly accent: string;
  readonly accentDark: string;
  readonly onAccent: string;
  /** Accent-coloured text on a plate (Settings button). */
  readonly link: string;
  readonly surface: string;
  readonly onSurface: string;
  readonly plate: string;
  readonly onPlate: string;
  /** White-ish outline around characters and letters. */
  readonly outline: string;
  readonly scene: SceneTokens;
}

export const SCHEMES: Readonly<Record<SchemeId, SchemeTokens>> = {
  bright: {
    characters: ['#ff4f6d', '#ffb703', '#2ec4b6', '#4361ee', '#9b5de5'],
    accent: '#d6244b',
    accentDark: '#9c1736',
    onAccent: '#ffffff',
    link: '#d6244b',
    surface: '#fff7e6',
    onSurface: '#2b2140',
    plate: '#ffffff',
    onPlate: '#2b2140',
    outline: '#ffffff',
    scene: {
      bg: ['#fff1c9', '#d9f3ee', '#e3e8ff'],
      dots: '#ffffff',
      galaxy: {
        top: '#1b1464',
        bottom: '#4a2c9a',
        nebulaA: '#ff5fa2',
        nebulaB: '#3ddbc9',
        star: '#ffffff',
        edge: '#ffffff',
      },
      ocean: {
        skyTop: '#6ec6ff',
        skyBottom: '#d4f1ff',
        sea1: '#1e9bd7',
        sea2: '#2bb5e8',
        sea3: '#5fd0f2',
        sand: '#f6d99b',
        sandDark: '#e5bd72',
        sun: '#ffd23f',
        edge: '#0a3d66',
        starAlpha: 0,
      },
      farm: {
        skyTop: '#7fd1ff',
        skyBottom: '#e6f7ff',
        sun: '#ffcf33',
        hill1: '#7bd36b',
        hill2: '#5cb85c',
        hill3: '#3f9b4a',
        grass: '#4caf50',
        fence: '#c58b4a',
        cloud: '#ffffff',
        barn: '#d64545',
        window: '#fff3b0',
        edge: '#3b2a1a',
        starAlpha: 0,
      },
    },
  },
  pastel: {
    characters: ['#ff9aa8', '#ffd98a', '#8fe0d6', '#8fa3ff', '#c9a4f5'],
    accent: '#c2305a',
    accentDark: '#8a1f40',
    onAccent: '#ffffff',
    link: '#c2305a',
    surface: '#fffaf3',
    onSurface: '#3a3050',
    plate: '#ffffff',
    onPlate: '#3a3050',
    outline: '#ffffff',
    scene: {
      bg: ['#fff6ee', '#eefaf6', '#f3f0ff'],
      dots: '#ffffff',
      galaxy: {
        top: '#5a4fbf',
        bottom: '#8f73d9',
        nebulaA: '#ffb3d1',
        nebulaB: '#a5efe6',
        star: '#ffffff',
        edge: '#ffffff',
      },
      ocean: {
        skyTop: '#bfe6ff',
        skyBottom: '#eef9ff',
        sea1: '#7fc8ec',
        sea2: '#9ad8f2',
        sea3: '#b8e6f7',
        sand: '#fbe8c0',
        sandDark: '#f0d6a0',
        sun: '#ffe58a',
        edge: '#0a3d66',
        starAlpha: 0,
      },
      farm: {
        skyTop: '#c6ebff',
        skyBottom: '#f4fbff',
        sun: '#ffe08a',
        hill1: '#b5e8a8',
        hill2: '#9bd98f',
        hill3: '#7cc274',
        grass: '#8fd183',
        fence: '#d9a96e',
        cloud: '#ffffff',
        barn: '#e58a8a',
        window: '#fff8d0',
        edge: '#3b2a1a',
        starAlpha: 0,
      },
    },
  },
  night: {
    characters: ['#ff6b8a', '#ffd166', '#3ddbc9', '#6c8cff', '#b88cff'],
    accent: '#6d3fe0',
    accentDark: '#4a25a8',
    onAccent: '#ffffff',
    link: '#ffb3c6',
    surface: '#151226',
    onSurface: '#f4f0ff',
    plate: '#2b2250',
    onPlate: '#f4f0ff',
    outline: '#f4f0ff',
    scene: {
      bg: ['#151226', '#101a30', '#1a1030'],
      dots: '#2b2250',
      galaxy: {
        top: '#07051a',
        bottom: '#1a0f3d',
        nebulaA: '#7b2f8f',
        nebulaB: '#1f5f8f',
        star: '#e8e4ff',
        edge: '#f4f0ff',
      },
      ocean: {
        skyTop: '#0b1a3a',
        skyBottom: '#1d3b6e',
        sea1: '#0f2f66',
        sea2: '#143a7a',
        sea3: '#1c4a8c',
        sand: '#6b5b73',
        sandDark: '#524466',
        sun: '#f4f0d0',
        edge: '#e0f4ff',
        starAlpha: 0.9,
      },
      farm: {
        skyTop: '#0d1b3d',
        skyBottom: '#2a3f73',
        sun: '#f4f0d0',
        hill1: '#1f4d3a',
        hill2: '#1a4232',
        hill3: '#143528',
        grass: '#2f7d4a',
        fence: '#6b4a2f',
        cloud: '#4a5c8a',
        barn: '#7a2f3a',
        window: '#ffd966',
        edge: '#f4e9d0',
        starAlpha: 0.9,
      },
    },
  },
};

export const DEFAULT_SCHEME: SchemeId = 'bright';

/** Always returns a colour: the index wraps, so a short table never yields `undefined`. */
export function characterColor(scheme: SchemeTokens, index: number): string {
  const n = scheme.characters.length;
  return scheme.characters[((index % n) + n) % n] ?? '#ffffff';
}

const kebab = (s: string): string => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

function schemeBlock(selector: string, t: SchemeTokens): string {
  const lines: string[] = [];
  t.characters.forEach((c, i) => lines.push(`--c${i + 1}: ${c};`));
  for (const key of [
    'accent',
    'accentDark',
    'onAccent',
    'link',
    'surface',
    'onSurface',
    'plate',
    'onPlate',
    'outline',
  ] as const) {
    lines.push(`--${kebab(key)}: ${t[key]};`);
  }
  return `${selector} {\n  ${lines.join('\n  ')}\n}\n`;
}

/** The generated stylesheet. Do not edit `src/styles/tokens.css` by hand. */
export function tokensCss(): string {
  const parts = [
    '/* GENERATED from src/game/palette.ts by the Vite plugin. Do not edit. */\n',
    `:root {\n  --motion-fast: ${MOTION.fast}ms;\n  --motion-base: ${MOTION.base}ms;\n  --motion-slow: ${MOTION.slow}ms;\n` +
      `  --ease-out: ${EASING_CSS.out};\n  --ease-spring: ${EASING_CSS.spring};\n  --ease-in-out: ${EASING_CSS.inOut};\n` +
      `  --esc-hold-ms: ${ESC_HOLD_MS}ms;\n}\n`,
    schemeBlock(`:root,\n:root[data-scheme='${DEFAULT_SCHEME}']`, SCHEMES[DEFAULT_SCHEME]),
  ];
  for (const id of SCHEME_IDS) {
    if (id !== DEFAULT_SCHEME) parts.push(schemeBlock(`:root[data-scheme='${id}']`, SCHEMES[id]));
  }
  return parts.join('\n');
}

/** WCAG relative luminance contrast, used by the palette unit test. */
export function contrastRatio(a: string, b: string): number {
  const lum = (hex: string): number => {
    const ch = [1, 3, 5].map((i) => {
      const v = parseInt(hex.slice(i, i + 2), 16) / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * (ch[0] ?? 0) + 0.7152 * (ch[1] ?? 0) + 0.0722 * (ch[2] ?? 0);
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
