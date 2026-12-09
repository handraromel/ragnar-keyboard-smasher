import type { Ctx2D } from './theme';

export { seeded } from '../core/rng';

/** Vertical two-stop gradient over a band (created once per build, never per frame). */
export function band(
  ctx: Ctx2D,
  y0: number,
  y1: number,
  w: number,
  top: string,
  bottom: string,
): void {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, top);
  g.addColorStop(1, bottom);
  ctx.fillStyle = g;
  ctx.fillRect(0, y0, w, y1 - y0);
}

/** A soft round glow (nebula, sun halo) as a radial gradient, built once. */
export function glow(
  ctx: Ctx2D,
  x: number,
  y: number,
  r: number,
  color: string,
  alpha: number,
): void {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalAlpha = alpha;
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  ctx.globalAlpha = 1;
}

/** Fills a rough cloud out of three circles. */
export function cloudPath(ctx: Ctx2D, x: number, y: number, s: number): void {
  ctx.moveTo(x - 1.1 * s, y);
  ctx.arc(x - 0.6 * s, y, 0.5 * s, Math.PI, 0);
  ctx.moveTo(x - 0.2 * s, y);
  ctx.arc(x, y - 0.1 * s, 0.62 * s, Math.PI, 0);
  ctx.moveTo(x + 0.6 * s, y);
  ctx.arc(x + 0.7 * s, y, 0.45 * s, Math.PI, 0);
  ctx.rect(x - 1.1 * s, y - 0.02 * s, 2.3 * s, 0.4 * s);
}
