import { RESET_CONFIRM_MS } from '../core/config';
import type { SettingsStore } from '../core/settings';
import { SCHEMES, SCHEME_IDS, type SchemeId } from '../game/palette';
import type { SpeechStatus } from '../audio/speech';
import { SPEECH_UNAVAILABLE_NOTE } from '../audio/speech';
import type { ProfileStore } from '../profile/profile-store';
import type { BackStack } from './back-stack';
import { byId } from './dom';
import type { ProfileEditor } from './profile-editor';
import type { ThemeId } from '../themes/theme';
import type { ThemeThumbnails } from './theme-thumbnails';

export interface SettingsSheetDeps {
  settings: SettingsStore;
  speech: { readonly status: SpeechStatus; subscribe(fn: (s: SpeechStatus) => void): () => void };
  store: ProfileStore;
  editor: ProfileEditor;
  back: BackStack;
  /** The volume slider was released: play a short sound so the parent hears the level (§3.4). */
  onVolumeCommit: () => void;
  /** The voice was changed: say a short sample so the parent hears it. */
  onVoiceCommit?: () => void;
  /** Any control was used inside a user gesture: lets the audio engine unlock early (web). */
  onGesture?: () => void;
  /** The live thumbnails on the theme cards: drawn when the sheet opens and on a scheme change. */
  thumbnails?: Pick<ThemeThumbnails, 'refresh' | 'cancel'>;
}

/**
 * The Settings sheet (§3.4, §6.12). Changes apply at once through `settings.update` (this module
 * never writes storage). Theme cards and colour chips are native radio groups, the switches are
 * `role="switch"` checkboxes, the volume is a range input; so arrows, Space and screen readers
 * work without custom key handling. Focus moves to the first control on open and back to the
 * opener on close.
 */
export class SettingsSheet {
  readonly #sheet = byId('settings-sheet', HTMLElement);
  readonly #menu = byId('menu', HTMLElement);
  readonly #d: SettingsSheetDeps;
  readonly #soundOn = byId('sound-on', HTMLInputElement);
  readonly #volume = byId('volume', HTMLInputElement);
  readonly #musicOn = byId('music-on', HTMLInputElement);
  readonly #musicVolume = byId('music-volume', HTMLInputElement);
  readonly #mute = byId('mute', HTMLInputElement);
  readonly #say = byId('say-letters', HTMLInputElement);
  readonly #sayNote = byId('say-note', HTMLElement);
  readonly #photoError = byId('photo-error', HTMLElement);
  readonly #reset = byId('reset-settings', HTMLButtonElement);
  readonly #avatar = byId('settings-avatar', HTMLImageElement);
  readonly #listeners = new Set<(open: boolean) => void>();
  #opener: HTMLElement | null = null;
  #popBack: (() => void) | null = null;
  #resetTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(deps: SettingsSheetDeps) {
    this.#d = deps;
    const { settings } = deps;

    // Scheme chips show their own five colours whatever scheme is active.
    for (const id of SCHEME_IDS) {
      const chip = this.#sheet.querySelector<HTMLElement>(`[data-scheme-chip='${id}']`);
      SCHEMES[id].characters.forEach((c, i) => chip?.style.setProperty(`--c${i + 1}`, c));
    }

