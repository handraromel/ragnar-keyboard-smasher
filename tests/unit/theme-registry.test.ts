import { beforeEach, describe, expect, it, vi } from 'vitest';
import { THEME_LOAD_FAILED_MESSAGE, ThemeRegistry } from '../../src/themes/registry';
import type { BitmapLike } from '../../src/themes/sprite-atlas';
import { standardTheme } from '../../src/themes/standard';
import type { ThemeId, ThemePack } from '../../src/themes/theme';

const art = { sprites: { a: '<svg>{{b}}</svg>', b: '<svg>{{a}}</svg>' } };
const pack = (id: ThemeId): ThemePack => ({ ...standardTheme, id, label: id, art });

interface Deferred<T> {
  promise: Promise<T>;
  resolve(v: T): void;
  reject(e: unknown): void;
}
function defer<T>(): Deferred<T> {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

let bitmaps: (BitmapLike & { closed: boolean })[];
const rasterize = (_svg: string, px: number): Promise<BitmapLike> => {
  const b = {
    width: px,
    height: px,
    closed: false,
    close() {
      b.closed = true;
    },
  };
  bitmaps.push(b);
  return Promise.resolve(b);
};

function make(over: Partial<Record<ThemeId, () => Promise<ThemePack>>> = {}) {
  const report = vi.fn();
  const loaders = {
    standard: () => Promise.resolve(standardTheme),
    galaxy: vi.fn(() => Promise.resolve(pack('galaxy'))),
    ocean: vi.fn(() => Promise.resolve(pack('ocean'))),
    farm: vi.fn(() => Promise.resolve(pack('farm'))),
    ...over,
  };
  const registry = new ThemeRegistry({
    loaders,
    standard: standardTheme,
    rasterize,
    getDpr: () => 1,
    report,
  });
  return { registry, loaders, report };
}

beforeEach(() => {
  bitmaps = [];
});

describe('ThemeRegistry', () => {
  it('starts on Standard with no atlas', () => {
    const { registry } = make();
    expect(registry.active.pack.id).toBe('standard');
    expect(registry.active.atlas).toBeNull();
  });

  it('concurrent load(id) calls share ONE import (memoized with once())', async () => {
    const { registry, loaders } = make();
    const [a, b, c] = await Promise.all([
      registry.load('galaxy'),
      registry.load('galaxy'),
      registry.load('galaxy'),
    ]);
    expect(a).toBe(b);
    expect(b).toBe(c);
    expect(loaders.galaxy).toHaveBeenCalledTimes(1);
    await registry.load('galaxy'); // cached: still one import
    expect(loaders.galaxy).toHaveBeenCalledTimes(1);
  });

  it('a failed import is not cached: the next load retries', async () => {
    let calls = 0;
    const { registry } = make({
      ocean: () =>
        ++calls === 1 ? Promise.reject(new Error('chunk 404')) : Promise.resolve(pack('ocean')),
    });
    await expect(registry.load('ocean')).rejects.toThrow('chunk 404');
    await expect(registry.load('ocean')).resolves.toMatchObject({ id: 'ocean' });
  });

  it('activate builds the atlas, notifies, and closes the previous atlas AFTER the listeners ran', async () => {
    const { registry } = make();
    const seen: { id: string; previousClosedAtNotify: boolean }[] = [];
    await registry.activate('galaxy', 'bright');
    const first = bitmaps.slice();
    expect(first).toHaveLength(2);
    registry.onChange((active) => {
      seen.push({ id: active.pack.id, previousClosedAtNotify: first.some((b) => b.closed) });
    });
    const res = await registry.activate('ocean', 'bright');
    expect(res.status).toBe('ready');
    expect(seen).toEqual([{ id: 'ocean', previousClosedAtNotify: false }]);
    expect(first.every((b) => b.closed)).toBe(true); // closed right after
    expect(registry.active.pack.id).toBe('ocean');
  });

  it('last request wins: Galaxy → Ocean → Farm with Galaxy resolving LAST ends on Farm', async () => {
    const galaxy = defer<ThemePack>();
    const ocean = defer<ThemePack>();
    const { registry } = make({ galaxy: () => galaxy.promise, ocean: () => ocean.promise });
    const changes: string[] = [];
    registry.onChange((a) => changes.push(a.pack.id));
    const p1 = registry.activate('galaxy', 'bright');
    const p2 = registry.activate('ocean', 'bright');
    const p3 = registry.activate('farm', 'bright');
    const r3 = await p3;
    ocean.resolve(pack('ocean'));
    galaxy.resolve(pack('galaxy'));
    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r3.status).toBe('ready');
    expect(r1.status).toBe('superseded');
    expect(r2.status).toBe('superseded');
    expect(registry.active.pack.id).toBe('farm');
    expect(changes).toEqual(['farm']);
    // The superseded loads rasterized nothing that stayed alive: only Farm's atlas is open.
    expect(bitmaps.filter((b) => !b.closed)).toHaveLength(2);
  });

  it('a failed chunk falls back to Standard, tells the parent once, and closes nothing it still uses', async () => {
    const { registry, report } = make({ galaxy: () => Promise.reject(new Error('offline')) });
    const res = await registry.activate('galaxy', 'bright');
    expect(res).toMatchObject({ status: 'ready', fellBack: true });
    expect(registry.active.pack.id).toBe('standard');
    expect(report).toHaveBeenCalledTimes(1);
    expect(report.mock.calls[0]?.[1]).toEqual({ userMessage: THEME_LOAD_FAILED_MESSAGE });
    expect(THEME_LOAD_FAILED_MESSAGE).toBe("That theme couldn't be loaded. Using Standard.");
  });

  it('a sprite that fails to rasterize also falls back, and the half-built atlas is closed', async () => {
    let n = 0;
    const registry = new ThemeRegistry({
      loaders: {
        standard: () => Promise.resolve(standardTheme),
        galaxy: () => Promise.resolve(pack('galaxy')),
        ocean: () => Promise.resolve(pack('ocean')),
        farm: () => Promise.resolve(pack('farm')),
      },
      standard: standardTheme,
      rasterize: (svg, px) =>
        ++n === 2 ? Promise.reject(new Error('bad svg')) : rasterize(svg, px),
      getDpr: () => 1,
      report: vi.fn(),
    });
    const res = await registry.activate('galaxy', 'night');
    expect(res).toMatchObject({ status: 'ready', fellBack: true });
    expect(bitmaps.every((b) => b.closed)).toBe(true);
  });

  it('the atlas is min(dpr, 2) × 192 px, and a scheme change re-tints the same theme', async () => {
    const calls: { svg: string; px: number }[] = [];
    const registry = new ThemeRegistry({
      loaders: {
        standard: () => Promise.resolve(standardTheme),
        galaxy: () => Promise.resolve(pack('galaxy')),
        ocean: () => Promise.resolve(pack('ocean')),
        farm: () => Promise.resolve(pack('farm')),
      },
      standard: standardTheme,
      rasterize: (svg, px) => {
        calls.push({ svg, px });
        return rasterize(svg, px);
      },
      getDpr: () => 3,
      report: vi.fn(),
    });
    await registry.activate('galaxy', 'bright');
    expect(calls.every((c) => c.px === 384)).toBe(true);
    const bright = calls.map((c) => c.svg);
    calls.length = 0;
    await registry.activate('galaxy', 'night');
    expect(calls.map((c) => c.svg)).not.toEqual(bright); // different tint colours
    expect(registry.active.scheme).toBe('night');
  });

  it('reports loading while an activation is in flight', async () => {
    const galaxy = defer<ThemePack>();
    const { registry } = make({ galaxy: () => galaxy.promise });
    const states: boolean[] = [];
    registry.subscribeLoading((l) => states.push(l));
    const p = registry.activate('galaxy', 'bright');
    expect(registry.loading).toBe(true);
    galaxy.resolve(pack('galaxy'));
    await p;
    expect(registry.loading).toBe(false);
    expect(states).toEqual([true, false]);
  });

  it('100 switches leave exactly one atlas open (nothing leaks)', async () => {
    const { registry } = make();
    const ids: ThemeId[] = ['galaxy', 'ocean', 'farm'];
    for (let i = 0; i < 100; i++) await registry.activate(ids[i % 3] ?? 'galaxy', 'bright');
    expect(bitmaps.filter((b) => !b.closed)).toHaveLength(2); // the 2 sprites of the live theme
    expect(bitmaps.length).toBe(200);
  });
});
