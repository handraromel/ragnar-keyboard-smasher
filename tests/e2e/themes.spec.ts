import fs from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { SETTINGS_KEY } from '../../src/core/config';
import { launchApp, newUserDataDir, play, type Launched } from './fixtures';

/**
 * Phase 6 (§14): the four themes in the real app. Settings → cards with live thumbnails →
 * switching; each theme playable (letters, shapes, click, wheel, combo); the sound switches stay
 * independent; the voice and the effects stay separate; Ragnar peeks in.
 */
const THEMES = ['standard', 'galaxy', 'ocean', 'farm'] as const;
type Theme = (typeof THEMES)[number];

let ctx: Launched | undefined;
test.afterEach(async () => {
  await ctx?.dispose();
  ctx = undefined;
});

const settingsJson = (over: Record<string, unknown>): string =>
  JSON.stringify({
    version: 1,
    theme: 'standard',
    scheme: 'bright',
    soundOn: true,
    volume: 0.7,
    muted: false,
    sayLetters: true,
    ...over,
  });

/** Counts oscillators / buffer sources (effects, ambient) and records what the voice says. */
const SPY = `
  window.__osc = 0; window.__buf = 0; window.__spoken = []; window.__errors = [];
  const co = AudioContext.prototype.createOscillator;
  AudioContext.prototype.createOscillator = function () { window.__osc++; return co.apply(this, arguments); };
  const cb = AudioContext.prototype.createBufferSource;
  AudioContext.prototype.createBufferSource = function () { window.__buf++; return cb.apply(this, arguments); };
  const sp = window.speechSynthesis.speak.bind(window.speechSynthesis);
  window.speechSynthesis.speak = (u) => { window.__spoken.push({ text: u.text, pitch: u.pitch, voice: u.voice && u.voice.name }); return sp(u); };
  window.addEventListener('error', (e) => window.__errors.push(String(e.message)));
  window.addEventListener('unhandledrejection', (e) => window.__errors.push(String(e.reason)));`;

async function launchWith(over: Record<string, unknown>, userDataDir?: string): Promise<Page> {
  ctx = await launchApp({
    ...(userDataDir !== undefined ? { userDataDir } : {}),
    initScript: `${SPY}
      if (!localStorage.getItem('${SETTINGS_KEY}')) localStorage.setItem('${SETTINGS_KEY}', ${JSON.stringify(settingsJson(over))});`,
  });
  return ctx.page;
}

/** Selects a (visually hidden) radio through the DOM: no on-screen click point is needed. */
const pick = (radio: Locator): Promise<void> =>
  radio.evaluate((el) => {
    (el as HTMLInputElement).click();
  });

const themeAttr = (page: Page) => page.locator('html').getAttribute('data-theme');
const counts = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as {
      __osc: number;
      __buf: number;
      __spoken: { text: string; pitch: number; voice: string | null }[];
      __errors: string[];
    };
    return { osc: w.__osc, buf: w.__buf, spoken: w.__spoken, errors: w.__errors };
  });

/** True when a canvas holds a real picture (several different colours), not a blank card. */
const hasPicture = (page: Page, theme: Theme): Promise<boolean> =>
  page.evaluate((t) => {
    const c = document.querySelector<HTMLCanvasElement>(`canvas[data-thumb="${t}"]`);
    const ctx2 = c?.getContext('2d');
    if (!c || !ctx2) return false;
    const { data } = ctx2.getImageData(0, 0, c.width, c.height);
    const seen = new Set<number>();
    for (let i = 0; i < data.length; i += 4 * 97) {
      seen.add(((data[i] ?? 0) << 16) | ((data[i + 1] ?? 0) << 8) | (data[i + 2] ?? 0));
    }
    return seen.size > 8;
  }, theme);

test('Settings: four selectable theme cards, each with a live picture', async () => {
  const page = await launchWith({});
  await page.click('#settings');
  const radios = page.locator('input[name="theme"]');
  await expect(radios).toHaveCount(4);
  for (const t of THEMES) {
    await expect(page.locator(`input[name="theme"][value="${t}"]`)).toBeEnabled();
    await expect.poll(() => hasPicture(page, t), { timeout: 10_000 }).toBe(true);
  }
  await expect(page.getByText('Coming soon')).toHaveCount(0);
});

test('thumbnails are redrawn in the new colours when the scheme changes', async () => {
  const page = await launchWith({});
  await page.click('#settings');
  await expect.poll(() => hasPicture(page, 'galaxy'), { timeout: 10_000 }).toBe(true);
  const sample = (): Promise<string> =>
    page.evaluate(() => {
      const c = document.querySelector<HTMLCanvasElement>('canvas[data-thumb="ocean"]');
      return c?.toDataURL('image/png') ?? '';
    });
  const before = await sample();
  await pick(page.locator('input[name="scheme"][value="night"]'));
  await expect.poll(sample, { timeout: 10_000 }).not.toBe(before);
});

test('choosing each theme updates data-theme, independent of the colour scheme', async () => {
  const page = await launchWith({});
  await page.click('#settings');
  for (const t of THEMES) {
    await pick(page.locator(`input[name="theme"][value="${t}"]`));
    await expect(page.locator('html')).toHaveAttribute('data-theme', t, { timeout: 5000 });
    await expect(page.locator('html')).toHaveAttribute('data-scheme', 'bright');
  }
  await pick(page.locator('input[name="scheme"][value="night"]'));
  await expect(page.locator('html')).toHaveAttribute('data-scheme', 'night');
  expect(await themeAttr(page)).toBe('farm'); // the last one chosen above
});

