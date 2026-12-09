import { test } from '@playwright/test';
import { launchApp, play, type Launched } from '../e2e/fixtures';
import { roundStats, r, startMash, stats, stopMash, takeFrames } from './helpers';

/**
 * §10 budgets, measured in the real built app (kiosk, real GPU):
 *  - JS frame time: duration of each requestAnimationFrame callback (game update + canvas draw
 *    recording), via a test-only rAF wrapper installed before the app boots;
 *  - main-thread load and heap: Chrome DevTools Protocol (`Performance.getMetrics`);
 *  - idle CPU: callbacks per second (must be 0: the loop sleeps) and process CPU from Electron.
 * The soak length is `PERF_SOAK_S` (default 90 s; the plan's full soak is 1800).
 */
const SOAK_S = Number(process.env.PERF_SOAK_S ?? 90);

let ctx: Launched | undefined;
test.beforeEach(async () => {
  ctx = await launchApp();
  await ctx.page.addInitScript(() => {
    const times: number[] = [];
    const native = window.requestAnimationFrame.bind(window);
    (window as unknown as Record<string, unknown>).__frames = times;
    window.requestAnimationFrame = (cb) =>
      native((t) => {
        const t0 = performance.now();
        cb(t);
        times.push(performance.now() - t0);
      });
  });
  await ctx.page.reload();
  await ctx.page.waitForSelector('body[data-state="Menu"]');
});
test.afterEach(async () => {
  await ctx?.dispose();
  ctx = undefined;
});

test('frame time, idle CPU and heap (§10)', async () => {
  test.setTimeout(300_000 + SOAK_S * 1000); // the config's 5 min is too short for PERF_SOAK_S=1800
  const { page, app } = ctx!;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  const metric = async (name: string): Promise<number> => {
    const { metrics } = await cdp.send('Performance.getMetrics');
    return metrics.find((m) => m.name === name)?.value ?? NaN;
  };
  const heap = async (): Promise<number> => {
    await cdp.send('HeapProfiler.collectGarbage');
    return (await metric('JSHeapUsedSize')) / 1024 / 1024;
  };
  const results: Record<string, unknown> = {};

  await play(page, app);
  const viewport = await page.evaluate(() => ({
    w: innerWidth,
    h: innerHeight,
    dpr: devicePixelRatio,
  }));
  results.viewport = viewport;

  // A) Worst case: 8 spawns per frame (the throttle) keeps 80 live + recycling entities and a
  //    full 300-particle ring on screen continuously.
  await startMash(page, 8);
  await page.waitForTimeout(3000);
  await takeFrames(page);
  const task0 = await metric('TaskDuration');
  await page.waitForTimeout(10_000);
  const task1 = await metric('TaskDuration');
  results.A_flood_8_per_frame = {
    ...roundStats(stats(await takeFrames(page))),
    mainThreadMsPerSecond: r(((task1 - task0) * 1000) / 10),
  };
  await stopMash(page);

  // B) Realistic fast mash: ~45 keys/s (3 per 64 ms ≈ 1 per 16 ms tick).
  await page.waitForTimeout(3500);
  await takeFrames(page);
  await startMash(page, 1);
  await page.waitForTimeout(2000);
  await takeFrames(page);
  const bt0 = await metric('TaskDuration');
  await page.waitForTimeout(10_000);
  const bt1 = await metric('TaskDuration');
  results.B_mash_1_per_tick = {
    ...roundStats(stats(await takeFrames(page))),
    mainThreadMsPerSecond: r(((bt1 - bt0) * 1000) / 10),
  };
  await stopMash(page);

  // C) Heap: after warm-up, then a soak of mixed mashing; compare post-GC heap.
  await startMash(page, 1);
  await page.waitForTimeout(5000);
  const heap0 = await heap();
  const samples: number[] = [heap0];
  for (let s = 0; s < SOAK_S; s += 15) {
    await page.waitForTimeout(15_000);
    samples.push(await heap());
  }
  await stopMash(page);
  results.C_heap_mb_after_gc = {
    soakSeconds: SOAK_S,
    start: r(heap0),
    end: r(samples.at(-1) ?? 0),
    min: r(Math.min(...samples)),
    max: r(Math.max(...samples)),
    samples: samples.map(r),
  };

  // D) Idle: no input for AMBIENT_IDLE_MS + the last entity's life, then measure 10 s.
  await page.waitForTimeout(13_000);
  await takeFrames(page);
  const it0 = await metric('TaskDuration');
  const cpu0 = await app.evaluate(({ app: a }) =>
    a.getAppMetrics().map((m) => ({ type: m.type, cpu: m.cpu.percentCPUUsage })),
  );
  await page.waitForTimeout(10_000);
  const it1 = await metric('TaskDuration');
  const idleFrames = await takeFrames(page);
  const cpu1 = await app.evaluate(({ app: a }) =>
    a.getAppMetrics().map((m) => ({ type: m.type, cpu: m.cpu.percentCPUUsage })),
  );
  results.D_idle_10s = {
    rafCallbacks: idleFrames.length,
    mainThreadMsPerSecond: r(((it1 - it0) * 1000) / 10),
    processCpuPercentBefore: cpu0,
    processCpuPercentAfter: cpu1,
  };

  console.log('PERF_RESULTS ' + JSON.stringify(results, null, 2));
});
