import { expect, test } from '@playwright/test';
import { SETTINGS_KEY } from '../../src/core/config';
import { launchApp, play, type Launched } from '../e2e/fixtures';
import { FRAME_TIMER, startMash, stopMash, takeFrames } from './helpers';

/**
 * Diagnostic for the Galaxy "half the rAF callbacks" question (docs/performance.md). Runs themes in an
 * order that repeats Galaxy, counts rAF callbacks and the real callback interval over 10 s of flood,
 * PERF_FPS_ORDER=galaxy,standard,galaxy,ocean.
 */
const ORDER = (process.env.PERF_FPS_ORDER ?? 'galaxy,standard,galaxy,ocean,galaxy').split(',');
let ctx: Launched | undefined;
test.afterEach(async () => {
  await ctx?.dispose();
  ctx = undefined;
});

test('rAF cadence per theme', async () => {
  test.setTimeout(300_000);
  const out: Record<string, unknown>[] = [];
  for (const theme of ORDER) {
    const init = `if (!localStorage.getItem('${SETTINGS_KEY}')) localStorage.setItem('${SETTINGS_KEY}', ${JSON.stringify(
      JSON.stringify({
        version: 1,
        theme,
        scheme: 'bright',
        soundOn: true,
        volume: 0.7,
        muted: false,
        sayLetters: true,
      }),
    )});`;
    ctx = await launchApp({ initScript: init });
    await ctx.page.addInitScript(FRAME_TIMER);
    await ctx.page.reload();
    await ctx.page.waitForSelector('body[data-state="Menu"]');
    await expect(ctx.page.locator('html')).toHaveAttribute('data-theme', theme, {
      timeout: 10_000,
    });
    await play(ctx.page, ctx.app);
    await startMash(ctx.page, 8);
    await ctx.page.waitForTimeout(3000);
    await takeFrames(ctx.page);
    const t0 = Date.now();
    await ctx.page.waitForTimeout(10_000);
    const secs = (Date.now() - t0) / 1000;
    const frames = await takeFrames(ctx.page);
    await stopMash(ctx.page);
    const gpu = await ctx.app.evaluate(({ app }) => JSON.stringify(app.getGPUFeatureStatus()));
    out.push({
      theme,
      callbacks: frames.length,
      perSecond: Math.round(frames.length / secs),
      gpu: JSON.parse(gpu) as unknown,
    });
    await ctx.dispose();
    ctx = undefined;
  }
  console.log('PERF_FPS ' + JSON.stringify(out));
});
