import type { Page } from '@playwright/test';

export interface Stats {
  frames: number;
  mean: number;
  p50: number;
  p95: number;
  p99: number;
  max: number;
}

export function stats(times: number[]): Stats {
  const s = [...times].sort((a, b) => a - b);
  const at = (q: number): number => s[Math.min(s.length - 1, Math.floor(q * s.length))] ?? 0;
  const mean = s.reduce((a, b) => a + b, 0) / Math.max(1, s.length);
  return { frames: s.length, mean, p50: at(0.5), p95: at(0.95), p99: at(0.99), max: s.at(-1) ?? 0 };
}

export const r = (n: number): number => Math.round(n * 1000) / 1000;

export function roundStats(s: Stats): Stats {
  return {
    frames: s.frames,
    mean: r(s.mean),
    p50: r(s.p50),
    p95: r(s.p95),
    p99: r(s.p99),
    max: r(s.max),
  };
}

export async function takeFrames(page: Page): Promise<number[]> {
  return page.evaluate(() => {
    const w = window as unknown as { __frames: number[] };
    return w.__frames.splice(0, w.__frames.length);
  });
}

/** Starts a synthetic mash: `perTick` key events every 16 ms plus pointer moves. */
export async function startMash(page: Page, perTick: number): Promise<void> {
  await page.evaluate((n) => {
    const w = window as unknown as { __mash?: number };
    const letters = 'ASDFGHJKLQWERTYUIOPZXCVBNM1234567890';
    let i = 0;
    w.__mash = window.setInterval(() => {
      for (let k = 0; k < n; k++) {
        const ch = letters[i++ % letters.length] ?? 'A';
        window.dispatchEvent(
          new KeyboardEvent('keydown', { code: `Key${ch}`, key: ch, cancelable: true }),
        );
      }
      window.dispatchEvent(
        new MouseEvent('pointermove', { clientX: (i * 37) % 1200, clientY: (i * 19) % 700 }),
      );
    }, 16);
  }, perTick);
}

export async function stopMash(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { __mash?: number };
    if (w.__mash !== undefined) clearInterval(w.__mash);
  });
}

/** Installs the test-only rAF wrapper that records each callback's duration (before the app boots). */
export const FRAME_TIMER = () => {
  const times: number[] = [];
  const native = window.requestAnimationFrame.bind(window);
  (window as unknown as Record<string, unknown>).__frames = times;
  window.requestAnimationFrame = (cb) =>
    native((t) => {
      const t0 = performance.now();
      cb(t);
      times.push(performance.now() - t0);
    });
};
