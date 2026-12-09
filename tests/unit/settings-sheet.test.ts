// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SPEECH_UNAVAILABLE_NOTE, type SpeechStatus } from '../../src/audio/speech';
import { DEFAULT_SETTINGS, SettingsStore } from '../../src/core/settings';
import type { ProfileStore } from '../../src/profile/profile-store';
import { BackStack } from '../../src/ui/back-stack';
import type { ProfileEditor } from '../../src/ui/profile-editor';
import { SettingsSheet } from '../../src/ui/settings-sheet';

import html from '../../index.html?raw';

/** The real markup (minus scripts), so the test sees the same ids and roles as the app. */
function loadMarkup(): void {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const nodes = [...doc.body.children]
    .filter((el) => el.tagName !== 'SCRIPT')
    .map((el) => document.importNode(el, true));
  document.body.replaceChildren(...nodes);
}

function setup(initial: SpeechStatus = { state: 'unknown' }) {
  loadMarkup();
  const settings = new SettingsStore({
    storage: null,
    setTimeout: () => 0,
    clearTimeout: () => undefined,
    report: vi.fn(),
  });
  let status = initial;
  const speechListeners = new Set<(s: SpeechStatus) => void>();
  const speech = {
    get status() {
      return status;
    },
    subscribe: (fn: (s: SpeechStatus) => void) => {
      speechListeners.add(fn);
      return () => speechListeners.delete(fn);
    },
  };
  const editor = { choose: vi.fn(), useDefault: vi.fn(() => Promise.resolve()) };
  const store = { url: 'default.svg', subscribe: () => () => undefined };
  const onVolumeCommit = vi.fn();
  const sheet = new SettingsSheet({
    settings,
    speech,
    store: store as unknown as ProfileStore,
    editor: editor as unknown as ProfileEditor,
    back: new BackStack(),
    onVolumeCommit,
  });
  const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
  const setSpeech = (s: SpeechStatus): void => {
    status = s;
    speechListeners.forEach((fn) => {
      fn(s);
    });
  };
  const change = (el: HTMLInputElement, props: Partial<HTMLInputElement>): void => {
    Object.assign(el, props);
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };
  return { settings, sheet, editor, onVolumeCommit, $, setSpeech, change };
}

