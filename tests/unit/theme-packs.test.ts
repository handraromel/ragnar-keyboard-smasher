import { describe, expect, it } from 'vitest';
import { ENTER_MS } from '../../src/core/config';
import { createEntity } from '../../src/game/entity';
import { createPose, pose } from '../../src/game/motion';
import { THEME_IDS } from '../../src/core/settings';
import { farmTheme } from '../../src/themes/farm';
import { galaxyTheme } from '../../src/themes/galaxy';
import { oceanTheme } from '../../src/themes/ocean';
import { standardTheme } from '../../src/themes/standard';
import { soundsFor, type ThemePack } from '../../src/themes/theme';

const PACKS: readonly ThemePack[] = [standardTheme, galaxyTheme, oceanTheme, farmTheme];

describe('theme packs (§3.5)', () => {
  it('there is one pack per ThemeId, with the spec character counts', () => {
    expect(PACKS.map((p) => p.id)).toEqual([...THEME_IDS]);
    expect(standardTheme.characters).toHaveLength(7);
    expect(galaxyTheme.characters).toHaveLength(7);
    expect(oceanTheme.characters).toHaveLength(8);
    expect(farmTheme.characters).toHaveLength(8);
  });

  it.each(PACKS.map((p) => [p.id, p] as const))('%s: one sound recipe per character', (_id, p) => {
    expect(p.sound.characters).toHaveLength(p.characters.length);
  });

  it.each(PACKS.map((p) => [p.id, p] as const))(
    '%s: the spec look (letters, trail, wheel, frame)',
    (id, p) => {
      const spec = {
        standard: ['fill', 'confetti', 'ripple', null],
        galaxy: ['glow', 'stardust', 'warp', 'frame'],
        ocean: ['bubble', 'bubble', 'swell', 'frame'],
        farm: ['sign', 'petal', 'gust', 'frame'],
      }[id];
      expect([p.letterStyle, p.particles, p.wheel, p.peekabooFrame]).toEqual(spec);
    },
  );

  it('cursors are the spec ones: star, rocket, fish, sunflower', () => {
    expect(PACKS.map((p) => p.cursor.id)).toEqual(['star', 'rocket', 'fish', 'sunflower']);
  });

  it('ambient beds: none for Standard, hum / waves / birds, crickets in Farm Night', () => {
    expect(standardTheme.sounds.ambient).toBeNull();
    expect(galaxyTheme.sounds.ambient).toMatchObject({ kind: 'hum' });
    expect(oceanTheme.sounds.ambient).toMatchObject({ kind: 'waves' });
    expect(farmTheme.sounds.ambient).toMatchObject({ kind: 'birds' });
    expect(soundsFor(farmTheme, false).ambient).toMatchObject({ kind: 'birds' });
    expect(soundsFor(farmTheme, true).ambient).toMatchObject({ kind: 'crickets' });
    expect(soundsFor(galaxyTheme, true).ambient).toMatchObject({ kind: 'hum' }); // no night swap
  });

  it('Standard draws paths (no art); the other three ship SVG art', () => {
    expect(standardTheme.art).toBeNull();
    for (const p of [galaxyTheme, oceanTheme, farmTheme]) expect(p.art).not.toBeNull();
  });
});

describe('themed idle behaviours (pure functions of time)', () => {
  const behaviors = [
    ...new Set(PACKS.flatMap((p) => [...p.characters.map((c) => c.behavior), p.cursor.behavior])),
  ];

  const entity = (behavior: (typeof behaviors)[number], vx = 0.03) => {
    const e = createEntity();
    e.behavior = behavior;
    e.x = 500;
    e.y = 400;
    e.vx = vx;
    e.vy = 0;
    e.seed = 0.3;
    e.bornAt = 0;
    e.exitAt = 2500;
    e.exitMs = 500;
    e.size = 160;
    return e;
  };

  it.each(behaviors)('%s: finite and visible through the whole life cycle', (b) => {
    const e = entity(b);
    const out = createPose();
    for (let t = 0; t <= 3000; t += 25) {
      pose(e, t, false, out);
      for (const v of [out.x, out.y, out.rotation, out.scaleX, out.scaleY, out.alpha]) {
        expect(Number.isFinite(v), `${b} @${t}`).toBe(true);
      }
      expect(Math.abs(out.scaleX), `${b} @${t}`).toBeLessThanOrEqual(1.6);
    }
  });

  it.each(behaviors)('%s: starts at scale 0 and is fully in by ENTER_MS', (b) => {
    const e = entity(b);
    const out = createPose();
    pose(e, 0, false, out);
    expect(out.scaleX).toBe(0);
    pose(e, ENTER_MS, false, out);
    expect(Math.abs(out.scaleX)).toBeGreaterThan(0.85);
  });

  it('rockets rise, comets dash up-right, jellyfish drift up', () => {
    const out = createPose();
    for (const [b, dy] of [
      ['rise', -1],
      ['dash', -1],
      ['pulse', -1],
    ] as const) {
      const e = entity(b, 0);
      pose(e, 200, false, out);
      const y0 = out.y;
      pose(e, 1500, false, out);
      expect(Math.sign(out.y - y0), b).toBe(dy);
    }
    const c = entity('dash', 0);
    pose(c, 200, false, out);
    const x0 = out.x;
    pose(c, 1500, false, out);
    expect(out.x).toBeGreaterThan(x0);
  });

  it('swimmers, crabs and the tractor face where they drift', () => {
    const out = createPose();
    for (const b of ['swim', 'scuttle', 'roll'] as const) {
      pose(entity(b, 0.03), 1000, false, out);
      expect(out.scaleX, `${b} right`).toBeGreaterThan(0);
      pose(entity(b, -0.03), 1000, false, out);
      expect(out.scaleX, `${b} left`).toBeLessThan(0);
    }
  });

  it('animals hop: never below their spawn height, and squash on the ground', () => {
    const e = entity('hop', 0);
    const out = createPose();
    let minY = Infinity;
    let maxY = -Infinity;
    for (let t = ENTER_MS; t <= 2300; t += 10) {
      pose(e, t, false, out);
      minY = Math.min(minY, out.y);
      maxY = Math.max(maxY, out.y);
    }
    expect(maxY).toBeLessThanOrEqual(400 + 0.001);
    expect(minY).toBeLessThan(400 - 20); // real hops
  });

  it('under reduced motion every behaviour is a plain fade in place', () => {
    for (const b of behaviors) {
      const e = entity(b);
      const out = createPose();
      pose(e, 1000, true, out);
      expect([out.x, out.y, out.rotation, out.scaleX, out.scaleY]).toEqual([500, 400, 0, 1, 1]);
    }
  });
});
