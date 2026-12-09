import type { SceneTokens } from '../../game/palette';
import { band, glow, seeded } from '../scene-util';
import type { Ctx2D, ThemePack } from '../theme';

const HORIZON = 0.5; // sea starts here (fraction of the height)
const SHORE = 0.84; // sand starts here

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
    ctx.fillStyle = t.sun;
    ctx.beginPath();
    ctx.arc(sx, sy, h * 0.06, 0, Math.PI * 2);
    ctx.fill();
    band(ctx, h * HORIZON, h * SHORE, w, t.sea1, t.sea2);
    band(ctx, h * SHORE, h, w, t.sand, t.sandDark);
    // Shells and pebbles on the sand.
    for (let i = 0; i < 9; i++) {
      const x = r() * w;
      const y = h * SHORE + h * (1 - SHORE) * (0.25 + r() * 0.65);
      ctx.fillStyle = i % 2 === 0 ? '#ffffff' : t.sea3;
      ctx.globalAlpha = 0.8;
      ctx.beginPath();
      ctx.ellipse(x, y, 6 + r() * 5, 3.5 + r() * 2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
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
    ctx.moveTo(bx, by - s * 2);
    ctx.lineTo(bx + s * 1.1, by - s * 0.2);
    ctx.lineTo(bx, by - s * 0.2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = o.sea1;
    ctx.beginPath();
    ctx.moveTo(bx - s * 1.2, by - s * 0.1);
    ctx.lineTo(bx + s * 1.3, by - s * 0.1);
    ctx.lineTo(bx + s * 0.9, by + s * 0.45);
    ctx.lineTo(bx - s * 0.8, by + s * 0.45);
    ctx.closePath();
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
    ctx.fillRect(0, bottom - 1, w, 3);
    ctx.globalAlpha = 1;
  },
};
