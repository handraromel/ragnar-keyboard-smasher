import { AMBIENT_SAMPLE_RATE, AUDIO_LATENCY_HINT, MAX_AUDIO_VOICES } from '../core/config';
import { once } from '../core/once';
import { reportError } from '../core/errors';
import { renderAmbient } from './ambient';
import {
  letterStep,
  noteHz,
  type AmbientRecipe,
  type SoundProfile,
  type ThemeSounds,
  type ToneRecipe,
} from './sound-profile';

/** The slice of the Web Audio API the engine uses; tests supply a fake. */
export interface ParamLike {
  value: number;
  setValueAtTime(v: number, t: number): unknown;
  linearRampToValueAtTime(v: number, t: number): unknown;
  exponentialRampToValueAtTime(v: number, t: number): unknown;
  setTargetAtTime(v: number, t: number, tc: number): unknown;
  cancelScheduledValues(t: number): unknown;
}
export interface NodeLike {
  connect(dest: NodeLike): unknown;
  disconnect(): void;
}
export interface GainLike extends NodeLike {
  readonly gain: ParamLike;
}
export interface SourceLike extends NodeLike {
  onended: (() => void) | null;
  start(when?: number): void;
  stop(when?: number): void;
}
export interface OscLike extends SourceLike {
  type: 'sine' | 'triangle' | 'square' | 'sawtooth';
  readonly frequency: ParamLike;
}
export interface BufferSourceLike extends SourceLike {
  buffer: object | null;
  loop: boolean;
  readonly playbackRate: ParamLike;
}
export interface DelayLike extends NodeLike {
  readonly delayTime: ParamLike;
}
export interface BiquadLike extends NodeLike {
  type: 'lowpass';
  readonly frequency: ParamLike;
}
export interface BufferLike {
  getChannelData(channel: number): Float32Array;
}
export interface ContextLike {
  readonly sampleRate?: number;
  readonly currentTime: number;
  readonly state: string;
  readonly destination: NodeLike;
  readonly baseLatency?: number;
  readonly outputLatency?: number;
  resume(): Promise<void>;
  createGain(): GainLike;
  createOscillator(): OscLike;
  createBufferSource(): BufferSourceLike;
  createDelay(maxDelay?: number): DelayLike;
  createBiquadFilter(): BiquadLike;
  createBuffer(channels: number, length: number, sampleRate: number): BufferLike;
  createDynamicsCompressor(): NodeLike;
  decodeAudioData(data: ArrayBuffer): Promise<object>;
  addEventListener(type: 'statechange', cb: () => void): void;
  removeEventListener(type: 'statechange', cb: () => void): void;
}

export interface AudioEngineOptions {
  createContext: () => ContextLike;
  fetchBytes?: (url: string) => Promise<ArrayBuffer>;
  random?: () => number;
  maxVoices?: number;
}

const AMBIENT_LEVEL = 0.25; // of the volume (§6.8)
const MUSIC_LEVEL = 0.6; // of the volume, times the music slider; each track's notes are already quiet
const DUCK_LEVEL = 0.35; // ambient gain multiplier under a burst of effects
const DUCK_ATTACK_S = 0.03;
const DUCK_RELEASE_S = 0.7;
const STEAL_FADE_S = 0.012;
const MIN_GAP_S = 0.018; // at most ~55 starts/s: a flood of key repeats is one rattle, not a wall of clicks
const RATE_JITTER = 0.08; // ±8 % playbackRate (§6.8)
const ARPEGGIO_STEP_S = 0.07;

interface Voice {
  /** Fade out and stop now (stealing). */
  steal(t: number): void;
  /** Detach from the graph (after `ended`). */
  dispose(): void;
}

async function defaultFetch(url: string): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.arrayBuffer();
}

/**
 * One AudioContext, one master gain, a voice cap with stealing, per-theme decoded buffers with a
 * synthesized fallback, an ambient loop that ducks under effects (§6.8). Nothing here knows about
 * the game: callers ask for a character / letter / combo sound.
 *
 * States: `available` is false only when the context could not be created or could not start; then
 * every play call is a no-op (visual-only mode) and the user was told once.
 */
