import { SCENE_CYCLE_MS } from '../core/config';
import type { SceneTokens } from '../game/palette';
import type { BackgroundSource } from '../themes/theme';

const STEPS_PER_SEGMENT = 64;

function rgb(hex: string): [number, number, number] {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
}

/**
 * The cycling background as a table of ready-made CSS colour strings, built once per scheme, so
 * the per-frame lookup allocates nothing (a fresh `rgb(...)` string every frame would).
 */
export function buildBackgroundTable(tokens: SceneTokens): readonly string[] {
  const table: string[] = [];
  const n = tokens.bg.length;
  for (let seg = 0; seg < n; seg++) {
    const from = rgb(tokens.bg[seg]!);
    const to = rgb(tokens.bg[(seg + 1) % n]!);
    for (let i = 0; i < STEPS_PER_SEGMENT; i++) {
      const k = i / STEPS_PER_SEGMENT;
      const c = from.map((v, j) => Math.round(v + ((to[j] ?? v) - v) * k));
      table.push(`rgb(${c[0]},${c[1]},${c[2]})`);
    }
  }
  return table;
}

export function createBackgroundSource(
  tokens: SceneTokens,
  reducedMotion: () => boolean,
): BackgroundSource {
  const table = buildBackgroundTable(tokens);
  return {
    tokens,
    get reducedMotion() {
      return reducedMotion();
    },
    colorAt(t: number): string {
      if (reducedMotion()) return table[0]!; // no scene motion (§3.7.5)
      const phase = (t % SCENE_CYCLE_MS) / SCENE_CYCLE_MS;
      return table[Math.floor(phase * table.length) % table.length]!;
    },
  };
}
