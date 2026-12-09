// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { SCHEMES } from '../../src/game/palette';
import { atlasPx, SpriteAtlas, tintFor, tintSvg } from '../../src/themes/sprite-atlas';
import { farmTheme } from '../../src/themes/farm';
import { galaxyTheme } from '../../src/themes/galaxy';
import { oceanTheme } from '../../src/themes/ocean';
import type { ThemePack } from '../../src/themes/theme';

const fakeBitmap = (px: number) => ({ width: px, height: px, close: vi.fn() });

describe('SpriteAtlas', () => {
  const art = { sprites: { a: '<svg fill="{{b}}"/>', b: '<svg fill="{{a}}"/>', c: '<svg/>' } };

  it('tints each sprite with its scheme colours and rasterizes at the requested size', async () => {
    const seen: string[] = [];
    const atlas = await SpriteAtlas.build(art, SCHEMES.pastel, 192, (svg, px) => {
      seen.push(svg);
      return Promise.resolve(fakeBitmap(px));
    });
    expect(seen[0]).toBe(`<svg fill="${SCHEMES.pastel.characters[0]}"/>`);
    expect(seen[1]).toBe(`<svg fill="${SCHEMES.pastel.characters[3]}"/>`); // index 1 + 2 steps
    expect(atlas.size).toBe(3);
    expect(atlas.get('a')?.width).toBe(192);
    expect(atlas.bytes).toBe(3 * 192 * 192 * 4);
  });

  it('close() frees every bitmap once and the atlas stops answering', async () => {
    const atlas = await SpriteAtlas.build(art, SCHEMES.bright, 64, (_s, px) =>
      Promise.resolve(fakeBitmap(px)),
    );
    const a = atlas.get('a');
    atlas.close();
    atlas.close(); // idempotent
    expect(a?.close).toHaveBeenCalledTimes(1);
    expect(atlas.get('a')).toBeUndefined();
    expect(atlas.bytes).toBe(0);
    expect(atlas.closed).toBe(true);
  });

  it('one failed sprite closes the others and rejects', async () => {
    const made: ReturnType<typeof fakeBitmap>[] = [];
    let n = 0;
    await expect(
      SpriteAtlas.build(art, SCHEMES.bright, 64, (_s, px) => {
        if (++n === 2) return Promise.reject(new Error('decode failed'));
        const b = fakeBitmap(px);
        made.push(b);
        return Promise.resolve(b);
      }),
    ).rejects.toThrow('decode failed');
    expect(made.every((b) => b.close.mock.calls.length === 1)).toBe(true);
  });

  it('tintFor wraps over the five scheme colours; atlasPx caps the DPR', () => {
    expect(tintFor(SCHEMES.bright, 5).body).toBe(SCHEMES.bright.characters[0]);
    expect(tintSvg('{{b}}{{a}}{{b}}', '#1', '#2')).toBe('#1#2#1');
    expect(atlasPx(192, 1, 2)).toBe(192);
    expect(atlasPx(192, 2.5, 2)).toBe(384);
    expect(atlasPx(192, 0.5, 2)).toBe(192);
  });
});

describe.each([galaxyTheme, oceanTheme, farmTheme] as ThemePack[])('$id theme art', (theme) => {
  const sprites = theme.art?.sprites ?? {};

  it('every character, the cursor and the peek-a-boo frame have a sprite', () => {
    for (const c of theme.characters) expect(sprites[c.id], c.id).toBeDefined();
    expect(sprites[theme.cursor.id]).toBeDefined();
    expect(sprites[theme.peekabooFrame ?? '']).toBeDefined();
  });

  it('every sprite is well-formed SVG, with only the two known tint placeholders', () => {
    const parser = new DOMParser();
    for (const [id, source] of Object.entries(sprites)) {
      const tinted = tintSvg(source, '#ff4f6d', '#2ec4b6');
      expect(tinted, id).not.toContain('{{');
      const doc = parser.parseFromString(tinted, 'image/svg+xml');
      expect(doc.querySelector('parsererror'), id).toBeNull();
      expect(doc.documentElement.getAttribute('viewBox'), id).toBe('0 0 100 100');
      // Art is data: nothing executable and nothing remote (§8).
      expect(source, id).not.toMatch(/<script|onload=|href=|xlink|<image|url\(http/i);
    }
  });

  it('has no more sprites than the budget allows (each theme chunk ≤ 40 KB gzip)', () => {
    const raw = Object.values(sprites).join('').length;
    expect(raw).toBeLessThan(40_000); // raw is a generous upper bound for the gzip size
  });
});
