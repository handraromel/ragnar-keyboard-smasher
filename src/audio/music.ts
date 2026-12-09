import { seeded } from '../core/rng';
import { reportError } from '../core/errors';
import type { ContextLike, GainLike } from './audio-engine';

/** One track for the start menu and one per theme. */
export type MusicId = 'menu' | 'standard' | 'galaxy' | 'ocean' | 'farm';
export const MUSIC_IDS: readonly MusicId[] = ['menu', 'standard', 'galaxy', 'ocean', 'farm'];

type Wave = 'sine' | 'triangle' | 'square' | 'sawtooth';

interface Voice {
  readonly wave: Wave;
  readonly gain: number;
  readonly decayS: number;
  readonly lowpassHz?: number;
}

/**
 * A generative track (docs/assets.md: nothing is shipped, everything is synthesized). Eighth-note
 * steps, 4/4. The chords repeat; the melody is a seeded random walk over `scale`, so it is
 * different from the other tracks but the same every play. Every track stays quiet and slow so it
 * sits under the game's own sounds.
 */
export interface MusicTrack {
  readonly bpm: number;
  readonly tonicHz: number;
  /** One entry per bar: the chord root (semitones above the tonic) and its intervals. */
  readonly bars: readonly { readonly root: number; readonly chord: readonly number[] }[];
  /** Melody scale, semitones above the tonic; wraps into the next octave. */
  readonly scale: readonly number[];
  readonly pad: Voice;
  readonly bass: (Voice & { readonly oompah: boolean }) | null;
  /** Broken chord: the chord tone indexes played on these eighth-note steps of the bar. */
  readonly arp: (Voice & { readonly steps: readonly (readonly [number, number])[] }) | null;
  readonly melody: Voice & { readonly density: number; readonly stepsOn: readonly number[] };
  readonly seed: number;
}

export const MUSIC_TRACKS: Readonly<Record<MusicId, MusicTrack>> = {
  // Start menu: a warm music-box lullaby (C major, I–vi–IV–V).
  menu: {
    bpm: 84,
    tonicHz: 261.63,
    bars: [
      { root: 0, chord: [0, 4, 7] },
      { root: 9, chord: [0, 3, 7] },
      { root: 5, chord: [0, 4, 7] },
      { root: 7, chord: [0, 4, 7] },
    ],
    scale: [0, 2, 4, 7, 9],
    pad: { wave: 'triangle', gain: 0.07, decayS: 2.4, lowpassHz: 900 },
    bass: { wave: 'sine', gain: 0.16, decayS: 0.9, oompah: false },
    arp: {
      wave: 'sine',
      gain: 0.1,
      decayS: 0.7,
      lowpassHz: 3000,
      steps: [
        [0, 0],
        [2, 1],
        [4, 2],
        [6, 1],
      ],
    },
    melody: { wave: 'triangle', gain: 0.13, decayS: 0.9, density: 0.4, stepsOn: [0, 2, 4, 6] },
    seed: 11,
  },
  // Standard: bright, bouncy marimba (G major, I–V–vi–IV).
  standard: {
    bpm: 104,
    tonicHz: 392,
    bars: [
      { root: 0, chord: [0, 4, 7] },
      { root: 7, chord: [0, 4, 7] },
      { root: 9, chord: [0, 3, 7] },
      { root: 5, chord: [0, 4, 7] },
    ],
    scale: [0, 2, 4, 7, 9],
    pad: { wave: 'triangle', gain: 0.045, decayS: 2, lowpassHz: 1200 },
    bass: { wave: 'triangle', gain: 0.17, decayS: 0.3, oompah: true },
    arp: null,
    melody: {
      wave: 'sine',
      gain: 0.17,
      decayS: 0.35,
      density: 0.62,
      stepsOn: [0, 1, 2, 3, 4, 5, 6, 7],
    },
    seed: 23,
  },
  // Galaxy: slow, wide and shimmering (A minor with a lifted sixth, long pads, high arps).
  galaxy: {
    bpm: 66,
    tonicHz: 220,
    bars: [
      { root: 0, chord: [0, 3, 7, 10] },
      { root: 8, chord: [0, 4, 7, 11] },
      { root: 3, chord: [0, 4, 7, 11] },
      { root: 10, chord: [0, 4, 7] },
    ],
    scale: [0, 3, 5, 7, 10],
    pad: { wave: 'sawtooth', gain: 0.035, decayS: 4, lowpassHz: 700 },
    bass: { wave: 'sine', gain: 0.15, decayS: 2.4, oompah: false },
    arp: {
      wave: 'sine',
      gain: 0.07,
      decayS: 1.4,
      steps: [
        [0, 4],
        [1, 3],
        [3, 5],
        [4, 4],
        [6, 6],
        [7, 5],
      ],
    },
    melody: { wave: 'sine', gain: 0.1, decayS: 2.2, density: 0.22, stepsOn: [0, 4] },
    seed: 37,
  },
  // Ocean: rolling, watery arpeggios (D major 7ths).
  ocean: {
    bpm: 78,
    tonicHz: 293.66,
    bars: [
      { root: 0, chord: [0, 4, 7, 11] },
      { root: 7, chord: [0, 4, 7, 11] },
      { root: 11, chord: [0, 3, 7, 10] },
      { root: 5, chord: [0, 4, 7, 11] },
    ],
    scale: [0, 2, 4, 7, 9],
    pad: { wave: 'sine', gain: 0.07, decayS: 3, lowpassHz: 1000 },
    bass: { wave: 'sine', gain: 0.15, decayS: 1.6, oompah: false },
    arp: {
      wave: 'triangle',
      gain: 0.1,
      decayS: 0.9,
      lowpassHz: 2200,
      steps: [
        [0, 0],
        [1, 1],
        [2, 2],
        [3, 3],
        [4, 2],
        [5, 1],
        [6, 0],
        [7, 1],
      ],
    },
    melody: { wave: 'sine', gain: 0.11, decayS: 1.5, density: 0.28, stepsOn: [0, 4] },
    seed: 41,
  },
  // Farm: a friendly folk "oom-pah" (F major, I–IV–I–V).
  farm: {
    bpm: 110,
    tonicHz: 349.23,
    bars: [
      { root: 0, chord: [0, 4, 7] },
      { root: 5, chord: [0, 4, 7] },
      { root: 0, chord: [0, 4, 7] },
      { root: 7, chord: [0, 4, 7, 10] },
    ],
    scale: [0, 2, 4, 5, 7, 9],
    pad: { wave: 'triangle', gain: 0.04, decayS: 1.6, lowpassHz: 1100 },
    bass: { wave: 'triangle', gain: 0.2, decayS: 0.28, oompah: true },
    arp: {
      wave: 'square',
      gain: 0.035,
      decayS: 0.2,
      lowpassHz: 1500,
      steps: [
        [2, 1],
        [3, 2],
        [6, 1],
        [7, 2],
      ],
    },
    melody: { wave: 'triangle', gain: 0.15, decayS: 0.45, density: 0.5, stepsOn: [0, 2, 4, 6] },
    seed: 53,
  },
};

