import { SETTINGS_KEY, SETTINGS_WRITE_DEBOUNCE_MS, VOICE_IDS, type VoiceId } from './config';
import { reportError } from './errors';
import { SCHEME_IDS, type SchemeId } from '../game/palette';
import type { ThemeId } from '../themes/theme';

export const THEME_IDS: readonly ThemeId[] = ['standard', 'galaxy', 'ocean', 'farm'];

/** User preferences (§6.9). Anything the parent can change; everything else is in config.ts. */
export interface SettingsV1 {
  version: 1;
  theme: ThemeId;
  scheme: SchemeId;
  /** Master switch for effects, ambient and speech (§3.4). Independent of the volume. */
  soundOn: boolean;
  /** 0..1. */
  volume: number;
  /** The Mute toggle: silences everything but keeps `volume`, so unmuting restores it. */
  muted: boolean;
  sayLetters: boolean;
  /** Background music (a track for the menu and one per theme); gated by `soundOn` and Mute. */
  musicOn: boolean;
  /** 0..1, on top of `volume`. */
  musicVolume: number;
  /** Who says the letters and cheers (§3.4). */
  voice: VoiceId;
}

export const DEFAULT_SETTINGS: Readonly<SettingsV1> = {
  version: 1,
  theme: 'standard',
  scheme: 'bright',
  soundOn: true,
  volume: 0.7,
  muted: false,
  sayLetters: true,
  voice: 'man',
  musicOn: true,
  musicVolume: 0.5,
};

export const SETTINGS_RESET_MESSAGE = 'Settings were reset';
export const SETTINGS_SAVE_FAILED_MESSAGE = "Settings couldn't be saved";

/**
 * Field-by-field validation (§6.9, §8): the stored value is untrusted. Each invalid or missing
 * field falls back to its default; unknown keys are ignored. `repaired` tells the caller that
 * something had to be replaced (so it can say "Settings were reset").
 */
export function validateSettings(raw: unknown): { settings: SettingsV1; repaired: boolean } {
  const d = DEFAULT_SETTINGS;
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { settings: { ...d }, repaired: true };
  }
  const o = raw as Record<string, unknown>;
  let repaired = o.version !== 1;
  // `addedLater` marks a field that older saved settings do not have yet: absent is not damage
  // (no "Settings were reset" toast), but a present, invalid value is.
  const pick = <T>(key: string, ok: (v: unknown) => v is T, fallback: T, addedLater = false): T => {
    const v = o[key];
    if (ok(v)) return v;
    if (!(addedLater && v === undefined)) repaired = true;
    return fallback;
  };
  const isBool = (v: unknown): v is boolean => typeof v === 'boolean';
  const isUnit = (v: unknown): v is number =>
    typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;
  const settings: SettingsV1 = {
    version: 1,
    theme: pick('theme', (v): v is ThemeId => THEME_IDS.includes(v as ThemeId), d.theme),
    scheme: pick('scheme', (v): v is SchemeId => SCHEME_IDS.includes(v as SchemeId), d.scheme),
    soundOn: pick('soundOn', isBool, d.soundOn),
    volume: pick('volume', isUnit, d.volume),
    muted: pick('muted', isBool, d.muted),
    sayLetters: pick('sayLetters', isBool, d.sayLetters),
    voice: pick('voice', (v): v is VoiceId => VOICE_IDS.includes(v as VoiceId), d.voice, true),
    musicOn: pick('musicOn', isBool, d.musicOn, true),
    musicVolume: pick('musicVolume', isUnit, d.musicVolume, true),
  };
  return { settings, repaired };
}

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface SettingsOptions {
  storage: KeyValueStorage | null;
  /** Injected for tests; defaults to the global timers. */
  setTimeout?: (cb: () => void, ms: number) => unknown;
  clearTimeout?: (h: unknown) => void;
  report?: typeof reportError;
}

type Listener = (settings: Readonly<SettingsV1>, previous: Readonly<SettingsV1>) => void;

/**
 * The one owner of user preferences (§6.9). Read synchronously at boot, written from here only
 * (debounced, try/catch). Modules subscribe, so the menu scene, audio and the CSS attributes
 * update live; no component writes storage itself.
 */
export class SettingsStore {
  readonly #o: Required<SettingsOptions>;
  readonly #listeners = new Set<Listener>();
  #current: SettingsV1;
  #timer: unknown = null;
  #saveFailedReported = false;

  constructor(options: SettingsOptions) {
    this.#o = {
      storage: options.storage,
      setTimeout: options.setTimeout ?? ((cb, ms) => setTimeout(cb, ms)),
      clearTimeout:
        options.clearTimeout ??
        ((h) => {
          clearTimeout(h as ReturnType<typeof setTimeout>);
        }),
      report: options.report ?? reportError,
    };
    this.#current = this.#load();
  }

  get current(): Readonly<SettingsV1> {
    return this.#current;
  }

  #load(): SettingsV1 {
    const storage = this.#o.storage;
    let text: string | null;
    try {
      text = storage?.getItem(SETTINGS_KEY) ?? null;
    } catch (err) {
      this.#o.report(err); // storage blocked: run on defaults, nothing to tell the parent yet
      return { ...DEFAULT_SETTINGS };
    }
    if (text === null) return { ...DEFAULT_SETTINGS }; // first run
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch (err) {
      this.#o.report(err, { userMessage: SETTINGS_RESET_MESSAGE });
      return { ...DEFAULT_SETTINGS };
    }
    const { settings, repaired } = validateSettings(raw);
    if (repaired) {
      this.#o.report(new Error('Stored settings were invalid; defaults used for some fields'), {
        userMessage: SETTINGS_RESET_MESSAGE,
      });
    }
    return settings;
  }

  subscribe(fn: Listener): () => void {
    this.#listeners.add(fn);
    return () => this.#listeners.delete(fn);
  }

  /** Applies a change immediately (listeners run now) and schedules the write. */
  update(patch: Partial<Omit<SettingsV1, 'version'>>): void {
    const previous = this.#current;
    const { settings } = validateSettings({ ...previous, ...patch });
    if (JSON.stringify(settings) === JSON.stringify(previous)) return;
    this.#current = settings;
    this.#schedule();
    for (const fn of [...this.#listeners]) fn(settings, previous);
  }

  /** "Reset all settings" (§3.4). */
  reset(): void {
    this.update({ ...DEFAULT_SETTINGS });
  }

  /** Writes now (before quit / page hide); a no-op when nothing is pending. */
  flush(): void {
    if (this.#timer === null) return;
    this.#o.clearTimeout(this.#timer);
    this.#timer = null;
    this.#write();
  }

  #schedule(): void {
    if (this.#timer !== null) this.#o.clearTimeout(this.#timer);
    this.#timer = this.#o.setTimeout(() => {
      this.#timer = null;
      this.#write();
    }, SETTINGS_WRITE_DEBOUNCE_MS);
  }

  #write(): void {
    try {
      this.#o.storage?.setItem(SETTINGS_KEY, JSON.stringify(this.#current));
      this.#saveFailedReported = false;
    } catch (err) {
      // QuotaExceededError / private mode: keep running in memory and say so once (§9).
      if (!this.#saveFailedReported) {
        this.#saveFailedReported = true;
        this.#o.report(err, { userMessage: SETTINGS_SAVE_FAILED_MESSAGE });
      } else this.#o.report(err);
    }
  }
}

/** `localStorage`, or null when the browser blocks access to it (it can throw on access). */
export function browserStorage(): KeyValueStorage | null {
  try {
    return window.localStorage;
  } catch (err) {
    reportError(err); // logged; the app runs on defaults without saving
    return null;
  }
}
