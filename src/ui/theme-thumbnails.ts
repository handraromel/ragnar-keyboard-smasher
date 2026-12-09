import { THUMBNAIL_SIZE } from '../core/config';
import { reportError } from '../core/errors';
import { THEME_IDS } from '../core/settings';
import type { SchemeId } from '../game/palette';
import type { ThemeRegistry } from '../themes/registry';
import type { SpriteAtlas } from '../themes/sprite-atlas';
import type { ThemeId, ThemePack } from '../themes/theme';

export type DrawThumbnail = (
  canvas: HTMLCanvasElement,
  pack: ThemePack,
  atlas: SpriteAtlas | null,
  scheme: SchemeId,
  dpr: number,
) => void;

export interface ThemeThumbnailsDeps {
  registry: Pick<ThemeRegistry, 'load' | 'buildThumbnailAtlas'>;
  canvases: ReadonlyMap<ThemeId, HTMLCanvasElement>;
  scheme: () => SchemeId;
  draw: DrawThumbnail;
  dpr?: () => number;
}

/**
 * The live thumbnails on the Settings theme cards (§3.4): rendered when the sheet opens and again
 * when the scheme changes. Each one loads its theme chunk (so the first switch is a cached one),
 * builds a separate 96 px atlas, draws once and closes the atlas at once, so no thumbnail art
 * stays in memory. `refresh()` is last-wins: a stale pass closes what it built and draws nothing.
 */
export class ThemeThumbnails {
  readonly #d: ThemeThumbnailsDeps;
  #token = 0;

  constructor(deps: ThemeThumbnailsDeps) {
    this.#d = deps;
    for (const c of deps.canvases.values()) {
      const dpr = this.#dpr();
      c.width = Math.round(THUMBNAIL_SIZE.w * dpr);
      c.height = Math.round(THUMBNAIL_SIZE.h * dpr);
    }
  }

  #dpr(): number {
    return Math.min(this.#d.dpr?.() ?? window.devicePixelRatio ?? 1, 2);
  }

  /** Draws every card's thumbnail for the current scheme. Resolves when this pass is done. */
  async refresh(): Promise<void> {
    const token = ++this.#token;
    const scheme = this.#d.scheme();
    await Promise.all(THEME_IDS.map((id) => this.#one(id, scheme, token)));
  }

  /** The sheet closed: a pass still in flight must not draw. */
  cancel(): void {
    this.#token++;
  }

  async #one(id: ThemeId, scheme: SchemeId, token: number): Promise<void> {
    const canvas = this.#d.canvases.get(id);
    if (canvas === undefined) return;
    let atlas: SpriteAtlas | null = null;
    try {
      const pack = await this.#d.registry.load(id);
      atlas = await this.#d.registry.buildThumbnailAtlas(pack, scheme);
      if (token !== this.#token) return;
      this.#d.draw(canvas, pack, atlas, scheme, this.#dpr());
    } catch (err) {
      reportError(err); // logged only: the card keeps its title, just without a picture
    } finally {
      atlas?.close();
    }
  }
}
