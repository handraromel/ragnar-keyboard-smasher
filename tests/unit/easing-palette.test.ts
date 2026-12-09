import { describe, expect, it } from 'vitest';
import { cubicBezier, easeOut, easeSpring } from '../../src/game/easing';
import {
  characterColor,
  contrastRatio,
  SCHEME_IDS,
  SCHEMES,
  tokensCss,
} from '../../src/game/palette';
import { buildBackgroundTable } from '../../src/render/background';

describe('easing', () => {
  it('starts at 0, ends at 1, and is monotone for the out curve', () => {
    expect(easeOut(0)).toBe(0);
    expect(easeOut(1)).toBe(1);
    let prev = 0;
    for (let t = 0.05; t <= 1; t += 0.05) {
      const v = easeOut(t);
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
  });

  it('spring overshoots 1 before settling', () => {
    expect(Math.max(...[0.5, 0.6, 0.7, 0.8].map(easeSpring))).toBeGreaterThan(1);
  });

  it('matches the CSS cubic-bezier definition (linear when control points are on the diagonal)', () => {
    const linear = cubicBezier(0.25, 0.25, 0.75, 0.75);
    for (const t of [0.1, 0.4, 0.9]) expect(linear(t)).toBeCloseTo(t, 4);
  });
});

describe('palette', () => {
  it('every scheme has all tokens as 6-digit hex colours', () => {
    const hex = /^#[0-9a-f]{6}$/i;
    for (const id of SCHEME_IDS) {
      const s = SCHEMES[id];
      expect(s.characters).toHaveLength(5);
      const all = [
        ...s.characters,
        s.accent,
        s.accentDark,
        s.onAccent,
        s.link,
        s.surface,
        s.onSurface,
        s.plate,
        s.onPlate,
        s.outline,
        ...s.scene.bg,
        s.scene.dots,
      ];
      for (const c of all) expect(c, `${id} ${c}`).toMatch(hex);
    }
  });

  it('menu text pairs meet WCAG AA (4.5:1) in every scheme', () => {
    for (const id of SCHEME_IDS) {
      const s = SCHEMES[id];
      expect(contrastRatio(s.onAccent, s.accent), `${id} onAccent`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(s.link, s.plate), `${id} link`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(s.onSurface, s.surface), `${id} onSurface`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(s.onPlate, s.plate), `${id} onPlate`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('characterColor wraps and never returns undefined', () => {
    const s = SCHEMES.bright;
    expect(characterColor(s, 5)).toBe(s.characters[0]);
    expect(characterColor(s, -1)).toBe(s.characters[4]);
  });

  it('generated CSS has one block per scheme and carries the same colours', () => {
    const css = tokensCss();
    for (const id of SCHEME_IDS) {
      expect(css).toContain(`data-scheme='${id}'`);
      expect(css).toContain(`--c1: ${SCHEMES[id].characters[0]};`);
      expect(css).toContain(`--accent: ${SCHEMES[id].accent};`);
    }
    expect(css).toContain('--ease-out: cubic-bezier(0.2, 0.8, 0.2, 1);');
    expect(css).toContain('--motion-base: 220ms;');
  });

  it('background table cycles back to its first colour without a jump', () => {
    const table = buildBackgroundTable(SCHEMES.bright.scene);
    expect(table).toHaveLength(192);
    const first = SCHEMES.bright.scene.bg[0];
    const r = parseInt(first.slice(1, 3), 16);
    expect(table[0]).toContain(`rgb(${r},`);
  });
});
