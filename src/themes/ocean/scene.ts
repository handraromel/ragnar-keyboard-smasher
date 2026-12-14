import type { SceneTokens } from '../../game/palette';
import { band, cloudPath, glow, orb, seeded, softStar } from '../scene-util';
import type { Ctx2D, ThemePack } from '../theme';

const HORIZON = 0.5; // sea starts here (fraction of the height)
const SHORE = 0.84; // sand starts here

/** A leaning palm tree with its foot at (x, y). */
function palm(ctx: Ctx2D, x: number, y: number, s: number): void {
  const tx = x + s * 0.35;
  const ty = y - s * 1.9;
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#a8703c';
  ctx.lineWidth = s * 0.2;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(x - s * 0.05, y - s * 1.1, tx, ty);
  ctx.stroke();
  const leaves = [
    [-1, 0.15, '#2f9e57'],
    [1, 0.2, '#2f9e57'],
    [-0.75, -0.5, '#46c46b'],
    [0.8, -0.45, '#46c46b'],
    [0.05, -0.75, '#5bd67d'],
  ] as const;
  for (const [dx, dy, color] of leaves) {
    const ex = tx + dx * s;
    const ey = ty + dy * s;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.quadraticCurveTo((tx + ex) / 2, Math.min(ty, ey) - s * 0.45, ex, ey + s * 0.2);
    ctx.quadraticCurveTo((tx + ex) / 2, Math.min(ty, ey) - s * 0.02, tx, ty);
    ctx.fill();
  }
  orb(ctx, tx - s * 0.1, ty + s * 0.12, s * 0.13, '#8a5a2b');
  orb(ctx, tx + s * 0.13, ty + s * 0.14, s * 0.13, '#8a5a2b');
}

