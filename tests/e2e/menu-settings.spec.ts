import fs from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { expectState, launchApp, newUserDataDir, play, type Launched } from './fixtures';

let ctx: Launched | undefined;
let dirs: string[] = [];
test.afterEach(async () => {
  await ctx?.dispose();
  ctx = undefined;
  for (const d of dirs) fs.rmSync(d, { recursive: true, force: true });
  dirs = [];
});

const SETTINGS_KEY = 'ragnar.settings.v1';
const storedSettings = (page: Page): Promise<Record<string, unknown> | null> =>
  page.evaluate((key) => {
    const raw = localStorage.getItem(key);
    return raw === null ? null : (JSON.parse(raw) as Record<string, unknown>);
  }, SETTINGS_KEY);

/** A real JPEG with a fake EXIF/GPS APP1 segment spliced in, made inside the page. */
async function jpegWithGps(page: Page, w = 300, h = 200): Promise<Buffer> {
  const base64 = await page.evaluate(
    async ([cw, ch]) => {
      const c = document.createElement('canvas');
      c.width = cw!;
      c.height = ch!;
      const ctx2 = c.getContext('2d')!;
      const g = ctx2.createLinearGradient(0, 0, cw!, ch!);
      g.addColorStop(0, '#f00');
      g.addColorStop(1, '#00f');
      ctx2.fillStyle = g;
      ctx2.fillRect(0, 0, cw!, ch!);
      const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.9));
      const bytes = new Uint8Array(await blob!.arrayBuffer());
      let bin = '';
      bytes.forEach((b) => (bin += String.fromCharCode(b)));
      return btoa(bin);
    },
    [w, h],
  );
  const jpeg = Buffer.from(base64, 'base64');
  const payload = Buffer.from(
    'Exif\0\0GPSLatitude 52.5200 N GPSLongitude 13.4050 E CameraMake Ragnar',
  );
  const seg = Buffer.alloc(4 + payload.length);
  seg.writeUInt16BE(0xffe1, 0);
  seg.writeUInt16BE(payload.length + 2, 2);
  payload.copy(seg, 4);
  return Buffer.concat([jpeg.subarray(0, 2), seg, jpeg.subarray(2)]); // right after SOI
}

async function openSettings(page: Page): Promise<void> {
  await page.click('#settings');
  await expect(page.locator('#settings-sheet')).toHaveAttribute('data-open', 'true');
}

test('menu: avatar, title, Play focused, Settings, Quit; the ambient canvas fills the window', async () => {
  ctx = await launchApp();
  const { page } = ctx;
  await expect(page.locator('#title')).toHaveAttribute('aria-label', 'Ragnar');
  await expect(page.locator('#play')).toBeFocused();
  await expect(page.locator('#settings')).toBeEnabled();
  await expect(page.locator('#quit')).toBeVisible();
  await expect(page.locator('#web-chip')).toBeHidden();
  const avatar = page.locator('#avatar');
  await expect(avatar).toBeVisible();
  expect(await avatar.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(
    true,
  );
  const box = await page.locator('#game').boundingBox();
  const vp = await page.evaluate(() => [innerWidth, innerHeight]);
  expect([box?.width, box?.height]).toEqual(vp);
});

test('keyboard only: Tab / Enter / arrows / Space / Esc drive the menu and Settings', async () => {
  ctx = await launchApp();
  const { page } = ctx;
  await expect(page.locator('#play')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('#settings')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#settings-sheet')).toHaveAttribute('data-open', 'true');
  await expect(page.locator('#choose-photo')).toBeFocused(); // focus moves into the sheet

  // The menu behind the sheet is inert: Play cannot be reached or used.
  await expect(page.locator('#menu')).toHaveJSProperty('inert', true);
  await expect(page.locator('#play')).toBeDisabled();

  // Tab stays inside the sheet.
  const seen = new Set<string>();
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press('Tab');
    seen.add(await page.evaluate(() => document.activeElement?.id ?? ''));
  }
  expect(seen.has('play')).toBe(false);
  expect(seen.has('settings')).toBe(false);
  for (const id of ['use-default', 'sound-on', 'volume', 'mute', 'say-letters', 'reset-settings']) {
    expect(seen.has(id), id).toBe(true);
  }

  // Colours: arrow keys move through the radio group and apply at once.
  await page.locator('input[name="scheme"][value="bright"]').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('input[name="scheme"][value="pastel"]')).toBeChecked();
  await expect(page.locator('html')).toHaveAttribute('data-scheme', 'pastel');

  // Space toggles a switch; arrows change the volume.
  await page.locator('#sound-on').focus();
  await page.keyboard.press('Space');
  await expect(page.locator('#sound-on')).not.toBeChecked();
  await page.locator('#volume').focus();
  await page.keyboard.press('ArrowLeft');
  expect(Number(await page.locator('#volume').inputValue())).toBe(69);

  // Esc closes the sheet and returns focus to the button that opened it.
  await page.keyboard.press('Escape');
  await expect(page.locator('#settings-sheet')).toHaveAttribute('data-open', 'false');
  await expect(page.locator('#settings')).toBeFocused();
  await expect(page.locator('#play')).toBeEnabled();
});

