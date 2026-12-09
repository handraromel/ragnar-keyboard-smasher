// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { THUMBNAIL_SIZE } from '../../src/core/config';
import { PEEKABOO_AVATAR_PX } from '../../src/core/config';
import { resetErrorState, setErrorSink } from '../../src/core/errors';
import { Game } from '../../src/game/game';
import { IntentQueue } from '../../src/input/intent-queue';
import { AvatarBitmap } from '../../src/profile/avatar-bitmap';
import type { SpriteAtlas } from '../../src/themes/sprite-atlas';
import { farmTheme } from '../../src/themes/farm';
import { galaxyTheme } from '../../src/themes/galaxy';
import { oceanTheme } from '../../src/themes/ocean';
import { standardTheme } from '../../src/themes/standard';
import type { ThemeId, ThemePack } from '../../src/themes/theme';
import { ThemeThumbnails } from '../../src/ui/theme-thumbnails';

const PACKS: Record<ThemeId, ThemePack> = {
  standard: standardTheme,
  galaxy: galaxyTheme,
  ocean: oceanTheme,
  farm: farmTheme,
};

function canvases(): Map<ThemeId, HTMLCanvasElement> {
  return new Map(
    (Object.keys(PACKS) as ThemeId[]).map((id) => [id, document.createElement('canvas')]),
  );
}

function atlasFake(): SpriteAtlas & { close: ReturnType<typeof vi.fn> } {
  return { close: vi.fn() } as unknown as SpriteAtlas & { close: ReturnType<typeof vi.fn> };
}

describe('ThemeThumbnails (live theme-card pictures)', () => {
  it('sizes every canvas for the device and draws one picture per theme, then closes the atlas', async () => {
    const cs = canvases();
    const draw = vi.fn();
    const atlases: ReturnType<typeof atlasFake>[] = [];
    const t = new ThemeThumbnails({
      registry: {
        load: (id) => Promise.resolve(PACKS[id]),
        buildThumbnailAtlas: (pack) => {
          if (pack.art === null) return Promise.resolve(null);
          const a = atlasFake();
          atlases.push(a);
          return Promise.resolve(a);
        },
      },
      canvases: cs,
      scheme: () => 'pastel',
      draw,
      dpr: () => 2,
    });
    expect(cs.get('galaxy')?.width).toBe(THUMBNAIL_SIZE.w * 2);
    expect(cs.get('galaxy')?.height).toBe(THUMBNAIL_SIZE.h * 2);
    await t.refresh();
    expect(draw).toHaveBeenCalledTimes(4);
    expect(draw.mock.calls.every((c) => c[3] === 'pastel' && c[4] === 2)).toBe(true);
    expect(atlases).toHaveLength(3); // Standard has no art
    expect(atlases.every((a) => a.close.mock.calls.length === 1)).toBe(true); // released at once
  });

  it('last pass wins: a stale refresh draws nothing and still closes what it built', async () => {
    const gate: { open: () => void } = { open: () => undefined };
    const slow = new Promise<void>((r) => {
      gate.open = r;
    });
    const atlases: ReturnType<typeof atlasFake>[] = [];
    const draw = vi.fn();
    let first = true;
    const t = new ThemeThumbnails({
      registry: {
        load: async (id) => {
          if (first) await slow;
          return PACKS[id];
        },
        buildThumbnailAtlas: (pack) => {
          if (pack.art === null) return Promise.resolve(null);
          const a = atlasFake();
          atlases.push(a);
          return Promise.resolve(a);
        },
      },
      canvases: canvases(),
      scheme: () => 'bright',
      draw,
    });
    const stale = t.refresh();
    first = false;
    await t.refresh(); // the scheme changed: a newer pass
    const drawnByNewest = draw.mock.calls.length;
    gate.open();
    await stale;
    expect(draw.mock.calls.length).toBe(drawnByNewest); // the stale pass added nothing
    expect(atlases.every((a) => a.close.mock.calls.length === 1)).toBe(true);
  });

  it('cancel() (the sheet closed) stops a pass in flight', async () => {
    const draw = vi.fn();
    const t = new ThemeThumbnails({
      registry: {
        load: (id) => Promise.resolve(PACKS[id]),
        buildThumbnailAtlas: () => Promise.resolve(null),
      },
      canvases: canvases(),
      scheme: () => 'bright',
      draw,
    });
    const p = t.refresh();
    t.cancel();
    await p;
    expect(draw).not.toHaveBeenCalled();
  });

  it('a theme that fails to load is logged; the other cards still get their picture', async () => {
    resetErrorState();
    const toast = vi.fn();
    setErrorSink({ toast });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const draw = vi.fn();
    const t = new ThemeThumbnails({
      registry: {
        load: (id) =>
          id === 'ocean' ? Promise.reject(new Error('chunk 404')) : Promise.resolve(PACKS[id]),
        buildThumbnailAtlas: () => Promise.resolve(null),
      },
      canvases: canvases(),
      scheme: () => 'night',
      draw,
    });
    await t.refresh();
    expect(draw).toHaveBeenCalledTimes(3);
    expect(toast).not.toHaveBeenCalled(); // a card without a picture is not worth a toast
  });
});

