import { reportError } from '../core/errors';
import type { SchemeTokens } from '../game/palette';
import type { ThemeArt } from './theme';

/** The part of `ImageBitmap` the atlas needs; tests supply a fake. */
export interface BitmapLike {
  readonly width: number;
  readonly height: number;
  close(): void;
}

/** SVG markup → bitmap of `px` × `px`. The browser one goes through `<img>` (scripts never run). */
export type Rasterizer = (svg: string, px: number) => Promise<BitmapLike>;

/** Replaces the two tint placeholders (`{{b}}` body, `{{a}}` accent) of one sprite. */
export function tintSvg(svg: string, body: string, accent: string): string {
  return svg.replaceAll('{{b}}', body).replaceAll('{{a}}', accent);
}

/**
 * The tints for sprite number `index` of a theme under a scheme: each character keeps one body
 * colour from the scheme (so a cow is always the same cow), the accent is two steps along.
 */
export function tintFor(scheme: SchemeTokens, index: number): { body: string; accent: string } {
  const n = scheme.characters.length;
  return {
    body: scheme.characters[index % n] ?? '#ffffff',
    accent: scheme.characters[(index + 2) % n] ?? '#ffffff',
  };
}

/**
 * A theme's rasterized sprites (§6.11): one `ImageBitmap` per sprite, for ONE scheme, built when
 * the theme (or scheme) becomes active and `close()`d after the next one has taken over, so only
 * one theme's art is in memory during play. `bytes` is the decoded size (the §10 atlas budget).
 */
export class SpriteAtlas {
  readonly #bitmaps: ReadonlyMap<string, BitmapLike>;
  #closed = false;
  readonly px: number;

  private constructor(bitmaps: ReadonlyMap<string, BitmapLike>, px: number) {
    this.#bitmaps = bitmaps;
    this.px = px;
  }

  /**
   * Rasterizes every sprite in parallel. If any one fails, the ones already made are closed and
   * the error is thrown, so a half-built atlas never leaks and never gets used.
   */
  static async build(
    art: ThemeArt,
    scheme: SchemeTokens,
    px: number,
    rasterize: Rasterizer,
  ): Promise<SpriteAtlas> {
    const ids = Object.keys(art.sprites);
    const settled = await Promise.allSettled(
      ids.map((id, i) => {
        const { body, accent } = tintFor(scheme, i);
        return rasterize(tintSvg(art.sprites[id] ?? '', body, accent), px);
      }),
    );
    const failed = settled.find((r) => r.status === 'rejected');
    if (failed !== undefined) {
      for (const r of settled) if (r.status === 'fulfilled') r.value.close();
      throw failed.reason;
    }
    const map = new Map<string, BitmapLike>();
    settled.forEach((r, i) => {
      if (r.status === 'fulfilled') map.set(ids[i] ?? '', r.value);
    });
    return new SpriteAtlas(map, px);
  }

  get(id: string): BitmapLike | undefined {
    return this.#closed ? undefined : this.#bitmaps.get(id);
  }

  get size(): number {
    return this.#closed ? 0 : this.#bitmaps.size;
  }

  get closed(): boolean {
    return this.#closed;
  }

  /** Decoded size in bytes (RGBA). */
  get bytes(): number {
    let n = 0;
    if (!this.#closed) for (const b of this.#bitmaps.values()) n += b.width * b.height * 4;
    return n;
  }

  /** Frees every bitmap. Idempotent. */
  close(): void {
    if (this.#closed) return;
    this.#closed = true;
    for (const b of this.#bitmaps.values()) {
      try {
        b.close();
      } catch (err) {
        reportError(err); // logged only: it is being thrown away anyway
      }
    }
  }
}

/** The atlas size for a device pixel ratio: `min(dpr, maxDpr) × base` (§6.11). */
export function atlasPx(base: number, dpr: number, maxDpr: number): number {
  return Math.round(base * Math.min(Math.max(dpr, 1), maxDpr));
}

/** Browser rasterizer: SVG → data URL → `<img>` → decode → an `OffscreenCanvas` → `ImageBitmap`. */
export const browserRasterizer: Rasterizer = async (svg, px) => {
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  const canvas = new OffscreenCanvas(px, px);
  const ctx = canvas.getContext('2d');
  if (ctx === null) throw new Error('Could not create an offscreen 2D context for a sprite');
  ctx.drawImage(img, 0, 0, px, px);
  return canvas.transferToImageBitmap();
};
