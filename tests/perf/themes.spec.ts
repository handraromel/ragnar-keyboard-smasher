import { expect, test, type CDPSession, type Page } from '@playwright/test';
import { SETTINGS_KEY } from '../../src/core/config';
import { launchApp, play, type Launched } from '../e2e/fixtures';
import { FRAME_TIMER, r, roundStats, startMash, stats, stopMash, takeFrames } from './helpers';

/**
 * Phase 6 budgets (§10, §13.4), measured per theme in the real built app (kiosk, real GPU):
 *  1. frame time under the flood (80 entities + 300 particles + scene + peek-a-boo) and a fast
 *     mash, idle rAF callbacks and a heap soak, IN EACH THEME;
 *  2. theme switch time: "first load" (a fresh app, Settings opened, the theme chosen at once, so
 *     the chunk import is still in flight) and "cached" (every later switch), each split into the
 *     commit (data-theme set: chunk + sprites + atlas) and the first frame drawn in the new scene;
 *  3. heap after 100 switches vs the baseline (atlases released).
 * Run: `pnpm test:perf tests/perf/themes.spec.ts > /tmp/themes-perf.txt` (the PERF_THEMES block is
 * at the top of the output). `PERF_THEME_SOAK_S` (default 30) is the per-theme heap soak.
 */
const THEMES = ['standard', 'galaxy', 'ocean', 'farm'] as const;
type Theme = (typeof THEMES)[number];
const SOAK_S = Number(process.env.PERF_THEME_SOAK_S ?? 30);
const SWITCHES = Number(process.env.PERF_SWITCHES ?? 100);

const settingsScript = (theme: Theme, scheme = 'bright'): string => `
  if (!localStorage.getItem('${SETTINGS_KEY}')) localStorage.setItem('${SETTINGS_KEY}', ${JSON.stringify(
    JSON.stringify({
      version: 1,
      theme,
      scheme,
      soundOn: true,
      volume: 0.7,
      muted: false,
      sayLetters: true,
    }),
  )});`;

let ctx: Launched | undefined;
test.afterEach(async () => {
  await ctx?.dispose();
  ctx = undefined;
});

async function launch(
  theme: Theme,
): Promise<{ page: Page; cdp: CDPSession; app: Launched['app'] }> {
  ctx = await launchApp({ initScript: settingsScript(theme) });
  await ctx.page.addInitScript(FRAME_TIMER);
  await ctx.page.reload();
  await ctx.page.waitForSelector('body[data-state="Menu"]');
  await expect(ctx.page.locator('html')).toHaveAttribute('data-theme', theme, { timeout: 10_000 });
  const cdp = await ctx.page.context().newCDPSession(ctx.page);
  await cdp.send('Performance.enable');
  return { page: ctx.page, cdp, app: ctx.app };
}

const metric = async (cdp: CDPSession, name: string): Promise<number> => {
  const { metrics } = await cdp.send('Performance.getMetrics');
  return metrics.find((m) => m.name === name)?.value ?? NaN;
};
const heapMb = async (cdp: CDPSession): Promise<number> => {
  await cdp.send('HeapProfiler.collectGarbage');
  return (await metric(cdp, 'JSHeapUsedSize')) / 1024 / 1024;
};

/** Chooses a theme radio and resolves with the ms until `data-theme` shows it (the commit). */
const choose = (page: Page, id: Theme): Promise<number> =>
  page.evaluate(
    (theme) =>
      new Promise<number>((resolve, reject) => {
        const root = document.documentElement;
        const t0 = performance.now();
        if (root.dataset.theme === theme) {
          resolve(0); // already active: no change to wait for
          return;
        }
        const timer = window.setTimeout(() => {
          obs.disconnect();
          reject(new Error(`theme ${theme} was not applied within 10 s`));
        }, 10_000);
        const obs = new MutationObserver(() => {
          if (root.dataset.theme === theme) {
            obs.disconnect();
            window.clearTimeout(timer);
            resolve(performance.now() - t0);
          }
        });
        obs.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
        const radio = document.querySelector<HTMLInputElement>(
          `input[name="theme"][value="${theme}"]`,
        );
        if (radio === null) throw new Error('no such theme card');
        radio.click();
      }),
    id,
  );

