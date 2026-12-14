/**
 * Helpers for the sprites drawn in this repo (docs/assets.md), in the same glossy style as the
 * bundled Noto Emoji art next to them: a 100×100 canvas, soft gradients, friendly faces.
 * `{{b}}` / `{{a}}` are the scheme tints (`sprite-atlas.ts`).
 */
const INK = '#3a2418';

/** Wraps markup in the shared 100×100 `<svg>`. */
export function svg(body: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100">${body}</svg>`;
}

/** Big glossy eyes, rosy cheeks and a smile centred at (cx, cy); `s` scales it. */
export function face(cx: number, cy: number, s = 1): string {
  const eye = (x: number): string =>
    `<ellipse cx="${x}" cy="${cy}" rx="${3.8 * s}" ry="${4.6 * s}" fill="${INK}"/>` +
    `<circle cx="${x + 1.3 * s}" cy="${cy - 1.8 * s}" r="${1.5 * s}" fill="#fff"/>`;
  const cheek = (x: number): string =>
    `<ellipse cx="${x}" cy="${cy + 7 * s}" rx="${4.5 * s}" ry="${3 * s}" fill="#ff4f7b" opacity=".45"/>`;
  return (
    cheek(cx - 13 * s) +
    cheek(cx + 13 * s) +
    eye(cx - 8 * s) +
    eye(cx + 8 * s) +
    `<path d="M${cx - 5 * s} ${cy + 7 * s} Q${cx} ${cy + 13 * s} ${cx + 5 * s} ${cy + 7 * s}" fill="none" stroke="${INK}" stroke-width="${2.6 * s}" stroke-linecap="round"/>`
  );
}

/** A star path with rounded tips and valleys around (cx, cy). */
export function softStarPath(cx: number, cy: number, outer: number, inner: number): string {
  const point = (i: number): [number, number] => {
    const r = i % 2 === 0 ? outer : inner;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  };
  const mix = (a: [number, number], b: [number, number], k: number): string =>
    `${(a[0] + (b[0] - a[0]) * k).toFixed(1)} ${(a[1] + (b[1] - a[1]) * k).toFixed(1)}`;
  let d = '';
  for (let i = 0; i < 10; i++) {
    const prev = point((i + 9) % 10);
    const here = point(i);
    const next = point((i + 1) % 10);
    const k = i % 2 === 0 ? 0.3 : 0.15;
    d += `${i === 0 ? 'M' : 'L'}${mix(here, prev, k)} Q${mix(here, here, 0)} ${mix(here, next, k)} `;
  }
  return `${d}Z`;
}