test('screen reader: the menu and Settings expose names, roles and states', async () => {
  ctx = await launchApp();
  const { page } = ctx;
  await expect(page.locator('#menu')).toMatchAriaSnapshot(`
    - main "Ragnar":
      - img "Ragnar's profile picture"
      - button "Change profile picture"
      - heading "Ragnar" [level=1]
      - paragraph: the Keyboard Smasher
      - button "Play"
      - button "Settings"
      - text: Hold Esc for 10 seconds to leave play mode
      - button "Quit"
  `);
  await openSettings(page);
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Back to menu' })).toBeVisible();
  await expect(page.getByRole('switch', { name: 'Game sound' })).toBeChecked();
  await expect(page.getByRole('switch', { name: 'Mute' })).not.toBeChecked();
  await expect(page.getByRole('switch', { name: 'Say letter names' })).toBeVisible();
  await expect(page.getByRole('slider', { name: 'Volume' })).toHaveValue('70');
  await expect(page.getByRole('radio', { name: /Standard/ })).toBeChecked();
  await expect(page.getByRole('radio', { name: /Galaxy/ })).toBeEnabled();
  await expect(page.getByRole('radio', { name: /Bright/ })).toBeChecked();
  await expect(page.getByRole('radio', { name: /Night/ })).not.toBeChecked();
  await expect(page.getByRole('group', { name: 'Game theme' })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Colors' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reset all settings' })).toBeVisible();
  // While the sheet is open the menu is not part of the accessibility tree (inert).
  await expect(page.locator('#menu')).toHaveAttribute('inert', '');
});

test('settings persist across a restart; reset restores the defaults', async () => {
  const dir = newUserDataDir();
  dirs.push(dir);
  ctx = await launchApp({ userDataDir: dir });
  let { page } = ctx;
  await openSettings(page);
  await page.locator('input[name="scheme"][value="night"]').check();
  await page.locator('#sound-on').uncheck();
  await page.locator('#mute').check();
  await page.locator('#say-letters').uncheck();
  await page.locator('#volume').fill('35');
  await expect
    .poll(() => storedSettings(page))
    .toMatchObject({
      scheme: 'night',
      soundOn: false,
      muted: true,
      sayLetters: false,
      volume: 0.35,
    });
  await ctx.dispose();

  ctx = await launchApp({ userDataDir: dir });
  page = ctx.page;
  await expect(page.locator('html')).toHaveAttribute('data-scheme', 'night');
  await openSettings(page);
  await expect(page.locator('input[name="scheme"][value="night"]')).toBeChecked();
  await expect(page.locator('#sound-on')).not.toBeChecked();
  await expect(page.locator('#mute')).toBeChecked();
  await expect(page.locator('#volume')).toHaveValue('35');

  await page.click('#reset-settings');
  await expect(page.locator('#reset-settings')).toHaveText('Tap again to reset');
  await page.click('#reset-settings');
  await expect(page.locator('html')).toHaveAttribute('data-scheme', 'bright');
  await expect(page.locator('#sound-on')).toBeChecked();
  await expect(page.locator('#volume')).toHaveValue('70');
});

