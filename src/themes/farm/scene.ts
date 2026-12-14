import type { SceneTokens } from '../../game/palette';
import { band, cloudPath, glow, seeded } from '../scene-util';
import type { Ctx2D, ThemePack } from '../theme';

const GRASS_TUFTS = 24;
const PETALS = ['#ff6f91', '#ffffff', '#ffd23f', '#b58cff'];

/** A round fluffy tree with apples, standing on (x, y). */
function tree(ctx: Ctx2D, x: number, y: number, s: number, leaf: string): void {
  ctx.fillStyle = '#8a5a34';
  ctx.fillRect(x - s * 0.12, y - s * 0.9, s * 0.24, s * 0.95);
  ctx.fillStyle = leaf;
  ctx.beginPath();
  for (const [dx, dy, r] of [
    [-0.45, -1.1, 0.48],
    [0.45, -1.1, 0.48],
    [0, -1.55, 0.6],
    [0, -1.05, 0.55],
  ] as const) {
    ctx.moveTo(x + (dx + r) * s, y + dy * s);
    ctx.arc(x + dx * s, y + dy * s, r * s, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.beginPath();
  ctx.arc(x - s * 0.18, y - s * 1.7, s * 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ff5d5d';
  for (const [dx, dy] of [
    [-0.55, -1.15],
    [0.25, -1.65],
    [0.5, -0.95],
  ] as const) {
    ctx.beginPath();
    ctx.arc(x + dx * s, y + dy * s, s * 0.09, 0, Math.PI * 2);
    ctx.fill();
  }
}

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
  const g = ctx.createLinearGradient(0, base - amp, 0, base + amp * 2);
  g.addColorStop(0, 'rgba(255,255,220,0.28)');
  g.addColorStop(1, 'rgba(255,255,220,0)');
  ctx.fillStyle = g;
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
    const u = Math.min(w, h);
    hill(ctx, w, h * 0.62, h * 0.08, 2.1, t.hill2);
    tree(ctx, w * 0.07, h * 0.6, u * 0.085, t.hill3);
    tree(ctx, w * 0.16, h * 0.57, u * 0.055, t.hill3);
    tree(ctx, w * 0.93, h * 0.68, u * 0.075, t.hill3);
    // Barn on the middle hill (lit windows at night).
    const bw = Math.max(70, w * 0.09);
    const bx = w * 0.72;
    const by = h * 0.62;
    ctx.fillStyle = t.barn;
    ctx.fillRect(bx, by - bw * 0.7, bw, bw * 0.75);
    ctx.beginPath();
    ctx.moveTo(bx - bw * 0.1, by - bw * 0.68);
    ctx.lineTo(bx + bw * 0.14, by - bw * 0.98);
    ctx.lineTo(bx + bw * 0.5, by - bw * 1.14);
    ctx.lineTo(bx + bw * 0.86, by - bw * 0.98);
    ctx.lineTo(bx + bw * 1.1, by - bw * 0.68);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#fff6e8';
    ctx.lineWidth = bw * 0.055;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();
    // Big door with a cross brace, and two lit windows.
    ctx.lineWidth = bw * 0.035;
    ctx.beginPath();
    ctx.rect(bx + bw * 0.32, by - bw * 0.4, bw * 0.36, bw * 0.45);
    ctx.moveTo(bx + bw * 0.32, by - bw * 0.4);
    ctx.lineTo(bx + bw * 0.68, by + bw * 0.05);
    ctx.moveTo(bx + bw * 0.68, by - bw * 0.4);
    ctx.lineTo(bx + bw * 0.32, by + bw * 0.05);
    ctx.stroke();
    ctx.fillStyle = t.window;
    ctx.beginPath();
    ctx.arc(bx + bw * 0.5, by - bw * 0.77, bw * 0.13, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    hill(ctx, w, h * 0.74, h * 0.06, 4.2, t.hill3);
    // Grass floor and a wooden fence.
    ctx.fillStyle = t.grass;
    ctx.fillRect(0, h * 0.86, w, h * 0.14);
    ctx.fillStyle = t.fence;
    const fy = h * 0.8;
    ctx.fillRect(0, fy + h * 0.02, w, h * 0.012);
    ctx.fillRect(0, fy + h * 0.055, w, h * 0.012);
    const post = Math.max(10, w / 90);
    for (let x = post; x < w; x += post * 5) {
      ctx.beginPath();
      ctx.roundRect(x, fy - h * 0.005, post, h * 0.095, [post / 2, post / 2, 0, 0]);
      ctx.fill();
    }
    // Flowers in the grass.
    const f = seeded(21);
    const fr = Math.max(4, u * 0.008);
    const n = Math.round(w / 55);
    for (let i = 0; i < n; i++) {
      const x = ((i + f()) / n) * w;
      const y = h * (0.9 + f() * 0.085);
      ctx.fillStyle = PETALS[Math.floor(f() * PETALS.length)] ?? '#ffffff';
      ctx.globalAlpha = t.starAlpha > 0 ? 0.55 : 1;
      ctx.beginPath();
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2;
        const px = x + Math.cos(a) * fr;
        const py = y + Math.sin(a) * fr;
        ctx.moveTo(px + fr * 0.75, py);
        ctx.arc(px, py, fr * 0.75, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.fillStyle = '#ff9f1c';
      ctx.beginPath();
      ctx.arc(x, y, fr * 0.65, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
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
      ctx.strokeStyle = f.sun;
      ctx.lineWidth = sr * 0.28;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = spin + (i * Math.PI) / 5;
        ctx.moveTo(sx + Math.cos(a) * sr * 1.4, sy + Math.sin(a) * sr * 1.4);
        ctx.lineTo(sx + Math.cos(a) * sr * 1.8, sy + Math.sin(a) * sr * 1.8);
      }
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
    if (!night) {
      // A sleepy smiling sun.
      ctx.strokeStyle = '#a5610f';
      ctx.lineWidth = sr * 0.09;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (const side of [-1, 1]) {
        ctx.moveTo(sx + side * sr * 0.52, sy - sr * 0.08);
        ctx.arc(sx + side * sr * 0.35, sy - sr * 0.08, sr * 0.17, Math.PI, 0);
      }
      ctx.moveTo(sx + sr * 0.34, sy + sr * 0.2);
      ctx.arc(sx, sy + sr * 0.2, sr * 0.34, 0, Math.PI);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,110,80,0.45)';
      ctx.beginPath();
      ctx.arc(sx - sr * 0.6, sy + sr * 0.22, sr * 0.15, 0, Math.PI * 2);
      ctx.arc(sx + sr * 0.6, sy + sr * 0.22, sr * 0.15, 0, Math.PI * 2);
      ctx.fill();
    }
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
    // Grass tufts along the floor, one path, swaying.
    ctx.fillStyle = f.hill3;
    ctx.beginPath();
    const base = h * 0.875;
    const bh = h * 0.028;
    for (let i = 0; i < GRASS_TUFTS; i++) {
      const x = ((i + 0.5) / GRASS_TUFTS) * w;
      const sway = reduced ? 0 : Math.sin(t / 700 + i * 0.7) * bh * 0.3;
      ctx.moveTo(x - bh * 0.7, base);
      ctx.quadraticCurveTo(x - bh * 0.6, base - bh * 0.6, x - bh * 0.75 + sway, base - bh);
      ctx.quadraticCurveTo(x - bh * 0.2, base - bh * 0.7, x - bh * 0.1, base - bh * 0.4);
      ctx.quadraticCurveTo(x, base - bh, x + sway, base - bh * 1.5);
      ctx.quadraticCurveTo(x + bh * 0.2, base - bh, x + bh * 0.15, base - bh * 0.4);
      ctx.quadraticCurveTo(x + bh * 0.3, base - bh * 0.8, x + bh * 0.75 + sway, base - bh);
      ctx.quadraticCurveTo(x + bh * 0.6, base - bh * 0.5, x + bh * 0.7, base);
    }
    ctx.fill();
  },
};