test('per theme: frame time, idle CPU and heap', async () => {
  test.setTimeout(600_000);
  const results: Record<string, unknown> = {};
  const checks: { theme: Theme; p95A: number; p95B: number; idle: number }[] = [];
  for (const theme of THEMES) {
    const { page, cdp, app } = await launch(theme);
    await play(page, app);
    const out: Record<string, unknown> = {};

    await startMash(page, 8); // A: the per-frame spawn cap, the worst case
    await page.waitForTimeout(3000);
    await takeFrames(page);
    const a0 = await metric(cdp, 'TaskDuration');
    await page.waitForTimeout(8000);
    const a1 = await metric(cdp, 'TaskDuration');
    const A = stats(await takeFrames(page));
    out.A_flood = { ...roundStats(A), mainThreadMsPerSecond: r(((a1 - a0) * 1000) / 8) };
    await stopMash(page);

    await page.waitForTimeout(3500); // B: a realistic fast mash
    await takeFrames(page);
    await startMash(page, 1);
    await page.waitForTimeout(2000);
    await takeFrames(page);
    const b0 = await metric(cdp, 'TaskDuration');
    await page.waitForTimeout(8000);
    const b1 = await metric(cdp, 'TaskDuration');
    const B = stats(await takeFrames(page));
    out.B_mash = { ...roundStats(B), mainThreadMsPerSecond: r(((b1 - b0) * 1000) / 8) };

    await page.waitForTimeout(3000); // C: heap over a soak of mixed mashing
    const heap0 = await heapMb(cdp);
    const samples = [heap0];
    for (let s = 0; s < SOAK_S; s += 10) {
      await page.waitForTimeout(10_000);
      samples.push(await heapMb(cdp));
    }
    await stopMash(page);
    out.C_heap_mb = {
      soakSeconds: SOAK_S,
      start: r(heap0),
      end: r(samples.at(-1) ?? 0),
      samples: samples.map(r),
    };

    await page.waitForTimeout(13_000); // D: idle, the loop must sleep
    await takeFrames(page);
    const i0 = await metric(cdp, 'TaskDuration');
    await page.waitForTimeout(10_000);
    const i1 = await metric(cdp, 'TaskDuration');
    const idle = await takeFrames(page);
    out.D_idle_10s = {
      rafCallbacks: idle.length,
      mainThreadMsPerSecond: r(((i1 - i0) * 1000) / 10),
    };
    out.viewport = await page.evaluate(() => ({
      w: innerWidth,
      h: innerHeight,
      dpr: devicePixelRatio,
    }));

    results[theme] = out;
    checks.push({ theme, p95A: A.p95, p95B: B.p95, idle: idle.length });
    await ctx?.dispose();
    ctx = undefined;
  }
  console.log('PERF_THEMES ' + JSON.stringify(results, null, 2));
  for (const c of checks) {
    expect.soft(c.p95A, `${c.theme} flood p95 ≤ 6 ms`).toBeLessThanOrEqual(6);
    expect.soft(c.p95B, `${c.theme} mash p95 ≤ 4 ms`).toBeLessThanOrEqual(4);
    expect.soft(c.idle, `${c.theme} idle rAF callbacks`).toBe(0);
  }
});

test('theme switch: first load and cached, and the heap after 100 switches', async () => {
  test.setTimeout(300_000);
  const results: Record<string, unknown> = {};

  // First load: a fresh app per theme, Settings opened, the theme chosen at once.
  const first: Record<string, { commitMs: number; firstFrameMs: number }> = {};
  for (const theme of ['galaxy', 'ocean', 'farm'] as const) {
    const { page } = await launch('standard');
    await page.click('#settings');
    const commitMs = await choose(page, theme);
    await takeFrames(page);
    await page.keyboard.press('Escape'); // the sheet closes: the loop draws the new scene
    await page.waitForTimeout(600);
    const frames = await takeFrames(page);
    first[theme] = { commitMs: r(commitMs), firstFrameMs: r(frames[0] ?? NaN) };
    await ctx?.dispose();
    ctx = undefined;
  }
  results.first_load = first;

  // Cached: one session, every chunk already imported.
  const { page, cdp } = await launch('standard');
  await page.click('#settings');
  for (const t of ['galaxy', 'ocean', 'farm', 'standard'] as const) await choose(page, t); // warm-up
  const cached: Record<string, { commitMs: number[]; firstFrameMs: number[] }> = {};
  for (const theme of ['galaxy', 'ocean', 'farm', 'standard'] as const) {
    cached[theme] = { commitMs: [], firstFrameMs: [] };
    for (let i = 0; i < 5; i++) {
      const other: Theme = theme === 'galaxy' ? 'ocean' : 'galaxy';
      await choose(page, other);
      await page.waitForTimeout(150);
      const commit = await choose(page, theme);
      await takeFrames(page);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(450);
      const frames = await takeFrames(page);
      cached[theme]?.commitMs.push(r(commit));
      cached[theme]?.firstFrameMs.push(r(frames[0] ?? NaN));
      await page.click('#settings');
    }
  }
  results.cached = cached;

  // 100 switches (a scheme change every tenth), heap before and after.
  const order: Theme[] = ['galaxy', 'ocean', 'farm', 'standard'];
  const heapBefore = await heapMb(cdp);
  const commits: number[] = [];
  for (let i = 0; i < SWITCHES; i++) {
    commits.push(await choose(page, order[i % 4] ?? 'galaxy'));
    if (i % 10 === 9) {
      const schemes = ['pastel', 'night', 'bright'] as const;
      await page
        .locator(`input[name="scheme"][value="${schemes[((i / 10) | 0) % 3] ?? 'bright'}"]`)
        .check({ force: true });
    }
  }
  await page.waitForTimeout(500);
  const heapAfter = await heapMb(cdp);
  results.hundred_switches = {
    switches: SWITCHES,
    heapBeforeMb: r(heapBefore),
    heapAfterMb: r(heapAfter),
    commitMs: roundStats(stats(commits)),
  };
  console.log('PERF_THEMES ' + JSON.stringify(results, null, 2));

  for (const [theme, v] of Object.entries(first)) {
    expect
      .soft(v.commitMs + v.firstFrameMs, `${theme} first load ≤ 400 ms`)
      .toBeLessThanOrEqual(400);
  }
  for (const [theme, v] of Object.entries(cached)) {
    const worst = Math.max(...v.commitMs.map((c, i) => c + (v.firstFrameMs[i] ?? 0)));
    expect.soft(worst, `${theme} cached switch ≤ 100 ms (worst of 5)`).toBeLessThanOrEqual(100);
  }
  expect
    .soft(heapAfter - heapBefore, 'heap returns to baseline after 100 switches')
    .toBeLessThan(3);
});
