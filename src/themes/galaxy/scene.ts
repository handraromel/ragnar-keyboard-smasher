import type { SceneTokens } from '../../game/palette';
import { band, glow, seeded } from '../scene-util';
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
    ctx.globalAlpha = 1;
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
      ctx.fillRect(x - s / 2, y - s / 2, s, s);
    }
    ctx.globalAlpha = 1;
  },
};