test('§9 corrupt settings: defaults and a "Settings were reset" toast', async () => {
  ctx = await launchApp({
    initScript: `if (!localStorage.getItem('${SETTINGS_KEY}')) localStorage.setItem('${SETTINGS_KEY}', '{broken');`,
  });
  const { page } = ctx;
  await expect(page.locator('#toast')).toHaveAttribute('data-show', 'true');
  await expect(page.locator('#toast')).toHaveText('Settings were reset');
  await expect(page.locator('html')).toHaveAttribute('data-scheme', 'bright');
});

test('§9 no speech voices: the voice toggle is disabled with the install note; effects switches are not', async () => {
  ctx = await launchApp({
    initScript: `Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: {
      getVoices: () => [], speak() {}, cancel() {}, addEventListener() {}, removeEventListener() {} } });`,
  });
  const { page } = ctx;
  await openSettings(page);
  const say = page.getByRole('switch', { name: 'Say letter names' });
  await expect(say).toBeDisabled({ timeout: 6000 }); // after the 2 s voice timeout
  await expect(page.locator('#say-note')).toHaveText(
    'Letter voices need the speech-dispatcher package',
  );
  await expect(page.getByRole('switch', { name: 'Game sound' })).toBeEnabled();
  await expect(page.getByRole('switch', { name: 'Mute' })).toBeEnabled();
});