/** Where the player plays: the context and a gain node that already carries the music volume. */
export interface MusicPort {
  readonly ctx: ContextLike;
  readonly out: GainLike;
}

const LOOKAHEAD_S = 0.9;
const TICK_MS = 250;
const FADE_IN_S = 1.6;
const FADE_OUT_S = 1.2;

interface Playing {
  readonly id: MusicId;
  readonly track: MusicTrack;
  readonly gain: GainLike;
  readonly rnd: () => number;
  timer: ReturnType<typeof setInterval>;
  nextT: number;
  step: number;
  /** Melody position in the (two-octave) scale. */
  pos: number;
}

/**
 * Plays one generative track at a time, crossfading when it changes. Scheduling is ahead-of-time
 * on the audio clock (a 250 ms timer tops up 0.9 s), so a busy frame cannot make it stutter, and
 * nothing is created per frame. A track fades out and its nodes end on their own.
 */
export class MusicPlayer {
  readonly #port: () => MusicPort | null;
  #now: Playing | null = null;
  #fading = new Set<ReturnType<typeof setTimeout>>();

  constructor(port: () => MusicPort | null) {
    this.#port = port;
  }

  get current(): MusicId | null {
    return this.#now?.id ?? null;
  }

  /** Starts `id` (crossfading from the current track), or stops with null. Same id: no-op. */
  play(id: MusicId | null): void {
    if (this.#now?.id === id) return;
    try {
      this.#fadeOutCurrent();
      if (id !== null) this.#start(id);
    } catch (err) {
      reportError(err); // music is a nicety: log it, never break the app
    }
  }

  dispose(): void {
    this.#fadeOutCurrent();
    for (const h of this.#fading) clearTimeout(h);
    this.#fading.clear();
  }

  #fadeOutCurrent(): void {
    const cur = this.#now;
    const port = this.#port();
    this.#now = null;
    if (cur === null) return;
    clearInterval(cur.timer);
    if (port === null) return;
    const t = port.ctx.currentTime;
    cur.gain.gain.cancelScheduledValues(t);
    cur.gain.gain.setTargetAtTime(0, t, FADE_OUT_S / 3);
    const h = setTimeout(
      () => {
        this.#fading.delete(h);
        cur.gain.disconnect();
      },
      (FADE_OUT_S + 1) * 1000,
    );
    this.#fading.add(h);
  }

  #start(id: MusicId): void {
    const port = this.#port();
    if (port === null) return;
    const { ctx, out } = port;
    const track = MUSIC_TRACKS[id];
    const gain = ctx.createGain();
    gain.connect(out);
    const t0 = ctx.currentTime;
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(1, t0 + FADE_IN_S);
    const p: Playing = {
      id,
      track,
      gain,
      rnd: seeded(track.seed),
      timer: setInterval(() => {
        this.#tick(p);
      }, TICK_MS),
      nextT: t0 + 0.08,
      step: 0,
      pos: 2,
    };
    this.#now = p;
    this.#tick(p);
  }