/** Sky, sun/moon, sea and sand are static (shells included); waves and the sailboat move. */
export const oceanScene: ThemePack['scene'] = {
  buildStatic(ctx: Ctx2D, w: number, h: number, tokens: SceneTokens): void {
    const t = tokens.ocean;
    band(ctx, 0, h * HORIZON + 2, w, t.skyTop, t.skyBottom);
    const r = seeded(5);
    if (t.starAlpha > 0) {
      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha = t.starAlpha;
      for (let i = 0; i < 70; i++) ctx.fillRect(r() * w, r() * h * HORIZON * 0.9, 1.8, 1.8);
      ctx.globalAlpha = 1;
    }
    const sx = w * 0.82;
    const sy = h * 0.16;
    glow(ctx, sx, sy, h * 0.2, t.sun, t.starAlpha > 0 ? 0.35 : 0.6);
    orb(ctx, sx, sy, h * 0.06, t.sun);
    // Soft clouds.
    ctx.fillStyle = '#ffffff';
    ctx.globalAlpha = t.starAlpha > 0 ? 0.12 : 0.9;
    ctx.beginPath();
    cloudPath(ctx, w * 0.14, h * 0.17, h * 0.06);
    cloudPath(ctx, w * 0.46, h * 0.1, h * 0.042);
    cloudPath(ctx, w * 0.66, h * 0.26, h * 0.035);
    ctx.fill();
    ctx.globalAlpha = 1;
    band(ctx, h * HORIZON, h * SHORE, w, t.sea1, t.sea2);
    band(ctx, h * SHORE, h, w, t.sand, t.sandDark);
    // Sand speckles, shells and starfish.
    ctx.fillStyle = t.sandDark;
    for (let i = 0; i < w / 6; i++) {
      ctx.fillRect(r() * w, h * SHORE + r() * h * (1 - SHORE), 2.5, 2.5);
    }
    const u = Math.min(w, h);
    for (let i = 0; i < 9; i++) {
      const x = ((i + 0.2 + r() * 0.6) / 9) * w;
      const y = h * SHORE + h * (1 - SHORE) * (0.3 + r() * 0.55);
      const size = u * (0.012 + r() * 0.008);
      if (i % 3 === 0) {
        ctx.fillStyle = '#ff8a5c';
        softStar(ctx, x, y, size * 1.7, r() * 2);
      } else {
        ctx.fillStyle = i % 3 === 1 ? '#fff6ee' : '#ffb3c6';
        ctx.beginPath();
        ctx.arc(x, y + size * 0.5, size, Math.PI, 0);
        ctx.quadraticCurveTo(x, y + size * 1.3, x - size, y + size * 0.5);
        ctx.fill();
      }
    }
  },
  drawBackground(): void {
    // Opaque static layer.
  },
  drawAnimated(ctx, t, w, h, tokens, reduced): void {
    const o = tokens.ocean;
    const top = h * HORIZON;
    const bottom = h * SHORE;
    // Sailboat on the horizon, bobbing slowly.
    const bob = reduced ? 0 : Math.sin(t / 1400) * 4;
    const bx = w * 0.3 + (reduced ? 0 : Math.sin(t / 9000) * w * 0.03);
    const by = top - 2 + bob;
    const s = Math.max(14, h * 0.045);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(bx + s * 0.08, by - s * 2.1);
    ctx.quadraticCurveTo(bx + s * 1.25, by - s * 1.2, bx + s * 1.15, by - s * 0.25);
    ctx.lineTo(bx + s * 0.08, by - s * 0.25);
    ctx.fill();
    ctx.fillStyle = '#ff6f61';
    ctx.beginPath();
    ctx.moveTo(bx - s * 0.08, by - s * 1.8);
    ctx.quadraticCurveTo(bx - s * 0.9, by - s, bx - s * 0.95, by - s * 0.25);
    ctx.lineTo(bx - s * 0.08, by - s * 0.25);
    ctx.fill();
    ctx.fillRect(bx - s * 0.05, by - s * 2.25, s * 0.1, s * 2.2);
    ctx.beginPath();
    ctx.moveTo(bx - s * 1.3, by - s * 0.15);
    ctx.lineTo(bx + s * 1.4, by - s * 0.15);
    ctx.quadraticCurveTo(bx + s * 1.1, by + s * 0.6, bx + s * 0.6, by + s * 0.55);
    ctx.lineTo(bx - s * 0.6, by + s * 0.55);
    ctx.quadraticCurveTo(bx - s * 1.1, by + s * 0.5, bx - s * 1.3, by - s * 0.15);
    ctx.fill();
    // Three layered waves, each one path.
    const layers = [
      { c: o.sea2, y: top + (bottom - top) * 0.15, amp: 7, len: 260, speed: 0.00035 },
      { c: o.sea3, y: top + (bottom - top) * 0.5, amp: 10, len: 340, speed: -0.0005 },
      { c: o.sea1, y: top + (bottom - top) * 0.82, amp: 12, len: 420, speed: 0.0007 },
    ];
    const step = Math.max(12, w / 80);
    for (const l of layers) {
      ctx.fillStyle = l.c;
      ctx.globalAlpha = 0.75;
      ctx.beginPath();
      ctx.moveTo(0, bottom + 2);
      for (let x = 0; x <= w + step; x += step) {
        const k = reduced ? 0 : t * l.speed;
        ctx.lineTo(x, l.y + Math.sin((x / l.len) * 6.283 + k * 6.283) * l.amp);
      }
      ctx.lineTo(w, bottom + 2);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // A thin foam line at the shore.
    ctx.fillStyle = '#ffffff';
    ctx.globalAlpha = 0.55;
    ctx.beginPath();
    const foam = Math.max(16, w / 60);
    for (let x = 0; x <= w + foam; x += foam) {
      const k = reduced ? 1 : 1 + 0.25 * Math.sin(t / 600 + x);
      ctx.moveTo(x + foam * 0.65 * k, bottom);
      ctx.arc(x, bottom, foam * 0.65 * k, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.globalAlpha = 1;
    // In front of the waves, so it is drawn here rather than in the static layer.
    palm(ctx, w * 0.06, h * 0.93, Math.min(w, h) * 0.17);
  },
};
