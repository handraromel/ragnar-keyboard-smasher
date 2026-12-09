import { expect, test } from '@playwright/test';
import { launchApp, type Launched } from '../e2e/fixtures';

// All 12 theme × scheme combinations (Phase 6, §13.2).
const THEMES = ['standard', 'galaxy', 'ocean', 'farm'] as const;
const SCHEMES = ['bright', 'pastel', 'night'] as const;
const VIEWPORTS = [
  { name: '1366x768', width: 1366, height: 768 },
  { name: '1920x1080', width: 1920, height: 1080 },
  { name: '768x1024', width: 768, height: 1024 }, // portrait
] as const;

/** A fixed random seed (mulberry32) so the ambient characters are the same every run. */
const SEED = `(() => {
  let a = 12345;
  Math.random = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
})();`;

/** One English voice, so "Say letter names" shows its normal state (not the no-voices note). */
const VOICE = `Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: {
  getVoices: () => [{ name: 'English', lang: 'en-US', default: true, localService: true }],
  speak() {}, cancel() {}, addEventListener() {}, removeEventListener() {} } });`;

let ctx: Launched | undefined;
test.afterEach(async () => {
  await ctx?.dispose();
  ctx = undefined;
});

for (const theme of THEMES)
  for (const scheme of SCHEMES) {
    test(`start menu and settings sheet: ${theme} × ${scheme}`, async () => {
      ctx = await launchApp({
        fakeClock: true,
        initScript: `${SEED}
${VOICE}
        localStorage.setItem('ragnar.settings.v1', JSON.stringify({ version: 1, theme: '${theme}',
          scheme: '${scheme}', soundOn: true, volume: 0.7, muted: false, sayLetters: true }));`,
      });
      const { page } = ctx;
      await page.emulateMedia({ reducedMotion: 'reduce' }); // stable frames (§13.2)
      const cdp = await page.context().newCDPSession(page);
      // The saved theme is activated at boot: wait until it is what is showing.
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme, { timeout: 10_000 });

      for (const vp of VIEWPORTS) {
        await cdp.send('Emulation.setDeviceMetricsOverride', {
          width: vp.width,
          height: vp.height,
          deviceScaleFactor: 1,
          mobile: false,
        });
        await page.clock.runFor(3000); // the ambient scene settles on the frame clock
        await page.evaluate(() => document.fonts.ready);
        // The ambient characters' positions depend on when the theme chunk finished loading (real
        // time), so the menu scene differs by a few characters between runs. Layout, text and
        // colours are what this guards; allow the two or three drifting characters to differ.
        await expect(page).toHaveScreenshot(`menu-${theme}-${scheme}-${vp.name}.png`, {
          maxDiffPixelRatio: 0.04,
        });

        await page.click('#settings');
        await page.clock.runFor(500);
        // The theme cards' live thumbnails are drawn asynchronously (chunk + sprites): wait for all four.
        await expect
          .poll(() =>
            page.evaluate(
              () =>
                [...document.querySelectorAll<HTMLCanvasElement>('canvas[data-thumb]')].filter(
                  (c) => {
                    const d = c.getContext('2d')?.getImageData(0, 0, c.width, c.height).data;
                    if (d === undefined) return false;
                    const seen = new Set<number>();
                    for (let i = 0; i < d.length; i += 4 * 97)
                      seen.add(((d[i] ?? 0) << 16) | ((d[i + 1] ?? 0) << 8) | (d[i + 2] ?? 0));
                    return seen.size > 8;
                  },
                ).length,
            ),
          )
          .toBe(4);
        await expect(page).toHaveScreenshot(`settings-${theme}-${scheme}-${vp.name}.png`);
        await page.keyboard.press('Escape');
        await expect(page.locator('#settings-sheet')).toHaveAttribute('data-open', 'false');
      }
    });
  }
