import type { SceneTokens } from '../../game/palette';
import { band, glow, orb, seeded, sparklePath } from '../scene-util';
import type { Ctx2D, ThemePack } from '../theme';

const TWINKLES = 30;
// Normalized positions + phase/speed for the twinkling stars (built once, module-level).
const twinkle = (() => {
  const r = seeded(7);
  return Float32Array.from({ length: TWINKLES * 4 }, (_, i) =>
    i % 4 === 3 ? 0.6 + r() * 1.4 : r(),
  );
})();

/** Deep space: gradient, two nebula glows and a star field are static; ~30 stars twinkle. */
export const galaxyScene: ThemePack['scene'] = {
  buildStatic(ctx: Ctx2D, w: number, h: number, tokens: SceneTokens): void {
    const t = tokens.galaxy;
    band(ctx, 0, h, w, t.top, t.bottom);
    glow(ctx, w * 0.22, h * 0.3, Math.max(w, h) * 0.42, t.nebulaA, 0.32);
    glow(ctx, w * 0.8, h * 0.72, Math.max(w, h) * 0.46, t.nebulaB, 0.28);
    const r = seeded(11);
    ctx.fillStyle = t.star;
    const n = Math.round((w * h) / 9000);
    for (let i = 0; i < n; i++) {
      ctx.globalAlpha = 0.25 + r() * 0.5;
      const s = 1 + r() * 1.6;
      ctx.fillRect(r() * w, r() * h, s, s);
    }
    // A handful of bigger sparkles.
    ctx.globalAlpha = 0.7;
    ctx.beginPath();
    for (let i = 0; i < 18; i++) sparklePath(ctx, r() * w, r() * h, 4 + r() * 7);
    ctx.fill();
    ctx.globalAlpha = 1;
    // Far-away planets, one with a ring, kept near the edges and a little faded.
    const u = Math.min(w, h);
    ctx.globalAlpha = 0.85;
    orb(ctx, w * 0.09, h * 0.18, u * 0.055, t.nebulaA);
    orb(ctx, w * 0.9, h * 0.24, u * 0.075, '#ffb45e');
    ctx.strokeStyle = t.nebulaB;
    ctx.lineWidth = u * 0.014;
    ctx.beginPath();
    ctx.ellipse(w * 0.9, h * 0.24, u * 0.13, u * 0.032, -0.3, -0.25, Math.PI + 0.25);
    ctx.stroke();
    ctx.globalAlpha = 1;
    // A moon horizon with craters along the bottom.
    ctx.fillStyle = '#8c84c9';
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 1.22, w * 0.82, h * 0.32, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    band(ctx, h * 0.985, h, w, '#8c84c9', '#6f67ad');
    ctx.fillStyle = 'rgba(30,20,80,0.25)';
    for (let i = 0; i < 9; i++) {
      const x = ((i + 0.3 + r() * 0.4) / 9) * w;
      const dx = (x - w * 0.5) / (w * 0.82);
      const top = h * 1.22 - h * 0.32 * Math.sqrt(Math.max(0, 1 - dx * dx));
      const rx = u * (0.018 + r() * 0.025);
      ctx.beginPath();
      ctx.ellipse(x, top + u * 0.03 + r() * u * 0.02, rx, rx * 0.35, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  },
  drawBackground(): void {
    // The static layer is opaque: nothing to paint underneath.
  },
  drawAnimated(ctx, t, w, h, tokens, reduced): void {
    ctx.fillStyle = tokens.galaxy.star;
    for (let i = 0; i < TWINKLES; i++) {
      const x = (twinkle[i * 4] ?? 0) * w;
      const y = (twinkle[i * 4 + 1] ?? 0) * h;
      const phase = (twinkle[i * 4 + 2] ?? 0) * 6.283;
      const speed = twinkle[i * 4 + 3] ?? 1;
      const a = reduced ? 0.8 : 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(phase + (t / 700) * speed));
      ctx.globalAlpha = a;
      const s = 2 + a * 2.2;
      ctx.beginPath();
      sparklePath(ctx, x, y, s * 1.6);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  },
};