describe('Game thumbnail mode (same engine as play)', () => {
  it.each(Object.values(PACKS).map((p) => [p.id, p] as const))(
    '%s: three still characters',
    (_id, pack) => {
      const game = new Game({
        theme: pack,
        intents: new IntentQueue(),
        reducedMotion: () => false,
        mode: 'thumbnail',
      });
      game.setViewport(192, 108);
      game.populateThumbnail(4000);
      expect(game.drawList).toHaveLength(3);
      expect(game.liveEntities).toBe(3);
      const xs = game.drawList.map((e) => e.x);
      expect(xs).toEqual([...xs].sort((a, b) => a - b)); // left, centre, right
      for (const e of game.drawList) {
        expect(e.size).toBeCloseTo(54);
        expect(e.sprite).toBeLessThan(pack.characters.length);
      }
      game.update(4016, 16); // updating a thumbnail changes nothing
      expect(game.drawList).toHaveLength(3);
      expect(game.isIdle(5000)).toBe(true);
      expect(game.activeParticles).toBe(0);
    },
  );
});

describe('particle style (§3.5): bubbles rise, the rest fall or float', () => {
  const burst = (pack: ThemePack) => {
    const intents = new IntentQueue();
    const game = new Game({ theme: pack, intents, reducedMotion: () => false, random: () => 0.5 });
    game.setViewport(800, 600);
    game.reset(0);
    intents.pushKey('Space', null, false);
    game.update(16, 16);
    return game.particles.items.filter((p) => p.active && p.kind === 'dot').map((p) => p.g);
  };

  it('Ocean bubbles have negative gravity, Standard confetti positive', () => {
    expect(burst(oceanTheme).every((g) => g < 0)).toBe(true);
    expect(burst(standardTheme).every((g) => g > 0)).toBe(true);
    expect(burst(farmTheme).every((g) => g > 0 && g < 0.0004)).toBe(true); // petals float
  });
});

describe('AvatarBitmap (peek-a-boo photo)', () => {
  const bitmap = () => ({ width: 1, height: 1, close: vi.fn() }) as unknown as ImageBitmap;

  it('decodes once per picture, hands it over, and closes the previous one after', async () => {
    let url = 'a.webp';
    const made: ImageBitmap[] = [];
    const seen: (ImageBitmap | null)[] = [];
    const decode = vi.fn((_u: string, _px: number) => {
      const b = bitmap();
      made.push(b);
      return Promise.resolve(b);
    });
    const a = new AvatarBitmap({ url: () => url, onBitmap: (b) => seen.push(b), decode });
    await a.refresh();
    await a.refresh(); // same picture: reused, not decoded again
    expect(decode).toHaveBeenCalledTimes(1);
    expect(decode.mock.calls[0]?.[1]).toBe(PEEKABOO_AVATAR_PX);
    url = 'b.webp';
    await a.refresh();
    expect(decode).toHaveBeenCalledTimes(2);
    expect(seen).toEqual([made[0], made[1]]);
    expect(made[0]?.close).toHaveBeenCalledOnce();
    expect(made[1]?.close).not.toHaveBeenCalled();
    a.dispose();
    expect(made[1]?.close).toHaveBeenCalledOnce();
    expect(seen.at(-1)).toBeNull();
  });

  it('a stale decode is closed unused (last request wins)', async () => {
    let release: () => void = () => undefined;
    const slow = bitmap();
    const fast = bitmap();
    let n = 0;
    const seen: (ImageBitmap | null)[] = [];
    let url = 'a';
    const a = new AvatarBitmap({
      url: () => url,
      onBitmap: (b) => seen.push(b),
      decode: () =>
        ++n === 1
          ? new Promise<ImageBitmap>((r) => {
              release = () => r(slow);
            })
          : Promise.resolve(fast),
    });
    const p1 = a.refresh();
    url = 'b';
    await a.refresh();
    release();
    await p1;
    expect(seen).toEqual([fast]);
    expect(slow.close).toHaveBeenCalledOnce();
  });

  it('a decode failure is logged, not thrown, and nothing is handed over', async () => {
    resetErrorState();
    setErrorSink({ toast: vi.fn() });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const onBitmap = vi.fn();
    const a = new AvatarBitmap({
      url: () => 'x',
      onBitmap,
      decode: () => Promise.reject(new Error('bad image')),
    });
    await expect(a.refresh()).resolves.toBeUndefined();
    expect(onBitmap).not.toHaveBeenCalled();
  });
});
