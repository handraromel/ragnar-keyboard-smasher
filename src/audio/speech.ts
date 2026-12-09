import {
  VOICE_CHEER_GAP_MS,
  VOICE_CHEERS,
  VOICE_PEEKABOO,
  VOICE_PROFILES,
  type VoiceId,
} from '../core/config';
import { reportError } from '../core/errors';
import { once } from '../core/once';

/** Shown next to the disabled "Say letter names" toggle (§3.4, §6.8). */
export const SPEECH_UNAVAILABLE_NOTE = 'Letter voices need the speech-dispatcher package';

export const SPEECH_LETTER_GAP_MS = 250; // at most one spoken letter this often (§6.8)
export const SPEECH_VOICES_TIMEOUT_MS = 2000;

export interface VoiceLike {
  readonly name: string;
  readonly lang: string;
  readonly default: boolean;
  readonly localService: boolean;
}

export type SpeechStatus =
  | { readonly state: 'unknown' }
  | { readonly state: 'available'; readonly voice: string }
  | { readonly state: 'unavailable'; readonly note: string };

export interface UtteranceLike {
  voice: unknown;
  lang: string;
  rate: number;
  pitch: number;
  volume: number;
  onerror: ((e: { error?: string }) => void) | null;
}

/** What the wrapper needs from `speechSynthesis` + `SpeechSynthesisUtterance`; tests supply a fake. */
export interface SynthLike {
  getVoices(): VoiceLike[];
  speak(u: UtteranceLike): void;
  cancel(): void;
  addEventListener(type: 'voiceschanged', cb: () => void): void;
  removeEventListener(type: 'voiceschanged', cb: () => void): void;
}

export interface SpeechOptions {
  synth: SynthLike | null;
  createUtterance: (text: string) => UtteranceLike;
  now?: () => number;
  /** Injected so the per-utterance variation is deterministic in tests. */
  random?: () => number;
  timeoutMs?: number;
  /** Injected so tests need no real timer. */
  setTimeout?: (cb: () => void, ms: number) => unknown;
  clearTimeout?: (h: unknown) => void;
}

const norm = (lang: string): string => lang.toLowerCase().replace(/_/g, '-');

/** Rank of a "+name" espeak variant in the chosen voice's list (0 = most preferred), or a large number. */
function teacherRank(name: string, voice: VoiceId): number {
  const list = VOICE_PROFILES[voice].variants;
  const m = /\+([a-z]+\d*)\b/i.exec(name);
  const i = m === null ? -1 : list.indexOf((m[1] ?? '').toLowerCase());
  return i < 0 ? list.length : i;
}

/**
 * Picks ONE English voice (spike (c): speech-dispatcher + espeak-ng expose ~945 English variants).
 * Order: `en-US` before other `en-*`; then the chosen voice's variant (`VOICE_PROFILES`,
 * e.g. "English (America)+john"); then the system default, a plain voice (no "+variant" /
 * "(…)" suffix like "english+croak" or "English (Scotland)"), local service, the shortest name,
 * and finally alphabetical so the choice is deterministic across runs.
 */
