import { describe, expect, it } from 'vitest';
import { contrastRatio, SCHEME_IDS, SCHEMES } from '../../src/game/palette';
import { THEME_IDS } from '../../src/core/settings';

const hex = /^#[0-9a-f]{6}$/i;

/** Every colour string inside a scene token block. */
const colours = (o: object): string[] =>
  Object.values(o).filter((v): v is string => typeof v === 'string');

describe('12 theme × scheme combinations (§3.6, §13.1)', () => {
  const combos = THEME_IDS.flatMap((theme) => SCHEME_IDS.map((scheme) => [theme, scheme] as const));

  it('there are 12', () => {
    expect(combos).toHaveLength(12);
  });

  it.each(combos)('%s × %s: the menu text/plate pairs meet WCAG AA (4.5:1)', (_theme, scheme) => {
    // The menu text sits on plates and buttons (never on the scene), so the pairs are the scheme's
    // UI pairs; they are asserted per combination so a theme can never ship a weaker one.
    const s = SCHEMES[scheme];
    expect(contrastRatio(s.onAccent, s.accent)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(s.link, s.plate)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(s.onSurface, s.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(s.onPlate, s.plate)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(SCHEME_IDS)('%s: every scene colour is a valid hex colour', (scheme) => {
    const t = SCHEMES[scheme].scene;
    for (const c of [
      ...t.bg,
      t.dots,
      ...colours(t.galaxy),
      ...colours(t.ocean),
      ...colours(t.farm),
    ]) {
      expect(c).toMatch(hex);
    }
    expect(t.ocean.starAlpha).toBe(scheme === 'night' ? 0.9 : 0);
    expect(t.farm.starAlpha).toBe(scheme === 'night' ? 0.9 : 0);
  });

  // The letters are what the child is learning: their outline must read against every backdrop
  // the letter can land on (WCAG non-text contrast, 3:1). Standard's white outline is exempt (it
  // is a filled, multicolour letter on a pale scene and was reviewed in Phase 5).
  const backdrops = (theme: 'galaxy' | 'ocean' | 'farm', scheme: (typeof SCHEME_IDS)[number]) => {
    const t = SCHEMES[scheme].scene;
    if (theme === 'galaxy') return [t.galaxy.top, t.galaxy.bottom];
    if (theme === 'ocean') {
      const o = t.ocean;
      return [o.skyTop, o.skyBottom, o.sea1, o.sea2, o.sea3, o.sand, o.sandDark];
    }
    const f = t.farm;
    return [f.skyTop, f.skyBottom, f.hill1, f.hill2, f.hill3, f.grass];
  };

  it.each(
    (['galaxy', 'ocean', 'farm'] as const).flatMap((theme) =>
      SCHEME_IDS.map((scheme) => [theme, scheme] as const),
    ),
  )('%s × %s: the letter outline reads on every backdrop (≥ 3:1)', (theme, scheme) => {
    const edge = SCHEMES[scheme].scene[theme].edge;
    for (const bg of backdrops(theme, scheme)) {
      expect(
        contrastRatio(edge, bg),
        `${theme}/${scheme} edge ${edge} on ${bg}`,
      ).toBeGreaterThanOrEqual(3);
    }
  });

  it('Night variants are darker than their day scenes', () => {
    const lum = (c: string): number => {
      const n = parseInt(c.slice(1), 16);
      return ((n >> 16) & 255) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11;
    };
    for (const [bright, night] of [
      [SCHEMES.bright.scene.galaxy.top, SCHEMES.night.scene.galaxy.top],
      [SCHEMES.bright.scene.ocean.skyTop, SCHEMES.night.scene.ocean.skyTop],
      [SCHEMES.bright.scene.farm.skyTop, SCHEMES.night.scene.farm.skyTop],
    ] as const) {
      expect(lum(night)).toBeLessThan(lum(bright));
    }
  });
});
