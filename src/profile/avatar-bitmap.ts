import { reportError } from '../core/errors';
import { PEEKABOO_AVATAR_PX } from '../core/config';

/** Decodes an image URL (a blob: object URL or the bundled default) into a square bitmap. */
export type AvatarDecoder = (url: string, px: number) => Promise<ImageBitmap>;

export const browserAvatarDecoder: AvatarDecoder = async (url, px) => {
  const img = new Image();
  img.src = url;
  await img.decode();
  const canvas = new OffscreenCanvas(px, px);
  const ctx = canvas.getContext('2d');
  if (ctx === null) throw new Error('Could not create an offscreen 2D context for the avatar');
  ctx.drawImage(img, 0, 0, px, px); // goes through a canvas: an SVG without a size still works
  return canvas.transferToImageBitmap();
};

export interface AvatarBitmapDeps {
  /** The ProfileStore's current picture URL. */
  url: () => string;
  /** Receives each new bitmap (the renderer). The previous one is closed after this returns. */
  onBitmap: (bitmap: ImageBitmap | null) => void;
  decode?: AvatarDecoder;
}

/**
 * The peek-a-boo photo as one `ImageBitmap` (§3.7.3), decoded when Play starts and reused until the
 * picture changes. Last request wins; a stale decode is closed unused; the old bitmap is closed
 * once the renderer has the new one.
 */
export class AvatarBitmap {
  readonly #d: Required<AvatarBitmapDeps>;
  #url = '';
  #bitmap: ImageBitmap | null = null;
  #token = 0;

  constructor(deps: AvatarBitmapDeps) {
    this.#d = { decode: browserAvatarDecoder, ...deps };
  }

  async refresh(): Promise<void> {
    const url = this.#d.url();
    if (url === this.#url && this.#bitmap !== null) return;
    const token = ++this.#token;
    try {
      const next = await this.#d.decode(url, PEEKABOO_AVATAR_PX);
      if (token !== this.#token) {
        next.close();
        return;
      }
      const previous = this.#bitmap;
      this.#bitmap = next;
      this.#url = url;
      this.#d.onBitmap(next);
      previous?.close();
    } catch (err) {
      reportError(err); // logged only: Ragnar just doesn't show his photo, the sound still plays
    }
  }

  dispose(): void {
    this.#token++;
    this.#d.onBitmap(null);
    this.#bitmap?.close();
    this.#bitmap = null;
  }
}