    for (const radio of this.#sheet.querySelectorAll<HTMLInputElement>('input[name="theme"]')) {
      radio.addEventListener('change', () => {
        if (radio.checked) settings.update({ theme: radio.value as ThemeId });
      });
    }
    for (const radio of this.#sheet.querySelectorAll<HTMLInputElement>('input[name="scheme"]')) {
      radio.addEventListener('change', () => {
        if (radio.checked) settings.update({ scheme: radio.value as SchemeId });
      });
    }
    this.#soundOn.addEventListener('change', () => {
      deps.onGesture?.();
      settings.update({ soundOn: this.#soundOn.checked });
    });
    this.#volume.addEventListener('input', () => {
      settings.update({ volume: Number(this.#volume.value) / 100 });
    });
    this.#volume.addEventListener('change', () => {
      deps.onGesture?.();
      deps.onVolumeCommit();
    });
    this.#musicOn.addEventListener('change', () => {
      deps.onGesture?.();
      settings.update({ musicOn: this.#musicOn.checked });
    });
    this.#musicVolume.addEventListener('input', () => {
      deps.onGesture?.();
      settings.update({ musicVolume: Number(this.#musicVolume.value) / 100 });
    });
    this.#mute.addEventListener('change', () => {
      settings.update({ muted: this.#mute.checked });
    });
    for (const r of this.#sheet.querySelectorAll<HTMLInputElement>('input[name="voice"]')) {
      r.addEventListener('change', () => {
        if (!r.checked) return;
        deps.onGesture?.();
        settings.update({ voice: r.value === 'woman' ? 'woman' : 'man' });
        deps.onVoiceCommit?.();
      });
    }
    this.#say.addEventListener('change', () => {
      settings.update({ sayLetters: this.#say.checked });
    });

    byId('settings-back', HTMLButtonElement).addEventListener('click', () => {
      this.close();
    });
    byId('choose-photo', HTMLButtonElement).addEventListener('click', () => {
      deps.editor.choose();
    });
    byId('use-default', HTMLButtonElement).addEventListener('click', () => {
      void deps.editor.useDefault();
    });
    this.#reset.addEventListener('click', () => {
      this.#onReset();
    });

    settings.subscribe((s, previous) => {
      this.#sync();
      if (s.scheme !== previous.scheme && this.isOpen) this.#refreshThumbnails();
    });
    deps.speech.subscribe(() => {
      this.#sync();
    });
    deps.store.subscribe((url) => {
      this.#avatar.src = url;
    });
    this.#avatar.src = deps.store.url;
    this.#sync();
  }

  get isOpen(): boolean {
    return this.#sheet.dataset.open === 'true';
  }

  subscribeOpen(fn: (open: boolean) => void): () => void {
    this.#listeners.add(fn);
    return () => this.#listeners.delete(fn);
  }

  open(opener: HTMLElement): void {
    if (this.isOpen) return;
    this.#opener = opener;
    this.#sheet.inert = false;
    this.#sheet.dataset.open = 'true';
    this.#menu.inert = true;
    this.#menu.dataset.dim = 'true';
    this.#popBack = this.#d.back.push(() => {
      this.close();
    });
    byId('choose-photo', HTMLButtonElement).focus();
    this.#refreshThumbnails();
    for (const fn of [...this.#listeners]) fn(true);
  }

  close(): void {
    if (!this.isOpen) return;
    this.#disarmReset();
    this.#d.thumbnails?.cancel();
    this.#sheet.dataset.open = 'false';
    this.#sheet.inert = true;
    this.#menu.inert = false;
    this.#menu.dataset.dim = 'false';
    this.#popBack?.();
    this.#popBack = null;
    this.#opener?.focus();
    this.#opener = null;
    this.showPhotoMessage(null);
    for (const fn of [...this.#listeners]) fn(false);
  }

  #refreshThumbnails(): void {
    void this.#d.thumbnails?.refresh();
  }

  /** The inline message under the photo buttons (§9); null clears it. */
  showPhotoMessage(message: string | null): void {
    this.#photoError.textContent = message ?? '';
    this.#photoError.hidden = message === null;
  }

  #sync(): void {
    const s = this.#d.settings.current;
    for (const r of this.#sheet.querySelectorAll<HTMLInputElement>('input[name="theme"]')) {
      r.checked = r.value === s.theme;
    }
    for (const r of this.#sheet.querySelectorAll<HTMLInputElement>('input[name="scheme"]')) {
      r.checked = r.value === s.scheme;
    }
    for (const r of this.#sheet.querySelectorAll<HTMLInputElement>('input[name="voice"]')) {
      r.checked = r.value === s.voice;
      r.disabled = this.#d.speech.status.state === 'unavailable';
    }
    this.#soundOn.checked = s.soundOn;
    this.#volume.value = String(Math.round(s.volume * 100));
    this.#volume.setAttribute('aria-valuetext', `${Math.round(s.volume * 100)} percent`);
    this.#mute.checked = s.muted;
    this.#musicOn.checked = s.musicOn;
    this.#musicVolume.value = String(Math.round(s.musicVolume * 100));
    this.#musicVolume.setAttribute('aria-valuetext', `${Math.round(s.musicVolume * 100)} percent`);
    this.#musicVolume.disabled = !s.musicOn;
    // The voice toggle is independent of the effects: it only needs a voice (§6.8, §9).
    const unavailable = this.#d.speech.status.state === 'unavailable';
    this.#say.disabled = unavailable;
    this.#say.checked = s.sayLetters && !unavailable;
    this.#sayNote.hidden = !unavailable;
    this.#sayNote.textContent = unavailable ? SPEECH_UNAVAILABLE_NOTE : '';
    if (unavailable) this.#say.setAttribute('aria-describedby', 'say-note');
    else this.#say.removeAttribute('aria-describedby');
  }

  /** "Reset all settings": tap twice within RESET_CONFIRM_MS (§3.4). */
  #onReset(): void {
    if (this.#reset.dataset.armed !== 'true') {
      this.#reset.dataset.armed = 'true';
      this.#reset.textContent = 'Tap again to reset';
      this.#resetTimer = setTimeout(() => {
        this.#disarmReset();
      }, RESET_CONFIRM_MS);
      return;
    }
    this.#disarmReset();
    this.#d.settings.reset();
    void this.#d.editor.useDefault();
  }

  #disarmReset(): void {
    if (this.#resetTimer !== null) clearTimeout(this.#resetTimer);
    this.#resetTimer = null;
    this.#reset.dataset.armed = 'false';
    this.#reset.textContent = 'Reset all settings';
  }
}
