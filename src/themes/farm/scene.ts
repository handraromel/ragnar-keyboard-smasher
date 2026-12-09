import type { SceneTokens } from '../../game/palette';
import { band, cloudPath, glow, seeded } from '../scene-util';
import type { Ctx2D, ThemePack } from '../theme';

const GRASS_BLADES = 46;

function hill(
  ctx: Ctx2D,
  w: number,
  base: number,
  amp: number,
  phase: number,
  color: string,
): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, base + amp);
  const step = Math.max(16, w / 60);
  for (let x = 0; x <= w + step; x += step) {
    ctx.lineTo(x, base - Math.sin((x / w) * 3.1 + phase) * amp);
  }
  ctx.lineTo(w, base + amp * 2 + 400);
  ctx.lineTo(0, base + amp * 2 + 400);
  ctx.closePath();
  ctx.fill();
}

/** Sky, three hills, a barn and the fence are static; sun rays, clouds and grass move. */
export const farmScene: ThemePack['scene'] = {
  buildStatic(ctx: Ctx2D, w: number, h: number, tokens: SceneTokens): void {
    const t = tokens.farm;
    band(ctx, 0, h, w, t.skyTop, t.skyBottom);
    const r = seeded(3);
    if (t.starAlpha > 0) {
      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha = t.starAlpha;
      for (let i = 0; i < 80; i++) ctx.fillRect(r() * w, r() * h * 0.5, 1.8, 1.8);
      ctx.globalAlpha = 1;
    }
    glow(ctx, w * 0.16, h * 0.2, h * 0.24, t.sun, t.starAlpha > 0 ? 0.3 : 0.5);
    hill(ctx, w, h * 0.5, h * 0.1, 0.4, t.hill1);
    hill(ctx, w, h * 0.62, h * 0.08, 2.1, t.hill2);
    // Barn on the middle hill (lit windows at night).
    const bw = Math.max(70, w * 0.09);
    const bx = w * 0.72;
    const by = h * 0.62;
    ctx.fillStyle = t.barn;
    ctx.fillRect(bx, by - bw * 0.7, bw, bw * 0.7);
    ctx.beginPath();
    ctx.moveTo(bx - bw * 0.08, by - bw * 0.7);
    ctx.lineTo(bx + bw * 0.5, by - bw * 1.1);
    ctx.lineTo(bx + bw * 1.08, by - bw * 0.7);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = t.window;
    ctx.fillRect(bx + bw * 0.18, by - bw * 0.55, bw * 0.2, bw * 0.22);
    ctx.fillRect(bx + bw * 0.62, by - bw * 0.55, bw * 0.2, bw * 0.22);
    hill(ctx, w, h * 0.74, h * 0.06, 4.2, t.hill3);
    // Grass floor and a wooden fence.
    ctx.fillStyle = t.grass;
    ctx.fillRect(0, h * 0.86, w, h * 0.14);
    ctx.fillStyle = t.fence;
    const fy = h * 0.8;
    ctx.fillRect(0, fy + h * 0.02, w, h * 0.012);
    ctx.fillRect(0, fy + h * 0.055, w, h * 0.012);
    const post = Math.max(10, w / 90);
    for (let x = post; x < w; x += post * 5) ctx.fillRect(x, fy - h * 0.005, post, h * 0.095);
  },
  drawBackground(): void {
    // Opaque static layer.
  },
  drawAnimated(ctx, t, w, h, tokens, reduced): void {
    const f = tokens.farm;
    // Sun (or moon) with slowly turning rays.
    const sx = w * 0.16;
    const sy = h * 0.2;
    const sr = h * 0.055;
    const night = f.starAlpha > 0;
    ctx.fillStyle = f.sun;
    if (!night) {
      const spin = reduced ? 0 : t / 6000;
      ctx.beginPath();
      for (let i = 0; i < 12; i++) {
        const a = spin + (i * Math.PI) / 6;
        const a2 = a + 0.14;
        ctx.moveTo(sx + Math.cos(a) * sr * 1.25, sy + Math.sin(a) * sr * 1.25);
        ctx.lineTo(sx + Math.cos(a - 0.07) * sr * 1.9, sy + Math.sin(a - 0.07) * sr * 1.9);
        ctx.lineTo(sx + Math.cos(a2) * sr * 1.25, sy + Math.sin(a2) * sr * 1.25);
      }
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
    // Clouds drifting right, wrapping.
    ctx.fillStyle = f.cloud;
    ctx.globalAlpha = night ? 0.5 : 0.95;
    ctx.beginPath();
    for (let i = 0; i < 3; i++) {
      const s = h * (0.05 + i * 0.012);
      const span = w + s * 6;
      const drift = reduced ? 0 : t * (0.012 + i * 0.006);
      const x = ((w * (0.2 + i * 0.33) + drift) % span) - s * 3;
      cloudPath(ctx, x, h * (0.12 + i * 0.07), s);
    }
    ctx.fill();
    ctx.globalAlpha = 1;
    // Grass blades along the floor, one path, swaying.
    ctx.strokeStyle = f.hill3;
    ctx.lineWidth = Math.max(3, w / 300);
    ctx.lineCap = 'round';
    ctx.beginPath();
    const base = h * 0.86;
    const bh = h * 0.05;
    for (let i = 0; i < GRASS_BLADES; i++) {
      const x = ((i + 0.5) / GRASS_BLADES) * w;
      const sway = reduced ? 0 : Math.sin(t / 700 + i * 0.7) * bh * 0.35;
      ctx.moveTo(x, base + bh * 0.9);
      ctx.quadraticCurveTo(
        x + sway * 0.4,
        base + bh * 0.3,
        x + sway,
        base - bh * (0.4 + (i % 3) * 0.2),
      );
    }
    ctx.stroke();
  },
};