test.describe('profile picture', () => {
  test('choose → crop → save: shown, stored as a 512×512 WebP without EXIF, survives a restart; Use default resets', async () => {
    const dir = newUserDataDir();
    dirs.push(dir);
    ctx = await launchApp({ userDataDir: dir });
    let { page } = ctx;
    const defaultSrc = await page.locator('#avatar').getAttribute('src');
    expect(defaultSrc).not.toMatch(/^blob:/);
    const file = await jpegWithGps(page);
    expect(file.includes(Buffer.from('GPSLatitude'))).toBe(true);

    await openSettings(page);
    await page.setInputFiles('#photo-input', {
      name: 'me.jpg',
      mimeType: 'image/jpeg',
      buffer: file,
    });
    await expect(page.locator('#cropper')).toHaveAttribute('open', '');
    // Move and zoom with the keyboard-reachable sliders.
    await page.locator('#crop-zoom').fill('200');
    await page.locator('#crop-x').fill('800');
    await page.click('#crop-save');
    await expect(page.locator('#cropper')).not.toHaveAttribute('open', '');
    await expect(page.locator('#avatar')).toHaveAttribute('src', /^blob:/);
    await expect(page.locator('#settings-avatar')).toHaveAttribute('src', /^blob:/);

    const stored = await page.evaluate(
      () =>
        new Promise<{ type: string; size: number; bytes: number[] } | null>((resolve, reject) => {
          const open = indexedDB.open('ragnar', 1);
          open.onerror = () => reject(new Error('indexedDB open failed'));
          open.onsuccess = () => {
            const get = open.result.transaction('profile').objectStore('profile').get('avatar');
            get.onsuccess = async () => {
              const rec = get.result as { blob: Blob } | undefined;
              if (!rec) return resolve(null);
              const buf = new Uint8Array(await rec.blob.arrayBuffer());
              resolve({ type: rec.blob.type, size: rec.blob.size, bytes: [...buf] });
            };
          };
        }),
    );
    expect(stored?.type).toBe('image/webp');
    const bytes = Buffer.from(stored?.bytes ?? []);
    expect(bytes.subarray(0, 4).toString()).toBe('RIFF');
    expect(bytes.includes(Buffer.from('GPS'))).toBe(false);
    expect(bytes.includes(Buffer.from('Exif'))).toBe(false);
    expect(bytes.includes(Buffer.from('Ragnar'))).toBe(false);
    const dims = await page.evaluate(async () => {
      const img = document.getElementById('avatar') as HTMLImageElement;
      await img.decode();
      return [img.naturalWidth, img.naturalHeight];
    });
    expect(dims).toEqual([512, 512]);
    await ctx.dispose();

    ctx = await launchApp({ userDataDir: dir });
    page = ctx.page;
    await expect(page.locator('#avatar')).toHaveAttribute('src', /^blob:/);

    await openSettings(page);
    await page.click('#use-default');
    await expect(page.locator('#avatar')).not.toHaveAttribute('src', /^blob:/);
  });

  test('the camera badge on the menu opens the picker and the crop dialog; Esc cancels and keeps the picture', async () => {
    ctx = await launchApp();
    const { page } = ctx;
    await page.emulateMedia({ reducedMotion: 'reduce' }); // the photo bobs forever otherwise
    const before = await page.locator('#avatar').getAttribute('src');
    const chooser = page.waitForEvent('filechooser');
    await page.click('#change-photo');
    await (
      await chooser
    ).setFiles({
      name: 'me.jpg',
      mimeType: 'image/jpeg',
      buffer: await jpegWithGps(page, 200, 300),
    });
    await expect(page.locator('#cropper')).toHaveAttribute('open', '');
    await page.keyboard.press('Escape'); // closes the cropper first, not the sheet
    await expect(page.locator('#cropper')).not.toHaveAttribute('open', '');
    await expect(page.locator('#avatar')).toHaveAttribute('src', before ?? '');
  });

  test('§9 wrong type and too large: the inline message, the picture is kept', async () => {
    ctx = await launchApp();
    const { page } = ctx;
    const before = await page.locator('#avatar').getAttribute('src');
    await openSettings(page);
    const msg = 'Please choose a JPG, PNG, or WebP photo under 15 MB.';
    await page.setInputFiles('#photo-input', {
      name: 'a.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('hi'),
    });
    await expect(page.locator('#photo-error')).toHaveText(msg);
    await page.setInputFiles('#photo-input', {
      name: 'big.png',
      mimeType: 'image/png',
      buffer: Buffer.alloc(16 * 1024 * 1024),
    });
    await expect(page.locator('#photo-error')).toHaveText(msg);
    await expect(page.locator('#avatar')).toHaveAttribute('src', before ?? '');
    await expect(page.locator('#cropper')).not.toHaveAttribute('open', '');
  });

  test('§9 a "photo" that is not an image: "couldn\'t be opened", the picture is kept', async () => {
    ctx = await launchApp();
    const { page } = ctx;
    const before = await page.locator('#avatar').getAttribute('src');
    await openSettings(page);
    await page.setInputFiles('#photo-input', {
      name: 'fake.png',
      mimeType: 'image/png',
      buffer: Buffer.from('definitely not a png'),
    });
    await expect(page.locator('#photo-error')).toHaveText(
      "This photo couldn't be opened. Try another one.",
    );
    await expect(page.locator('#avatar')).toHaveAttribute('src', before ?? '');
  });

  test('§9 IndexedDB write fails: the picture shows for the session and a toast says it will reset', async () => {
    ctx = await launchApp({
      initScript: `
        const real = IDBObjectStore.prototype.put;
        IDBObjectStore.prototype.put = function () {
          throw new DOMException('full', 'QuotaExceededError');
        };`,
    });
    const { page } = ctx;
    await openSettings(page);
    await page.setInputFiles('#photo-input', {
      name: 'me.jpg',
      mimeType: 'image/jpeg',
      buffer: await jpegWithGps(page),
    });
    await page.click('#crop-save');
    await expect(page.locator('#avatar')).toHaveAttribute('src', /^blob:/);
    await expect(page.locator('#toast')).toHaveText(
      "Photo couldn't be saved; it will reset when the app closes.",
    );
  });
});

