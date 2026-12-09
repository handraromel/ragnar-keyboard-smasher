import { expect, test } from '@playwright/test';
import { appState, expectState, launchApp, play, windowFacts, type Launched } from './fixtures';

let ctx: Launched | undefined;
test.beforeEach(async () => {
  ctx = await launchApp({ fakeClock: true });
  await play(ctx.page, ctx.app);
});
test.afterEach(async () => {
  await ctx?.dispose();
  ctx = undefined;
});

test('no input for 5 minutes returns to the menu and leaves kiosk', async () => {
  const { page, app } = ctx!;
  await page.clock.fastForward('04:59');
  expect(await appState(page)).toBe('Locked');
  await page.clock.fastForward('00:02');
  await expectState(page, 'Menu');
  await expect.poll(async () => (await windowFacts(app)).kiosk).toBe(false);
});

test('input at 4:59 keeps playing: the timer is re-armed, not reset', async () => {
  const { page } = ctx!;
  await page.clock.fastForward('04:59');
  await page.keyboard.press('a');
  await page.clock.fastForward('02:00'); // 7:00 total, 2:00 since the key
  expect(await appState(page)).toBe('Locked');
  await page.clock.fastForward('04:00'); // 11:00 total, 6:00 since the key
  await expectState(page, 'Menu');
});

test('mouse movement counts as input', async () => {
  const { page } = ctx!;
  await page.clock.fastForward('04:00');
  await page.mouse.move(300, 300);
  await page.mouse.move(320, 320);
  await page.clock.fastForward('02:00'); // 6:00 total, 2:00 since the move
  expect(await appState(page)).toBe('Locked');
});