  #tick(p: Playing): void {
    const port = this.#port();
    if (port === null || this.#now !== p) return;
    const ctx = port.ctx;
    const stepS = 30 / p.track.bpm;
    // A long stall (throttled tab): skip ahead instead of firing a burst of old steps.
    if (p.nextT < ctx.currentTime - 0.5) p.nextT = ctx.currentTime + 0.05;
    while (p.nextT < ctx.currentTime + LOOKAHEAD_S) {
      this.#scheduleStep(ctx, p, p.nextT, stepS);
      p.nextT += stepS;
      p.step++;
    }
  }

  #scheduleStep(ctx: ContextLike, p: Playing, t: number, stepS: number): void {
    const tr = p.track;
    const s = p.step % 8;
    const bar = tr.bars[Math.floor(p.step / 8) % tr.bars.length];
    if (bar === undefined) return;
    const hz = (semis: number): number => tr.tonicHz * 2 ** (semis / 12);
    const barS = stepS * 8;

    if (s === 0) {
      for (const iv of bar.chord) {
        this.#note(ctx, p, tr.pad, hz(bar.root + iv - 12), t, barS * 1.1, 0.45, barS * 0.25);
      }
    }
    if (tr.bass !== null) {
      if (tr.bass.oompah) {
        if (s === 0 || s === 4) {
          const fifth = s === 4 ? (bar.chord[2] ?? 7) : 0;
          this.#note(ctx, p, tr.bass, hz(bar.root + fifth - 24), t, tr.bass.decayS, 0.01);
        }
      } else if (s === 0) {
        this.#note(ctx, p, tr.bass, hz(bar.root - 24), t, tr.bass.decayS, 0.04);
      }
    }
    if (tr.arp !== null) {
      for (const [at, tone] of tr.arp.steps) {
        if (at !== s) continue;
        const chord = bar.chord;
        const iv = (chord[tone % chord.length] ?? 0) + 12 * Math.floor(tone / chord.length);
        this.#note(ctx, p, tr.arp, hz(bar.root + iv), t, tr.arp.decayS, 0.01);
      }
    }
    const m = tr.melody;
    if (m.stepsOn.includes(s) && p.rnd() < m.density) {
      // A short random walk: every scale here is pentatonic-ish, so any path sounds consonant.
      const n = tr.scale.length;
      p.pos = Math.max(0, Math.min(2 * n - 1, p.pos + Math.round((p.rnd() - 0.5) * 4)));
      const semis = (tr.scale[p.pos % n] ?? 0) + (p.pos >= n ? 12 : 0);
      this.#note(ctx, p, m, hz(semis), t, m.decayS, 0.01);
    }
  }

  /** One enveloped note. Nodes end on their own and disconnect themselves. */
  #note(
    ctx: ContextLike,
    p: Playing,
    v: Voice,
    freq: number,
    t: number,
    durS: number,
    attackS: number,
    releaseS = 0,
  ): void {
    const osc = ctx.createOscillator();
    osc.type = v.wave;
    osc.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(v.gain, t + Math.max(0.005, attackS));
    g.gain.exponentialRampToValueAtTime(0.0001, t + durS + releaseS);
    osc.connect(g);
    let filter: ReturnType<ContextLike['createBiquadFilter']> | null = null;
    if (v.lowpassHz !== undefined) {
      filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = v.lowpassHz;
      g.connect(filter);
      filter.connect(p.gain);
    } else g.connect(p.gain);
    osc.onended = () => {
      osc.disconnect();
      g.disconnect();
      filter?.disconnect();
    };
    osc.start(t);
    osc.stop(t + durS + releaseS + 0.05);
  }
}
