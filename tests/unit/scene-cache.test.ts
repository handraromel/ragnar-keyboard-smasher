import { describe, expect, it, vi } from 'vitest';
import { SCHEMES } from '../../src/game/palette';
import { SceneCache, type Layer } from '../../src/render/scene-cache';
import { standardTheme } from '../../src/themes/standard';

function cache() {
  const ctx = { setTransform: vi.fn(), beginPath: vi.fn(), arc: vi.fn(), fill: vi.fn() };
  const created: [number, number][] = [];
  const c = new SceneCache((w, h) => {
    created.push([w, h]);
    return { canvas: {} as CanvasImageSource, ctx: ctx as unknown as Layer['ctx'] };
  });
  return { c, created, ctx };
}

describe('SceneCache', () => {
  const tokens = SCHEMES.bright.scene;

  it('builds once and reuses the layer every frame', () => {
    const { c } = cache();
    for (let i = 0; i < 100; i++) c.get(standardTheme, 'bright', tokens, 800, 600, 2);
    expect(c.builds).toBe(1);
  });

  it('rebuilds on resize, DPR, scheme or theme change, at backing-store size', () => {
    const { c, created } = cache();
    c.get(standardTheme, 'bright', tokens, 800, 600, 1);
    c.get(standardTheme, 'bright', tokens, 801, 600, 1);
    c.get(standardTheme, 'bright', tokens, 801, 600, 2);
    c.get(standardTheme, 'night', SCHEMES.night.scene, 801, 600, 2);
    c.get({ ...standardTheme, id: 'galaxy' }, 'night', SCHEMES.night.scene, 801, 600, 2);
    expect(c.builds).toBe(5);
    expect(created[2]).toEqual([1602, 1200]);
  });

  it('invalidate() (context restored) forces a rebuild', () => {
    const { c } = cache();
    c.get(standardTheme, 'bright', tokens, 800, 600, 1);
    c.invalidate();
    c.get(standardTheme, 'bright', tokens, 800, 600, 1);
    expect(c.builds).toBe(2);
  });
});
