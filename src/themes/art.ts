/**
 * Tiny helpers for the original SVG art (docs/assets.md): a 100×100 canvas, thick rounded dark
 * outlines, flat fills, friendly faces. `{{b}}` / `{{a}}` are the scheme tints (`sprite-atlas.ts`).
 */
export const INK = '#2b2140';
export const OUTLINE = `stroke="${INK}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"`;

/** Wraps markup in the shared 100×100 `<svg>`. */
export function svg(body: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100">${body}</svg>`;
}

/** Two eyes with a glint and a small smile centred at (cx, cy); `s` scales it. */
export function face(cx: number, cy: number, s = 1): string {
  const ex = 7 * s;
  const r = 3.4 * s;
  const eye = (x: number): string =>
    `<circle cx="${x}" cy="${cy}" r="${r}" fill="${INK}"/><circle cx="${x + r * 0.35}" cy="${cy - r * 0.4}" r="${r * 0.35}" fill="#fff"/>`;
  const sx = 6 * s;
  const sy = cy + 6 * s;
  return (
    eye(cx - ex) +
    eye(cx + ex) +
    `<path d="M${cx - sx} ${sy} Q${cx} ${sy + 7 * s} ${cx + sx} ${sy}" fill="none" stroke="${INK}" stroke-width="${2.6 * s}" stroke-linecap="round"/>`
  );
}

/** A filled, outlined shape. */
export function shape(d: string, fill: string, extra = ''): string {
  return `<path d="${d}" fill="${fill}" ${OUTLINE} ${extra}/>`;
}

export function circle(cx: number, cy: number, r: number, fill: string): string {
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" ${OUTLINE}/>`;
}

export function ellipse(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  fill: string,
  rot = 0,
): string {
  const t = rot === 0 ? '' : ` transform="rotate(${rot} ${cx} ${cy})"`;
  return `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}" ${OUTLINE}${t}/>`;
}

/** An outline-free dot or blob (cheeks, spots). */
export function dot(cx: number, cy: number, r: number, fill: string, opacity = 1): string {
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" opacity="${opacity}"/>`;
}

/** A regular star polygon path around (cx, cy). */
export function starPath(cx: number, cy: number, outer: number, inner: number, points = 5): string {
  let d = '';
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = -Math.PI / 2 + (i * Math.PI) / points;
    d += `${i === 0 ? 'M' : 'L'}${(cx + r * Math.cos(a)).toFixed(1)} ${(cy + r * Math.sin(a)).toFixed(1)} `;
  }
  return `${d}Z`;
}