export class AudioEngine {
  readonly #opts: Required<Pick<AudioEngineOptions, 'random' | 'maxVoices'>> &
    Pick<AudioEngineOptions, 'createContext'> & {
      fetchBytes: (url: string) => Promise<ArrayBuffer>;
    };
  #ctx: ContextLike | null = null;
  #master: GainLike | null = null;
  #ambientGain: GainLike | null = null;
  #musicGain: GainLike | null = null;
  #musicVolume = 0.5;
  #effects: NodeLike | null = null; // effects bus → master
  #echoSend: GainLike | null = null;
  #available = true;
  #volume = 1;
  #muted = false;
  #resume: () => Promise<void>;
  #voices: Voice[] = [];
  #lastStartAt = -1;
  #profile: SoundProfile | null = null;
  #buffers: { perCharacter: (object | null)[]; ambient: object | null; tada: object | null } = {
    perCharacter: [],
    ambient: null,
    tada: null,
  };
  #loadToken = 0;
  #ambientWanted = false;
  #ambientVoice: { src: BufferSourceLike; gain: GainLike } | null = null;
  #stateListener: (() => void) | null = null;
  #dropped = 0;

  constructor(options: AudioEngineOptions) {
    this.#opts = {
      createContext: options.createContext,
      fetchBytes: options.fetchBytes ?? defaultFetch,
      random: options.random ?? Math.random,
      maxVoices: options.maxVoices ?? MAX_AUDIO_VOICES,
    };
    this.#resume = this.#makeResume();
    this.#init();
  }

  get available(): boolean {
    return this.#available;
  }
  get activeVoices(): number {
    return this.#voices.length;
  }
  /** Plays skipped by the spacing guard (diagnostics). */
  get droppedPlays(): number {
    return this.#dropped;
  }
  /** Decoded buffers currently held for the active theme (tests: released on theme switch). */
  get bufferCount(): number {
    const b = this.#buffers;
    return b.perCharacter.filter((x) => x !== null).length + (b.ambient ? 1 : 0) + (b.tada ? 1 : 0);
  }
  /** Platform audio latency in ms (base + output), where the browser reports it. */
  get latencyMs(): number {
    const c = this.#ctx;
    return c === null ? 0 : ((c.baseLatency ?? 0) + (c.outputLatency ?? 0)) * 1000;
  }

  #init(): void {
    try {
      const ctx = this.#opts.createContext();
      this.#ctx = ctx;
      const master = ctx.createGain();
      const compressor = ctx.createDynamicsCompressor(); // 8 voices must not clip
      master.connect(compressor);
      compressor.connect(ctx.destination);
      this.#master = master;
      const effects = ctx.createGain();
      effects.connect(master);
      this.#effects = effects;
      const ambient = ctx.createGain();
      ambient.gain.value = AMBIENT_LEVEL;
      ambient.connect(master);
      this.#ambientGain = ambient;
      const music = ctx.createGain();
      music.gain.value = this.#musicVolume * MUSIC_LEVEL;
      music.connect(master);
      this.#musicGain = music;
      // One shared echo, created once and reused (never per note).
      const delay = ctx.createDelay(1);
      delay.delayTime.value = 0.18;
      const feedback = ctx.createGain();
      feedback.gain.value = 0.3;
      const send = ctx.createGain();
      send.gain.value = 0.35;
      send.connect(delay);
      delay.connect(feedback);
      feedback.connect(delay);
      delay.connect(effects);
      this.#echoSend = send;
      this.#applyVolume();
      const listener = (): void => {
        // A device change can suspend the context: allow a fresh resume on the next gesture.
        if (ctx.state !== 'running') this.#resume = this.#makeResume();
      };
      ctx.addEventListener('statechange', listener);
      this.#stateListener = listener;
    } catch (err) {
      this.#fail(err);
    }
  }

  #makeResume(): () => Promise<void> {
    return once(async () => {
      const ctx = this.#ctx;
      if (ctx === null) return;
      if (ctx.state !== 'running') await ctx.resume();
      if (ctx.state !== 'running') throw new Error(`AudioContext is ${ctx.state} after resume()`);
    });
  }

  #fail(err: unknown): void {
    if (this.#available) {
      this.#available = false;
      reportError(err, { userMessage: 'Sound is unavailable.' });
    } else {
      reportError(err);
    }
  }

  /**
   * Call inside a user gesture (the Play click). Concurrent calls share one promise (§15); a
   * failure turns sound off with one toast and the app keeps working visually.
   */
  unlock(): Promise<void> {
    if (!this.#available) return Promise.resolve();
    return this.#resume().catch((err: unknown) => {
      this.#fail(err);
    });
  }

  // ---- theme -----------------------------------------------------------------------------

  /**
   * Activates a theme's sounds: fetches and decodes every file once. Last request wins; the
   * previous theme's buffers are dropped (and its ambient loop stopped) as soon as the new ones
   * are ready. A file that fails to fetch/decode is logged and that character falls back to the
   * synthesized tone (no toast, §9).
   */
  async loadTheme(sounds: ThemeSounds, profile: SoundProfile): Promise<void> {
    const ctx = this.#ctx;
    const token = ++this.#loadToken;
    if (ctx === null) return;
    const decode = async (url: string | null | undefined): Promise<object | null> => {
      if (url === null || url === undefined) return null;
      try {
        return await ctx.decodeAudioData(await this.#opts.fetchBytes(url));
      } catch (err) {
        reportError(err); // logged only: a tone replaces it
        return null;
      }
    };
    const ambientSource = sounds.ambient;
    const [perCharacter, ambient, tada] = await Promise.all([
      Promise.all(sounds.perCharacter.map(decode)),
      typeof ambientSource === 'object' && ambientSource !== null
        ? Promise.resolve(this.#synthAmbient(ambientSource))
        : decode(ambientSource),
      decode(sounds.tada),
    ]);
    if (token !== this.#loadToken) return; // a newer theme was requested meanwhile
    this.#stopAmbient();
    this.#profile = profile;
    this.#buffers = { perCharacter, ambient, tada }; // old buffers become garbage here
    if (this.#ambientWanted) this.#startAmbient();
  }

  /** Renders a synthesized ambient bed into a buffer (no file). A failure is logged: no ambient. */
  #synthAmbient(recipe: AmbientRecipe): object | null {
    const ctx = this.#ctx;
    if (ctx === null) return null;
    try {
      const sr = AMBIENT_SAMPLE_RATE;
      const data = renderAmbient(recipe, sr);
      const buf = ctx.createBuffer(1, data.length, sr);
      buf.getChannelData(0).set(data);
      return buf;
    } catch (err) {
      reportError(err);
      return null;
    }
  }

  // ---- controls --------------------------------------------------------------------------

  setVolume(v: number): void {
    this.#volume = Math.min(1, Math.max(0, v));
    this.#applyVolume();
  }
  setMuted(muted: boolean): void {
    this.#muted = muted;
    this.#applyVolume();
  }

  #applyVolume(): void {
    const ctx = this.#ctx;
    const master = this.#master;
    if (ctx === null || master === null) return;
    const v = this.#muted ? 0 : this.#volume;
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.setTargetAtTime(v, ctx.currentTime, 0.01);
    master.gain.value = v;
  }

  /** The music slider (0..1), on top of the master volume. */
  setMusicVolume(v: number): void {
    this.#musicVolume = Math.min(1, Math.max(0, v));
    const ctx = this.#ctx;
    const g = this.#musicGain;
    if (ctx === null || g === null) return;
    g.gain.cancelScheduledValues(ctx.currentTime);
    g.gain.setTargetAtTime(this.#musicVolume * MUSIC_LEVEL, ctx.currentTime, 0.05);
  }

  /** The context and music bus for the `MusicPlayer`; null when sound is unavailable. */
  get musicPort(): { ctx: ContextLike; out: GainLike } | null {
    const ctx = this.#ctx;
    const out = this.#musicGain;
    return this.#available && ctx !== null && out !== null ? { ctx, out } : null;
  }

  /** The ambient loop plays only while wanted (Locked) and the theme has one. */
  setAmbient(on: boolean): void {
    this.#ambientWanted = on;
    if (on) this.#startAmbient();
    else this.#stopAmbient();
  }

  #startAmbient(): void {
    const ctx = this.#ctx;
    const buf = this.#buffers.ambient;
    const out = this.#ambientGain;
    if (
      ctx === null ||
      out === null ||
      buf === null ||
      this.#ambientVoice !== null ||
      !this.#available
    )
      return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.connect(out);
    src.start();
    this.#ambientVoice = { src, gain: out };
  }

  #stopAmbient(): void {
    const v = this.#ambientVoice;
    if (v === null) return;
    this.#ambientVoice = null;
    v.src.onended = null;
    try {
      v.src.stop();
    } catch (err) {
      reportError(err);
    }
    v.src.disconnect();
  }

  // ---- play ------------------------------------------------------------------------------

  playCharacter(index: number): void {
    const profile = this.#profile;
    if (!this.#ready() || profile === null) return;
    const buf = this.#buffers.perCharacter[index] ?? null;
    if (buf !== null) {
      const rate = 1 + (this.#opts.random() * 2 - 1) * RATE_JITTER;
      this.#playBuffer(buf, rate);
      return;
    }
    const recipe = profile.characters[index];
    if (recipe === undefined) return;
    const jitter = 1 + (this.#opts.random() * 2 - 1) * RATE_JITTER;
    this.#playTone(recipe, recipe.hz * jitter, 0);
  }

  /** A letter or digit: always the same pentatonic note. */
  playLetter(char: string): void {
    const profile = this.#profile;
    if (!this.#ready() || profile === null) return;
    this.#playTone(profile.note, noteHz(profile, letterStep(char)), 0);
  }

  /** Combo: a short rising 4-note arpeggio (§6.8). */
  playCombo(): void {
    const profile = this.#profile;
    const ctx = this.#ctx;
    if (!this.#ready(true) || profile === null || ctx === null) return;
    for (let i = 0; i < 4; i++)
      this.#playTone(profile.note, noteHz(profile, 2 + i * 2), i * ARPEGGIO_STEP_S, true);
  }

  /** Peek-a-boo "ta-da". */
  playTada(): void {
    const profile = this.#profile;
    if (!this.#ready(true) || profile === null) return;
    const buf = this.#buffers.tada;
    if (buf !== null) {
      this.#playBuffer(buf, 1);
      return;
    }
    this.#playTone(profile.note, noteHz(profile, 4), 0, true);
    this.#playTone(profile.note, noteHz(profile, 7), 0.12, true);
    this.#playTone(profile.note, noteHz(profile, 9), 0.12, true);
  }

  playWheel(): void {
    const profile = this.#profile;
    if (!this.#ready() || profile === null) return;
    this.#playTone(profile.wheel, profile.wheel.hz, 0);
  }

  /** Spacing guard + running check. `force` skips the spacing guard (multi-note sounds). */
  #ready(force = false): boolean {
    const ctx = this.#ctx;
    if (!this.#available || ctx === null) return false;
    if (ctx.state === 'suspended') {
      void this.unlock(); // after a device change: the next gesture-driven input resumes it
      return false;
    }
    if (ctx.state !== 'running') return false;
    const now = ctx.currentTime;
    if (!force && now - this.#lastStartAt < MIN_GAP_S) {
      this.#dropped++;
      return false;
    }
    this.#lastStartAt = now;
    return true;
  }

  #claim(v: Voice, t: number): void {
    if (this.#voices.length >= this.#opts.maxVoices) {
      const oldest = this.#voices.shift();
      oldest?.steal(t);
    }
    this.#voices.push(v);
  }

  #release(v: Voice): void {
    const i = this.#voices.indexOf(v);
    if (i >= 0) this.#voices.splice(i, 1);
    v.dispose();
  }

  #playBuffer(buf: object, rate: number): void {
    const ctx = this.#ctx;
    const bus = this.#effects;
    if (ctx === null || bus === null) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    const gain = ctx.createGain();
    src.buffer = buf;
    src.playbackRate.value = rate;
    src.connect(gain);
    gain.connect(bus);
    const voice: Voice = {
      steal: (at) => this.#fadeStop(gain, [src], at),
      dispose: () => {
        src.disconnect();
        gain.disconnect();
      },
    };
    src.onended = () => {
      this.#release(voice);
    };
    this.#claim(voice, t);
    src.start(t);
    this.#duck(t);
  }

  #playTone(r: ToneRecipe, hz: number, delayS: number, silent = false): void {
    const rep = r.repeat;
    if (rep === undefined || rep.count <= 1) {
      this.#playOne(r, hz, delayS, silent);
      return;
    }
    // A cheep-cheep, a toot-toot, an arpeggio: the same tone a few times, as a tune or a staircase.
    for (let i = 0; i < rep.count; i++) {
      const semis = rep.semitones?.[i];
      this.#playOne(
        r,
        semis === undefined ? hz * (rep.pitchStep ?? 1) ** i : hz * 2 ** (semis / 12),
        delayS + (i * rep.gapMs) / 1000,
        silent || i > 0,
      );
    }
  }

  #playOne(r: ToneRecipe, hz: number, delayS: number, silent: boolean): void {
    const ctx = this.#ctx;
    const bus = this.#effects;
    if (ctx === null || bus === null) return;
    const t = ctx.currentTime + delayS;
    const atk = r.attackMs / 1000;
    const dec = r.decayMs / 1000;
    const end = t + atk + dec;

    const osc = ctx.createOscillator();
    osc.type = r.wave;
    osc.frequency.setValueAtTime(hz, t);
    if (r.sweep !== undefined)
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, hz * r.sweep), end);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(r.gain, t + atk);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    const sources: SourceLike[] = [osc];
    const extras: NodeLike[] = [];
    if (r.lowpassHz !== undefined) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = r.lowpassHz;
      osc.connect(filter);
      filter.connect(gain);
      extras.push(filter);
    } else {
      osc.connect(gain);
    }
    gain.connect(bus);
    if (r.vibrato !== undefined) {
      const lfo = ctx.createOscillator();
      const depth = ctx.createGain();
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(r.vibrato.hz, t);
      depth.gain.setValueAtTime(r.vibrato.depth, t);
      lfo.connect(depth);
      depth.connect(osc.frequency as unknown as NodeLike);
      lfo.start(t);
      lfo.stop(end + 0.02);
      sources.push(lfo);
      extras.push(lfo, depth);
    }
    if (r.echo === true && this.#echoSend !== null) gain.connect(this.#echoSend);
    if (r.fm !== undefined) {
      const mod = ctx.createOscillator();
      const depth = ctx.createGain();
      mod.type = 'sine';
      mod.frequency.setValueAtTime(hz * r.fm.ratio, t);
      depth.gain.setValueAtTime(r.fm.depth, t);
      depth.gain.exponentialRampToValueAtTime(1, end);
      mod.connect(depth);
      depth.connect(osc.frequency as unknown as NodeLike);
      mod.start(t);
      mod.stop(end + 0.02);
      sources.push(mod);
      extras.push(mod, depth);
    }
    const voice: Voice = {
      steal: (at) => this.#fadeStop(gain, sources, at),
      dispose: () => {
        for (const n of extras) n.disconnect();
        osc.disconnect();
        gain.disconnect();
      },
    };
    osc.onended = () => {
      this.#release(voice);
    };
    this.#claim(voice, t);
    osc.start(t);
    osc.stop(end + 0.02);
    if (!silent) this.#duck(t);
  }

  #fadeStop(gain: GainLike, sources: SourceLike[], t: number): void {
    gain.gain.cancelScheduledValues(t);
    gain.gain.setTargetAtTime(0, t, STEAL_FADE_S / 3);
    for (const s of sources) {
      try {
        s.stop(t + STEAL_FADE_S);
      } catch (err) {
        reportError(err); // stop() twice throws in some engines; harmless but never silent
      }
    }
  }

  /** Ambient dips under effects and recovers; scheduled on the audio clock, no timers. */
  #duck(t: number): void {
    const g = this.#ambientGain;
    if (g === null || this.#ambientVoice === null) return;
    g.gain.cancelScheduledValues(t);
    g.gain.setTargetAtTime(AMBIENT_LEVEL * DUCK_LEVEL, t, DUCK_ATTACK_S / 3);
    g.gain.setTargetAtTime(AMBIENT_LEVEL, t + DUCK_ATTACK_S + 0.1, DUCK_RELEASE_S / 3);
  }

  dispose(): void {
    this.#loadToken++;
    this.#stopAmbient();
    for (const v of this.#voices.splice(0)) v.dispose();
    if (this.#ctx !== null && this.#stateListener !== null) {
      this.#ctx.removeEventListener('statechange', this.#stateListener);
    }
    this.#stateListener = null;
  }
}

/** Browser context with the lowest-latency buffer the device accepts (§10). */
export function createBrowserContext(): ContextLike {
  return new AudioContext({ latencyHint: AUDIO_LATENCY_HINT }) as unknown as ContextLike;
}
