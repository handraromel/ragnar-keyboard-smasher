import { THUMBNAIL_SIZE } from '../core/config';
import { Game } from '../game/game';
import type { SchemeId } from '../game/palette';
import { IntentQueue } from '../input/intent-queue';
import type { SpriteAtlas } from '../themes/sprite-atlas';
import type { ThemePack } from '../themes/theme';
import { CanvasRenderer } from './canvas-renderer';

/**
 * A theme card's live thumbnail (§3.4): the SAME `Game` (in `thumbnail` mode) and `CanvasRenderer`
 * as play and the menu, drawn once into a small canvas and then thrown away. Nothing keeps a
 * reference afterwards, so the caller can close the small atlas right away.
 */
export function drawThumbnail(
  canvas: HTMLCanvasElement,
  pack: ThemePack,
  atlas: SpriteAtlas | null,
  scheme: SchemeId,
  dpr: number,
): void {
  const { w, h } = THUMBNAIL_SIZE;
  const game = new Game({
    theme: pack,
    intents: new IntentQueue(),
    reducedMotion: () => false,
    random: () => 0.5,
    mode: 'thumbnail',
  });
  game.setViewport(w, h);
  const renderer = new CanvasRenderer({
    canvas,
    game,
    theme: pack,
    scheme,
    reducedMotion: () => false,
    requestRedraw: () => undefined,
    atlas,
    fixed: { w, h, dpr },
  });
  try {
    const now = 4000;
    game.populateThumbnail(now);
    renderer.draw(now);
  } finally {
    renderer.dispose();
  }
}