export function pickEnglishVoice(
  voices: readonly VoiceLike[],
  voice: VoiceId = 'man',
): VoiceLike | null {
  const english = voices.filter((v) => /^en(-|$)/.test(norm(v.lang)));
  if (english.length === 0) return null;
  const score = (v: VoiceLike): readonly [number, number, number, number, number, number] => [
    norm(v.lang) === 'en-us' ? 0 : 1,
    teacherRank(v.name, voice),
    v.default ? 0 : 1,
    /[+(]/.test(v.name) ? 1 : 0,
    v.localService ? 0 : 1,
    v.name.length,
  ];
  const sorted = [...english].sort((a, b) => {
    const sa = score(a);
    const sb = score(b);
    for (let i = 0; i < sa.length; i++) {
      const d = (sa[i] ?? 0) - (sb[i] ?? 0);
      if (d !== 0) return d;
    }
    return a.name.localeCompare(b.name);
  });
  return sorted[0] ?? null;
}

/**
 * English-only letter names (§6.8). `detect()` is a memoized promise (voices load asynchronously;
 * a 2 s timeout covers "no voices ever", which Electron on Linux reports without speech-dispatcher).
 * `status` is what Settings shows: an available voice, or a disabled toggle with the install note.
 */
export class Speech {
  readonly #o: Required<
    Pick<SpeechOptions, 'now' | 'random' | 'timeoutMs' | 'setTimeout' | 'clearTimeout'>
  > &
    Pick<SpeechOptions, 'synth' | 'createUtterance'>;
  #status: SpeechStatus = { state: 'unknown' };
  #voice: VoiceLike | null = null;
  #voiceId: VoiceId = 'man';
  #lastAt = -1e9;
  #lastCheerAt = -1e9;
  #cheerNext = 0;
  #errorReported = false;
  #volume = 1;
  readonly #listeners = new Set<(s: SpeechStatus) => void>();
  readonly detect: () => Promise<SpeechStatus>;

  constructor(options: SpeechOptions) {
    this.#o = {
      synth: options.synth,
      createUtterance: options.createUtterance,
      now: options.now ?? (() => performance.now()),
      random: options.random ?? Math.random,
      timeoutMs: options.timeoutMs ?? SPEECH_VOICES_TIMEOUT_MS,
      setTimeout: options.setTimeout ?? ((cb, ms) => setTimeout(cb, ms)),
      clearTimeout:
        options.clearTimeout ??
        ((h) => {
          clearTimeout(h as ReturnType<typeof setTimeout>);
        }),
    };
    this.detect = once(() => this.#detect());
  }

  get status(): SpeechStatus {
    return this.#status;
  }
  get available(): boolean {
    return this.#status.state === 'available';
  }

  subscribe(fn: (s: SpeechStatus) => void): () => void {
    this.#listeners.add(fn);
    return () => this.#listeners.delete(fn);
  }

  #set(s: SpeechStatus): SpeechStatus {
    this.#status = s;
    for (const fn of [...this.#listeners]) fn(s);
    return s;
  }

  /** Switches between the man's and the woman's voice; takes effect on the next utterance. */
  setVoice(id: VoiceId): void {
    if (id === this.#voiceId) return;
    this.#voiceId = id;
    const synth = this.#o.synth;
    if (synth === null || this.#status.state !== 'available') return;
    const voice = pickEnglishVoice(synth.getVoices(), id);
    if (voice !== null) this.#voice = voice;
  }

  /** A short sample of the current voice for Settings ("Hello!"); not throttled by the letter gap. */
  preview(): boolean {
    this.#lastAt = -1e9;
    this.#lastCheerAt = -1e9;
    return this.speakCheer('peekaboo');
  }

  #detect(): Promise<SpeechStatus> {
    const synth = this.#o.synth;
    if (synth === null) return Promise.resolve(this.#unavailable());
    const settle = (): SpeechStatus => {
      const voice = pickEnglishVoice(synth.getVoices(), this.#voiceId);
      if (voice === null) return this.#unavailable();
      this.#voice = voice;
      return this.#set({ state: 'available', voice: voice.name });
    };
    if (pickEnglishVoice(synth.getVoices()) !== null) return Promise.resolve(settle());
    return new Promise<SpeechStatus>((resolve) => {
      let timer: unknown = null;
      const done = (): void => {
        synth.removeEventListener('voiceschanged', onChange);
        if (timer !== null) this.#o.clearTimeout(timer);
        resolve(settle());
      };
      const onChange = (): void => {
        if (pickEnglishVoice(synth.getVoices()) !== null) done();
      };
      synth.addEventListener('voiceschanged', onChange);
      timer = this.#o.setTimeout(done, this.#o.timeoutMs);
    });
  }

  #unavailable(): SpeechStatus {
    return this.#set({ state: 'unavailable', note: SPEECH_UNAVAILABLE_NOTE });
  }

  /**
   * Speaks a letter or digit, upbeat ("A!") in a gentle, light voice with a little pitch and pace
   * variation. Throttled; cancels the previous utterance first so nothing queues up during
   * mashing. A speech error is logged once per session (no log flood at mashing speed).
   */
  speakLetter(char: string): boolean {
    const now = this.#o.now();
    if (now - this.#lastAt < SPEECH_LETTER_GAP_MS) return false;
    const r = this.#o.random;
    const p = VOICE_PROFILES[this.#voiceId];
    const ok = this.#say(
      `${char}!`,
      p.pitch + (r() * 2 - 1) * p.pitchJitter,
      p.rate + (r() * 2 - 1) * p.rateJitter,
    );
    if (ok) this.#lastAt = now;
    return ok;
  }

  /**
   * A short cheer for a combo ("Wow!", "Great job!", …, in turn) or the peek-a-boo moment. Rate
   * limited apart from the letters; it is voice, so it follows "Say letter names" (§3.4).
   */
  speakCheer(kind: 'combo' | 'peekaboo'): boolean {
    const now = this.#o.now();
    if (now - this.#lastCheerAt < VOICE_CHEER_GAP_MS) return false;
    const text =
      kind === 'peekaboo'
        ? VOICE_PEEKABOO
        : (VOICE_CHEERS[this.#cheerNext++ % VOICE_CHEERS.length] ?? 'Yay!');
    const p = VOICE_PROFILES[this.#voiceId];
    const ok = this.#say(text, p.cheerPitch, p.rate);
    if (ok) {
      this.#lastCheerAt = now;
      this.#lastAt = now; // the cheer fills the gap: a letter must not cut it off
    }
    return ok;
  }

  #say(text: string, pitch: number, rate: number): boolean {
    const synth = this.#o.synth;
    const voice = this.#voice;
    if (synth === null || voice === null || this.#status.state !== 'available') return false;
    try {
      synth.cancel();
      const u = this.#o.createUtterance(text);
      u.voice = voice;
      u.lang = 'en-US';
      u.rate = rate;
      u.pitch = pitch;
      u.volume = this.#volume;
      u.onerror = (e) => {
        if (e.error === 'canceled' || e.error === 'interrupted') return; // our own cancel()
        if (!this.#errorReported) {
          this.#errorReported = true;
          reportError(new Error(`Speech failed: ${e.error ?? 'unknown'}`));
        }
      };
      synth.speak(u);
      return true;
    } catch (err) {
      reportError(err);
      return false;
    }
  }

  /** 0..1, from the volume setting: speech goes through the system, not the engine's master gain. */
  setVolume(v: number): void {
    this.#volume = Math.min(1, Math.max(0, v));
  }

  cancel(): void {
    try {
      this.#o.synth?.cancel();
    } catch (err) {
      reportError(err);
    }
  }
}

/** Browser wiring; `null` synth when the API is missing. */
export function createBrowserSpeech(): Speech {
  const synth = 'speechSynthesis' in window ? window.speechSynthesis : null;
  return new Speech({
    synth: synth as unknown as SynthLike | null,
    createUtterance: (text) => new SpeechSynthesisUtterance(text) as unknown as UtteranceLike,
  });
}
