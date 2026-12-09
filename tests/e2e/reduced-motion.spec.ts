import { expect, test, type Page } from '@playwright/test';
import { launchApp, play, type Launched } from './fixtures';

let ctx: Launched | undefined;
test.beforeEach(async () => {
  ctx = await launchApp();
});
test.afterEach(async () => {
  await ctx?.dispose();
  ctx = undefined;
});

/** A cheap fingerprint of the canvas: sums sampled pixels (reads the existing 2D context only). */
async function fingerprint(page: Page): Promise<number> {
  return page.evaluate(() => {
    const canvas = document.getElementById('game') as HTMLCanvasElement;
    const ctx2d = canvas.getContext('2d', { alpha: false, desynchronized: true });
    if (ctx2d === null) throw new Error('no context');
    const { data } = ctx2d.getImageData(0, 0, canvas.width, canvas.height);
    let sum = 0;
    for (let i = 0; i < data.length; i += 4 * 13) {
      sum = (sum * 31 + (data[i] ?? 0) + 3 * (data[i + 1] ?? 0) + 7 * (data[i + 2] ?? 0)) % 1e9;
    }
    return sum;
  });
}

async function settle(page: Page, ms: number): Promise<void> {
  await page.evaluate((t) => new Promise<void>((resolve) => setTimeout(resolve, t)), ms);
}

test('reduced motion: input still draws, but nothing moves; normal motion does move', async () => {
  const { page, app } = ctx!;
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await play(page, app);
  await settle(page, 300);
  const empty = await fingerprint(page);

  // Every input still gets visible feedback (a fade-in at the spawn point).
  await page.keyboard.press('KeyA');
  await expect.poll(() => fingerprint(page), { timeout: 1000 }).not.toBe(empty);

  // After the enter fade (180 ms) and before the exit (~2.0 s): two frames 400 ms apart are
  // pixel-identical: no drift, spin, breathe, scene cycle or burst particles.
  await settle(page, 500);
  const a = await fingerprint(page);
  await settle(page, 400);
  const b = await fingerprint(page);
  expect(b).toBe(a);

  // The same input with motion allowed does move.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await settle(page, 2800); // let the first letter finish, then the scene is idle-background only
  await page.keyboard.press('KeyB');
  await settle(page, 500);
  const c = await fingerprint(page);
  await settle(page, 400);
  const d = await fingerprint(page);
  expect(d).not.toBe(c);
});
