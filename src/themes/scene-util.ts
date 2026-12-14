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
  g.addColorStop(1, `${color}00`); // same hue, clear: fading to black would turn grey
  ctx.globalAlpha = alpha;
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  ctx.globalAlpha = 1;
}

/** Adds a puffy cloud (flat-ish rounded bottom) to the current path. */
export function cloudPath(ctx: Ctx2D, x: number, y: number, s: number): void {
  for (const [dx, dy, r] of [
    [-0.85, 0.05, 0.42],
    [-0.3, -0.25, 0.62],
    [0.4, -0.15, 0.55],
    [0.95, 0.08, 0.39],
  ] as const) {
    ctx.moveTo(x + (dx + r) * s, y + dy * s);
    ctx.arc(x + dx * s, y + dy * s, r * s, 0, Math.PI * 2);
  }
  ctx.roundRect(x - 1.15 * s, y, 2.35 * s, 0.47 * s, 0.23 * s);
}

/** A lit ball: its colour, a highlight at the top left and a shaded rim. */
export function orb(ctx: Ctx2D, x: number, y: number, r: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  const g = ctx.createRadialGradient(x - r * 0.4, y - r * 0.45, 0, x, y, r * 1.1);
  g.addColorStop(0, 'rgba(255,255,255,0.55)');
  g.addColorStop(0.5, 'rgba(255,255,255,0)');
  g.addColorStop(1, 'rgba(10,0,40,0.3)');
  ctx.fillStyle = g;
  ctx.fill();
}

/** Adds a four-point sparkle of radius `s` to the current path. */
export function sparklePath(ctx: Ctx2D, x: number, y: number, s: number): void {
  ctx.moveTo(x, y - s);
  ctx.quadraticCurveTo(x, y, x + s, y);
  ctx.quadraticCurveTo(x, y, x, y + s);
  ctx.quadraticCurveTo(x, y, x - s, y);
  ctx.quadraticCurveTo(x, y, x, y - s);
}

/** Fills a chubby five-point star (a little starfish). */
export function softStar(ctx: Ctx2D, x: number, y: number, r: number, turn: number): void {
  ctx.beginPath();
  for (let i = 0; i <= 5; i++) {
    const a = turn + (i / 5) * Math.PI * 2;
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else {
      const m = a - Math.PI / 5;
      ctx.quadraticCurveTo(x + Math.cos(m) * r * 0.25, y + Math.sin(m) * r * 0.25, px, py);
    }
  }
  ctx.fill();
}
