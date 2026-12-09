import { expect, test } from '@playwright/test';
import { appState, expectState, launchApp, play, windowFacts, type Launched } from './fixtures';

let ctx: Launched | undefined;
test.afterEach(async () => {
  await ctx?.dispose();
  ctx = undefined;
});

test('holding Esc for 10 s (real time) leaves play and kiosk; 9 s does not', async () => {
  ctx = await launchApp();
  const { app, page } = ctx;
  await play(page, app);
  expect(await windowFacts(app)).toMatchObject({ kiosk: true, fullScreen: true });

  // A real-time hold on a shared desktop: record anything that would cancel it (focus loss, a hidden
  // page, another key) so a failure says why instead of just "still Locked".
  await page.evaluate(() => {
    const log: string[] = [];
    const t0 = performance.now();
    const note = (what: string): number =>
      log.push(`${Math.round(performance.now() - t0)} ms ${what}`);
    window.addEventListener('blur', () => note('blur'), true);
    document.addEventListener('visibilitychange', () =>
      note(`visibility ${document.visibilityState}`),
    );
    window.addEventListener(
      'keydown',
      (e) => note(`keydown ${e.code}${e.repeat ? ' (repeat)' : ''}`),
      true,
    );
    window.addEventListener('keyup', (e) => note(`keyup ${e.code}`), true);
    (window as unknown as { __escLog: string[] }).__escLog = log;
  });
  await page.keyboard.down('Escape');
  await page.waitForTimeout(9000);
  expect(await appState(page)).toBe('Locked'); // 9 s: still locked
  try {
    await expectState(page, 'Menu', 4000); // crosses 10 s
  } catch (err) {
    const log = await page.evaluate(() => (window as unknown as { __escLog: string[] }).__escLog);
    const seen =
      log.length > 1
        ? log.slice(0, 12).join('; ')
        : 'only the initial keydown: no blur, no other key';
    throw new Error(
      `hold did not exit. Any key other than Esc cancels a hold by design, so check for real key presses on this machine during the 13 s run (hands off the keyboard). Events during the hold: ${seen}`,
      { cause: err },
    );
  }
  await expect.poll(async () => (await windowFacts(app)).kiosk).toBe(false);
  expect((await windowFacts(app)).fullScreen).toBe(false);
  await page.keyboard.up('Escape');
});

test.describe('with a fake clock', () => {
  test.beforeEach(async () => {
    ctx = await launchApp({ fakeClock: true });
    await play(ctx.page, ctx.app);
  });

  test('exactly 10 s exits to the menu', async () => {
    const { page, app } = ctx!;
    await page.keyboard.down('Escape');
    await page.clock.runFor(9900);
    expect(await appState(page)).toBe('Locked');
    await page.clock.runFor(300);
    await expectState(page, 'Menu');
    await expect.poll(async () => (await windowFacts(app)).kiosk).toBe(false);
  });

  test('releasing Esc at 9 s keeps the lock', async () => {
    const { page } = ctx!;
    await page.keyboard.down('Escape');
    await page.clock.runFor(9000);
    await page.keyboard.up('Escape');
    await page.clock.runFor(3000);
    expect(await appState(page)).toBe('Locked');
  });

  test('another key at 9 s cancels the hold', async () => {
    const { page } = ctx!;
    await page.keyboard.down('Escape');
    await page.clock.runFor(9000);
    await page.keyboard.press('a');
    await page.clock.runFor(3000);
    expect(await appState(page)).toBe('Locked');
  });

  test('a click at 9 s cancels the hold', async () => {
    const { page } = ctx!;
    await page.keyboard.down('Escape');
    await page.clock.runFor(9000);
    await page.mouse.click(200, 200);
    await page.clock.runFor(3000);
    expect(await appState(page)).toBe('Locked');
  });

  test('tapping Esc 20 times does nothing', async () => {
    const { page } = ctx!;
    for (let i = 0; i < 20; i++) {
      await page.keyboard.press('Escape');
      await page.clock.runFor(100);
    }
    await page.clock.runFor(3000);
    expect(await appState(page)).toBe('Locked');
  });

  test('key repeats that stop without a keyup cancel the hold (stuck-key protection)', async () => {
    const { page } = ctx!;
    await page.keyboard.down('Escape');
    await page.keyboard.down('Escape'); // second down = auto-repeat
    await page.clock.runFor(1500); // > ESC_REPEAT_GAP_MS with no further repeat
    await page.clock.runFor(10_000);
    expect(await appState(page)).toBe('Locked');
  });
});
