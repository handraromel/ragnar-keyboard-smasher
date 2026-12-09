import { describe, expect, it } from 'vitest';
import { AVATAR_MAX_INPUT_BYTES } from '../../src/core/config';
import {
  AVATAR_TYPE_MESSAGE,
  MAX_ZOOM,
  checkAvatarFile,
  clampCrop,
  initialCrop,
  visibleSide,
} from '../../src/profile/image-import';

describe('checkAvatarFile (§9: wrong type / too large)', () => {
  it.each(['image/png', 'image/jpeg', 'image/webp'])('accepts %s', (type) => {
    expect(checkAvatarFile({ size: 1000, type })).toBeNull();
  });
  it('accepts exactly 15 MB, rejects one byte more', () => {
    expect(checkAvatarFile({ size: AVATAR_MAX_INPUT_BYTES, type: 'image/png' })).toBeNull();
    expect(checkAvatarFile({ size: AVATAR_MAX_INPUT_BYTES + 1, type: 'image/png' })).toBe(
      AVATAR_TYPE_MESSAGE,
    );
  });
  it.each(['image/svg+xml', 'image/gif', 'application/pdf', ''])('rejects %j', (type) => {
    expect(checkAvatarFile({ size: 1000, type })).toBe(AVATAR_TYPE_MESSAGE);
  });
  it('rejects an empty file', () => {
    expect(checkAvatarFile({ size: 0, type: 'image/png' })).toBe(AVATAR_TYPE_MESSAGE);
  });
  it('the message is the one in the plan', () => {
    expect(AVATAR_TYPE_MESSAGE).toBe('Please choose a JPG, PNG, or WebP photo under 15 MB.');
  });
});

describe('crop maths: the circle is always fully covered', () => {
  const W = 4000;
  const H = 3000;

  it('starts centred at zoom 1 with the short side visible', () => {
    expect(initialCrop(W, H)).toEqual({ cx: 2000, cy: 1500, zoom: 1 });
    expect(visibleSide(W, H, 1)).toBe(3000);
  });

  it('clamps zoom into [1, MAX_ZOOM]', () => {
    expect(clampCrop(W, H, { cx: 2000, cy: 1500, zoom: 0.2 }).zoom).toBe(1);
    expect(clampCrop(W, H, { cx: 2000, cy: 1500, zoom: 99 }).zoom).toBe(MAX_ZOOM);
    expect(clampCrop(W, H, { cx: 2000, cy: 1500, zoom: Number.NaN }).zoom).toBe(1);
  });

  it('never lets the visible square leave the image, at any zoom', () => {
    for (const zoom of [1, 1.5, 2.5, 4]) {
      for (const [cx, cy] of [
        [-500, -500],
        [99999, 99999],
        [0, 99999],
        [2000, 1500],
      ] as const) {
        const c = clampCrop(W, H, { cx, cy, zoom });
        const half = visibleSide(W, H, c.zoom) / 2;
        expect(c.cx - half).toBeGreaterThanOrEqual(0);
        expect(c.cx + half).toBeLessThanOrEqual(W);
        expect(c.cy - half).toBeGreaterThanOrEqual(0);
        expect(c.cy + half).toBeLessThanOrEqual(H);
      }
    }
  });

  it('a square image at zoom 1 can only be centred', () => {
    const c = clampCrop(1000, 1000, { cx: 10, cy: 900, zoom: 1 });
    expect(c).toEqual({ cx: 500, cy: 500, zoom: 1 });
  });
});