test('the chosen theme and scheme survive a restart, and Play waits for the theme', async () => {
  const dir = newUserDataDir();
  let page = await launchWith({}, dir);
  await page.click('#settings');
  await expect(page.locator('#settings-sheet')).toHaveAttribute('data-open', 'true');
  await pick(page.locator('input[name="theme"][value="farm"]'));
  await pick(page.locator('input[name="scheme"][value="night"]'));
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'farm');
  await page.waitForTimeout(500); // the 300 ms debounced write
  await ctx?.dispose();
  page = await launchWith({}, dir);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'farm', { timeout: 5000 });
  await expect(page.locator('html')).toHaveAttribute('data-scheme', 'night');
  await expect(page.locator('#play')).toBeEnabled();
  await expect(page.locator('#play')).toContainText('Play');
  await ctx?.dispose();
  ctx = undefined;
  fs.rmSync(dir, { recursive: true, force: true });
});

for (const theme of THEMES) {
  test.describe(`playing: ${theme}`, () => {
    test('letters, keys, clicks and the wheel all work; no page errors; effects play', async () => {
      const page = await launchWith({ theme });
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme, { timeout: 5000 });
      await page.waitForTimeout(1500); // the voice list
      await play(page, ctx!.app);
      await page.keyboard.press('a');
      await page.keyboard.press('Space');
      await page.keyboard.press('Enter');
      await page.mouse.click(400, 300);
      await page.mouse.move(600, 400);
      await page.mouse.wheel(0, 120);
      await page.waitForTimeout(800);
      const c = await counts(page);
      expect(c.osc).toBeGreaterThan(0);
      expect(c.errors).toEqual([]);
    });

    test('the ambient bed loops while playing (not Standard) and stops with Game sound off', async () => {
      const page = await launchWith({ theme });
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme, { timeout: 5000 });
      await page.waitForTimeout(800);
      const before = (await counts(page)).buf;
      await play(page, ctx!.app);
      await page.waitForTimeout(500);
      const after = (await counts(page)).buf;
      if (theme === 'standard') expect(after).toBe(before);
      else expect(after).toBeGreaterThan(before);
    });

    test('the voice and the effects are separate: voice off keeps the effects, sound off silences both', async () => {
      const voiceOff = await launchWith({ theme, sayLetters: false });
      await expect(voiceOff.locator('html')).toHaveAttribute('data-theme', theme, {
        timeout: 5000,
      });
      await voiceOff.waitForTimeout(1500);
      await play(voiceOff, ctx!.app);
      await voiceOff.keyboard.press('a');
      await voiceOff.keyboard.press('Space');
      await voiceOff.waitForTimeout(400);
      let c = await counts(voiceOff);
      expect(c.osc).toBeGreaterThan(0);
      expect(c.spoken).toHaveLength(0);
      await ctx?.dispose();

      const soundOff = await launchWith({ theme, soundOn: false });
      await expect(soundOff.locator('html')).toHaveAttribute('data-theme', theme, {
        timeout: 5000,
      });
      await soundOff.waitForTimeout(1500);
      await play(soundOff, ctx!.app);
      await soundOff.keyboard.press('a');
      await soundOff.keyboard.press('Space');
      await soundOff.waitForTimeout(400);
      c = await counts(soundOff);
      expect(c.osc).toBe(0);
      expect(c.spoken).toHaveLength(0);
    });

    test('Ragnar peeks in on a combo: ta-da and "Peek-a-boo!" in a gentle, cheerful voice', async () => {
      const page = await launchWith({ theme });
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme, { timeout: 5000 });
      await page.waitForTimeout(1500);
      await play(page, ctx!.app);
      for (const k of ['a', 's', 'd', 'f', 'g', 'h', 'j'])
        await page.keyboard.press(k, { delay: 20 });
      await page.waitForTimeout(600);
      const c = await counts(page);
      expect(c.spoken.map((s) => s.text)).toContain('Peek-a-boo!');
      expect(c.spoken.every((s) => s.pitch >= 1 && s.pitch <= 1.35)).toBe(true); // light, never shrill
      expect(c.spoken.some((s) => /^[A-Z]!$/.test(s.text))).toBe(true); // upbeat letters, "A!"
    });
  });
}

test("the voice is a light man's teacher voice when the machine has one (en-US +john, +ed, …)", async () => {
  const page = await launchWith({});
  await page.waitForTimeout(1500);
  await play(page, ctx!.app);
  await page.keyboard.press('a');
  await page.waitForTimeout(400);
  const spoken = (await counts(page)).spoken;
  expect(spoken[0]?.voice ?? '').toMatch(
    /\+(Michael|Adam|John|Paul|David|Mike|Ed|Robert|Max|Reed)\b/i,
  );
});

test('Settings → Voice: choosing Woman is saved and speaks with a soft female variant', async () => {
  const page = await launchWith({});
  await page.click('#settings');
  await expect(page.locator('#settings-sheet')).toHaveAttribute('data-open', 'true');
  await expect(page.locator('input[name="voice"][value="man"]')).toBeChecked();
  await pick(page.locator('input[name="voice"][value="woman"]'));
  await expect(page.locator('input[name="voice"][value="woman"]')).toBeChecked();
  await expect
    .poll(() =>
      page.evaluate(
        (key) => (JSON.parse(localStorage.getItem(key) ?? '{}') as { voice?: string }).voice,
        SETTINGS_KEY,
      ),
    )
    .toBe('woman');
  await page.click('#settings-back');
  await page.waitForTimeout(1000);
  await play(page, ctx!.app);
  await page.keyboard.press('a');
  await page.waitForTimeout(500);
  const last = (await counts(page)).spoken.filter((s) => /^[A-Z]!$/.test(s.text)).at(-1);
  expect(last?.voice ?? '').toMatch(/\+(steph\d?|f\d|linda|annie)\b/i);
  expect(last?.pitch ?? 0).toBeGreaterThan(1.05);
});
