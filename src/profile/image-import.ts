import { AVATAR_MAX_INPUT_BYTES, AVATAR_SIZE_PX } from '../core/config';

export const AVATAR_TYPE_MESSAGE = 'Please choose a JPG, PNG, or WebP photo under 15 MB.';
export const AVATAR_DECODE_MESSAGE = "This photo couldn't be opened. Try another one.";
export const AVATAR_ENCODE_MESSAGE = "This photo couldn't be saved. Try another one.";

export const AVATAR_MIME_TYPES: readonly string[] = ['image/png', 'image/jpeg', 'image/webp'];

/** Size and MIME allow-list (§6.9). Returns the inline message, or null when acceptable. */
export function checkAvatarFile(file: { size: number; type: string }): string | null {
  if (file.size <= 0 || file.size > AVATAR_MAX_INPUT_BYTES) return AVATAR_TYPE_MESSAGE;
  if (!AVATAR_MIME_TYPES.includes(file.type)) return AVATAR_TYPE_MESSAGE;
  return null;
}

/** The crop: image-space centre point and a zoom factor (1 = the image just covers the circle). */
export interface Crop {
  /** Centre of the circle in image pixels. */
  cx: number;
  cy: number;
  /** ≥ 1. */
  zoom: number;
}

export const MAX_ZOOM = 4;

/** Side of the square (in image pixels) that is visible at `zoom`. */
export function visibleSide(imgW: number, imgH: number, zoom: number): number {
  return Math.min(imgW, imgH) / Math.max(1, zoom);
}

/**
 * Clamps a crop so the circle is always fully covered by the image (§6.12): zoom within
 * [1, MAX_ZOOM], centre far enough from every edge for the visible square to fit.
 */
export function clampCrop(imgW: number, imgH: number, crop: Crop): Crop {
  const zoom = Math.min(MAX_ZOOM, Math.max(1, Number.isFinite(crop.zoom) ? crop.zoom : 1));
  const half = visibleSide(imgW, imgH, zoom) / 2;
  const clamp = (v: number, size: number): number =>
    Math.min(size - half, Math.max(half, Number.isFinite(v) ? v : size / 2));
  return { zoom, cx: clamp(crop.cx, imgW), cy: clamp(crop.cy, imgH) };
}

/** The centred, fully covering starting crop. */
export function initialCrop(imgW: number, imgH: number): Crop {
  return { cx: imgW / 2, cy: imgH / 2, zoom: 1 };
}

/** Decodes with EXIF orientation applied. A rejection means "not a real image" (§9). */
export function decodeImage(file: Blob): Promise<ImageBitmap> {
  return createImageBitmap(file, { imageOrientation: 'from-image' });
}

/**
 * Draws the crop onto a 512×512 canvas and encodes it (§6.9). Re-encoding to pixels drops EXIF
 * (GPS, camera) and anything that is not pixels. WebP at 0.85; JPEG when the browser cannot
 * encode WebP (it then silently returns PNG, which is detected by the blob type).
 */
export async function renderAvatar(source: ImageBitmap, crop: Crop): Promise<Blob> {
  const c = clampCrop(source.width, source.height, crop);
  const side = visibleSide(source.width, source.height, c.zoom);
  const canvas = document.createElement('canvas');
  canvas.width = AVATAR_SIZE_PX;
  canvas.height = AVATAR_SIZE_PX;
  const ctx = canvas.getContext('2d');
  if (ctx === null) throw new Error('Could not create a 2D context for the avatar');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(
    source,
    c.cx - side / 2,
    c.cy - side / 2,
    side,
    side,
    0,
    0,
    AVATAR_SIZE_PX,
    AVATAR_SIZE_PX,
  );
  const encode = (type: string, quality: number): Promise<Blob | null> =>
    new Promise((resolve) => {
      canvas.toBlob(resolve, type, quality);
    });
  const webp = await encode('image/webp', 0.85);
  if (webp !== null && webp.type === 'image/webp') return webp;
  const jpeg = await encode('image/jpeg', 0.88);
  if (jpeg !== null) return jpeg;
  throw new Error('Avatar encoding produced no data');
}