describe('SettingsSheet', () => {
  beforeEach(() => {
    document.body.replaceChildren();
  });

  it('shows the current settings in every control', () => {
    const { $ } = setup();
    expect($<HTMLInputElement>('sound-on').checked).toBe(true);
    expect($<HTMLInputElement>('volume').value).toBe('70');
    expect($<HTMLInputElement>('mute').checked).toBe(false);
    expect(document.querySelector<HTMLInputElement>('input[name="scheme"]:checked')?.value).toBe(
      'bright',
    );
    expect(document.querySelector<HTMLInputElement>('input[name="theme"]:checked')?.value).toBe(
      'standard',
    );
  });

  it('all four theme cards can be chosen, each with a thumbnail canvas', () => {
    const { settings, change } = setup();
    const radios = [...document.querySelectorAll<HTMLInputElement>('input[name="theme"]')];
    expect(radios.map((r) => r.value)).toEqual(['standard', 'galaxy', 'ocean', 'farm']);
    expect(radios.every((r) => !r.disabled)).toBe(true);
    expect(document.querySelectorAll('canvas[data-thumb]')).toHaveLength(4);
    const ocean = document.querySelector<HTMLInputElement>('input[name="theme"][value="ocean"]');
    if (ocean === null) throw new Error('no ocean card');
    change(ocean, { checked: true });
    expect(settings.current.theme).toBe('ocean');
  });

  it('colour chips update the scheme setting', () => {
    const { settings, change } = setup();
    const night = document.querySelector<HTMLInputElement>('input[name="scheme"][value="night"]')!;
    change(night, { checked: true });
    expect(settings.current.scheme).toBe('night');
  });

  it('Game sound, Mute and Say letter names are three independent settings', () => {
    const { settings, $, change } = setup();
    change($<HTMLInputElement>('say-letters'), { checked: false });
    expect(settings.current).toMatchObject({ sayLetters: false, soundOn: true, muted: false });
    change($<HTMLInputElement>('mute'), { checked: true });
    expect(settings.current).toMatchObject({ sayLetters: false, soundOn: true, muted: true });
    change($<HTMLInputElement>('sound-on'), { checked: false });
    expect(settings.current).toMatchObject({ soundOn: false, muted: true, sayLetters: false });
  });

  it('the volume slider updates volume live and plays a sample when released', () => {
    const { settings, $, onVolumeCommit } = setup();
    const v = $<HTMLInputElement>('volume');
    v.value = '25';
    v.dispatchEvent(new Event('input', { bubbles: true }));
    expect(settings.current.volume).toBe(0.25);
    expect(onVolumeCommit).not.toHaveBeenCalled();
    v.dispatchEvent(new Event('change', { bubbles: true }));
    expect(onVolumeCommit).toHaveBeenCalledOnce();
  });

  it('the music switch and slider write their settings; the slider is disabled while music is off', () => {
    const { $, settings, change } = setup();
    expect($<HTMLInputElement>('music-on').checked).toBe(true);
    expect($<HTMLInputElement>('music-volume').value).toBe('50');
    const v = $<HTMLInputElement>('music-volume');
    v.value = '30';
    v.dispatchEvent(new Event('input', { bubbles: true }));
    expect(settings.current.musicVolume).toBe(0.3);
    change($<HTMLInputElement>('music-on'), { checked: false });
    expect(settings.current.musicOn).toBe(false);
    expect(v.disabled).toBe(true);
  });

  it('muting keeps the volume (unmute restores it)', () => {
    const { settings, $, change } = setup();
    change($<HTMLInputElement>('mute'), { checked: true });
    expect(settings.current.volume).toBe(0.7);
    expect($<HTMLInputElement>('volume').value).toBe('70');
  });

  it('no voices: the voice toggle is disabled with the install note, and follows speech status (§9)', () => {
    const { $, setSpeech, settings } = setup({
      state: 'unavailable',
      note: SPEECH_UNAVAILABLE_NOTE,
    });
    const say = $<HTMLInputElement>('say-letters');
    expect(say.disabled).toBe(true);
    expect(say.checked).toBe(false);
    expect($('say-note').hidden).toBe(false);
    expect($('say-note').textContent).toBe('Letter voices need the speech-dispatcher package');
    expect(say.getAttribute('aria-describedby')).toBe('say-note');
    expect(settings.current.sayLetters).toBe(true); // the preference itself is not overwritten

    setSpeech({ state: 'available', voice: 'English' });
    expect(say.disabled).toBe(false);
    expect(say.checked).toBe(true);
    expect($('say-note').hidden).toBe(true);
  });

  it('the effects switches stay usable when there is no voice', () => {
    const { $ } = setup({ state: 'unavailable', note: SPEECH_UNAVAILABLE_NOTE });
    expect($<HTMLInputElement>('sound-on').disabled).toBe(false);
    expect($<HTMLInputElement>('mute').disabled).toBe(false);
    expect($<HTMLInputElement>('volume').disabled).toBe(false);
  });

  it('opens with focus on the first control, hides the menu from the page, and closes back to the opener', () => {
    const { sheet, $ } = setup();
    const opener = $<HTMLButtonElement>('settings');
    sheet.open(opener);
    expect(sheet.isOpen).toBe(true);
    expect(document.activeElement).toBe($('choose-photo'));
    expect($('menu').inert).toBe(true);
    expect($('settings-sheet').inert).toBe(false);
    sheet.close();
    expect(sheet.isOpen).toBe(false);
    expect(document.activeElement).toBe(opener);
    expect($('menu').inert).toBe(false);
    expect($('settings-sheet').inert).toBe(true);
  });

  it('"Reset all settings" needs two taps; one tap only arms it', () => {
    const { settings, sheet, $, editor } = setup();
    settings.update({ scheme: 'night', volume: 0.1 });
    sheet.open($('settings'));
    const reset = $<HTMLButtonElement>('reset-settings');
    reset.click();
    expect(reset.textContent).toBe('Tap again to reset');
    expect(settings.current.scheme).toBe('night');
    reset.click();
    expect(settings.current).toEqual(DEFAULT_SETTINGS);
    expect(editor.useDefault).toHaveBeenCalledOnce();
    expect(reset.textContent).toBe('Reset all settings');
  });

  it('shows and clears the inline photo message', () => {
    const { sheet, $ } = setup();
    sheet.showPhotoMessage('Please choose a JPG, PNG, or WebP photo under 15 MB.');
    expect($('photo-error').hidden).toBe(false);
    expect($('photo-error').textContent).toContain('15 MB');
    sheet.showPhotoMessage(null);
    expect($('photo-error').hidden).toBe(true);
  });
});