test.describe('play and sound switches', () => {
  /** Counts oscillators (effects) and speak() calls (voice) from before the app starts. */
  const spy = `
    window.__osc = 0; window.__speak = 0;
    const co = AudioContext.prototype.createOscillator;
    AudioContext.prototype.createOscillator = function () { window.__osc++; return co.apply(this, arguments); };
    const sp = window.speechSynthesis.speak.bind(window.speechSynthesis);
    window.speechSynthesis.speak = (u) => { window.__speak++; return sp(u); };`;

  async function session(settings: Record<string, unknown>): Promise<Page> {
    ctx = await launchApp({
      initScript: `${spy}
        if (!localStorage.getItem('${SETTINGS_KEY}'))
          localStorage.setItem('${SETTINGS_KEY}', ${JSON.stringify(JSON.stringify({ version: 1, theme: 'standard', scheme: 'bright', soundOn: true, volume: 0.7, muted: false, sayLetters: true, ...settings }))});`,
    });
    await ctx.page.waitForTimeout(1500); // let the voice list load
    await play(ctx.page, ctx.app);
    return ctx.page;
  }
  const counts = (page: Page): Promise<{ osc: number; speak: number }> =>
    page.evaluate(() => ({
      osc: (window as unknown as { __osc: number }).__osc,
      speak: (window as unknown as { __speak: number }).__speak,
    }));

  test('defaults: a letter plays a tone and is spoken', async () => {
    const page = await session({});
    await page.keyboard.press('a');
    await page.waitForTimeout(400);
    const c = await counts(page);
    expect(c.osc).toBeGreaterThan(0);
    expect(c.speak).toBeGreaterThan(0);
  });

  test('"Say letter names" off: the voice is silent but the effects still play', async () => {
    const page = await session({ sayLetters: false });
    await page.keyboard.press('a');
    await page.keyboard.press('Space');
    await page.waitForTimeout(400);
    const c = await counts(page);
    expect(c.osc).toBeGreaterThan(0);
    expect(c.speak).toBe(0);
  });

  test('"Game sound" off: no effects and no voice', async () => {
    const page = await session({ soundOn: false });
    await page.keyboard.press('a');
    await page.keyboard.press('Space');
    await page.waitForTimeout(400);
    expect(await counts(page)).toEqual({ osc: 0, speak: 0 });
  });

  test('Mute: no effects and no voice, and the volume is kept', async () => {
    const page = await session({ muted: true, volume: 0.4 });
    await page.keyboard.press('a');
    await page.waitForTimeout(400);
    expect(await counts(page)).toEqual({ osc: 0, speak: 0 });
    expect((await storedSettings(page))?.volume).toBe(0.4);
  });

  test('Esc-hold ring: hidden for 2 s, visible after, gone on release; Play hides the menu', async () => {
    ctx = await launchApp();
    const { page, app } = ctx;
    await play(page, app);
    await expect(page.locator('#menu')).toBeHidden();
    await page.keyboard.down('Escape');
    await page.waitForTimeout(1000);
    await expect(page.locator('#esc-ring')).not.toHaveAttribute('data-show', 'true');
    await page.waitForTimeout(2000);
    await expect(page.locator('#esc-ring')).toHaveAttribute('data-show', 'true');
    const offset = await page
      .locator('#esc-ring-fill')
      .evaluate((el) => getComputedStyle(el).strokeDashoffset);
    expect(parseFloat(offset)).toBeLessThan(163.36);
    await page.keyboard.up('Escape');
    await expect(page.locator('#esc-ring')).toHaveAttribute('data-show', 'false');
    await expectState(page, 'Locked');
  });
});
