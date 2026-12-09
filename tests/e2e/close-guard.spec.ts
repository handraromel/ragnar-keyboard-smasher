import { expect, test } from '@playwright/test';
import { appState, launchApp, play, windowFacts, type Launched } from './fixtures';

let ctx: Launched | undefined;
test.afterEach(async () => {
  await ctx?.dispose();
  ctx = undefined;
});

test('while locked: win.close() and app.quit() are refused', async () => {
  ctx = await launchApp();
  const { app, page } = ctx;
  await play(page, app);

  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0]?.close();
  });
  await app.evaluate(({ app: electronApp }) => {
    electronApp.quit();
  });
  await page.waitForTimeout(500);

  const facts = await windowFacts(app);
  expect(facts).toMatchObject({ count: 1, kiosk: true, fullScreen: true });
  expect(await appState(page)).toBe('Locked');
});

test('while locked: a quit request from the renderer is refused by main', async () => {
  ctx = await launchApp();
  const { app, page } = ctx;
  await play(page, app);

  const outcome = await page.evaluate(async () => {
    try {
      await window.ragnarShell?.quit();
      return 'resolved';
    } catch (err) {
      return err instanceof Error ? err.message : String(err);
    }
  });
  expect(outcome).toContain('Cannot quit while locked');
  await page.waitForTimeout(300);
  expect((await windowFacts(app)).count).toBe(1);
});

test('while locked: browser and window shortcuts, mouse buttons and wheel change nothing', async () => {
  ctx = await launchApp();
  const { app, page } = ctx;
  await play(page, app);
  const before = await windowFacts(app);

  for (const combo of [
    'Control+r',
    'Control+Shift+r',
    'F5',
    'F11',
    'F12',
    'Control+w',
    'Control+q',
    'Control+Equal',
    'Control+Minus',
    'Control+0',
    'Alt+ArrowLeft',
    'Alt',
    'Tab',
    'Space',
    'Backspace',
  ]) {
    await page.keyboard.press(combo);
  }
  await page.mouse.click(300, 300, { button: 'right' });
  await page.mouse.click(300, 300, { button: 'middle' });
  await page.mouse.wheel(0, 400);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -400);
  await page.keyboard.up('Control');
  await page.waitForTimeout(500);

  expect(await appState(page)).toBe('Locked');
  const after = await windowFacts(app);
  expect(after).toMatchObject({ count: 1, kiosk: true, fullScreen: true, zoom: 1 });
  expect(after.url).toBe(before.url);
});

test('in the menu, the Quit button quits the app', async () => {
  ctx = await launchApp();
  const { app, page } = ctx;
  await expect(page.locator('#quit')).toBeVisible();
  const closed = app.waitForEvent('close');
  await page.click('#quit');
  await closed;
});

test('renderer crash: reloads, stays in kiosk, and resumes as Locked', async () => {
  ctx = await launchApp();
  const { app, page } = ctx;
  await play(page, app);

  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0]?.webContents.forcefullyCrashRenderer();
  });
  // Playwright's Page stays bound to the crashed target, so ask the app from main instead.
  const rendererState = async (): Promise<string | null> => {
    try {
      return await app.evaluate(
        ({ BrowserWindow }) =>
          BrowserWindow.getAllWindows()[0]?.webContents.executeJavaScript(
            'document.body?.dataset.state ?? null',
          ) as Promise<string | null>,
      );
    } catch {
      return null; // the frame is gone while the renderer restarts: keep polling
    }
  };
  await expect.poll(rendererState, { timeout: 15_000 }).toBe('Locked');
  expect(await windowFacts(app)).toMatchObject({ count: 1, kiosk: true, fullScreen: true });
});
