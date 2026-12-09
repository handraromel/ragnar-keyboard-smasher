import type { Ctx2D } from '../themes/theme';
import type { SceneTokens } from '../game/palette';
import type { ThemePack } from '../themes/theme';

export interface Layer {
  readonly canvas: CanvasImageSource;
  readonly ctx: Ctx2D;
}

/**
 * Pre-renders a theme's static scene layers to an offscreen canvas (§6.7). Rebuilt only when the
 * size, DPR, theme or scheme changes (or after a lost canvas context); per frame it is one
 * `drawImage`. The canvas factory is injected so the cache logic is testable without a DOM.
 */
export class SceneCache {
  #layer: Layer | null = null;
  #key = '';
  #builds = 0;
  readonly #create: (w: number, h: number) => Layer;

  constructor(create: (w: number, h: number) => Layer) {
    this.#create = create;
  }

  /** How many times a layer was actually rebuilt (tests, perf notes). */
  get builds(): number {
    return this.#builds;
  }

  get(
    theme: ThemePack,
    schemeKey: string,
    tokens: SceneTokens,
    w: number,
    h: number,
    dpr: number,
  ): CanvasImageSource {
    const key = `${theme.id}|${schemeKey}|${w}x${h}@${dpr}`;
    if (this.#layer === null || key !== this.#key) {
      const layer = this.#create(
        Math.max(1, Math.round(w * dpr)),
        Math.max(1, Math.round(h * dpr)),
      );
      layer.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      theme.scene.buildStatic(layer.ctx, w, h, tokens);
      this.#layer = layer;
      this.#key = key;
      this.#builds++;
    }
    return this.#layer.canvas;
  }

  invalidate(): void {
    this.#layer = null;
    this.#key = '';
  }
}

export function createDomLayer(w: number, h: number): Layer {
  if (typeof OffscreenCanvas === 'function') {
    const canvas = new OffscreenCanvas(w, h);
    const ctx = canvas.getContext('2d');
    if (ctx === null) throw new Error('Could not create an offscreen 2D context');
    return { canvas, ctx };
  }
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx === null) throw new Error('Could not create a 2D context');
  return { canvas, ctx };
}
