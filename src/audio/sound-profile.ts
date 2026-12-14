/**
 * Sound data for a theme (§6.8). Data, not code: the engine turns a recipe into oscillators.
 * Used for letters, for combos / peek-a-boo, and for any character whose sound file is missing or
 * fails to decode.
 */
export interface ToneRecipe {
  readonly wave: 'sine' | 'triangle' | 'square' | 'sawtooth';
  /** Start frequency in Hz. Ignored for pitched notes (letters, arpeggio), which override it. */
  readonly hz: number;
  /** End frequency as a ratio of `hz`, reached over the whole tone (a pitch sweep). */
  readonly sweep?: number;
  readonly attackMs: number;
  readonly decayMs: number;
  /** Peak gain 0..1 before the master volume. */
  readonly gain: number;
  /** FM: modulator frequency = carrier × ratio, depth in Hz. Gives bell-like tones. */
  readonly fm?: { readonly ratio: number; readonly depth: number };
  /** Send to the shared echo (one node for the whole engine). */
  readonly echo?: boolean;
  /** Pitch wobble (a "moo", a whale): LFO rate in Hz and depth in Hz. */
  readonly vibrato?: { readonly hz: number; readonly depth: number };
  /** Low-pass cutoff in Hz: rounds a saw or square into an animal / engine sound. */
  readonly lowpassHz?: number;
  /**
   * Play the tone several times (cheep-cheep, toot-toot, a little arpeggio). Each repeat's pitch is
   * `semitones[i]` above `hz` when given (a tune), otherwise × `pitchStep`.
   */
  readonly repeat?: {
    readonly count: number;
    readonly gapMs: number;
    readonly pitchStep?: number;
    readonly semitones?: readonly number[];
  };
}

export interface SoundProfile {
  /** Pentatonic scale as semitone offsets above `baseHz`; two octaves are used. */
  readonly scale: readonly number[];
  readonly baseHz: number;
  /** Timbre of pitched notes (letters, combo arpeggio, ta-da). `hz` is replaced per note. */
  readonly note: ToneRecipe;
  /** One recipe per character, same order as the theme's `characters`. */
  readonly characters: readonly ToneRecipe[];
  /** Wheel effect sound. */
  readonly wheel: ToneRecipe;
}

/**
 * A synthesized ambient bed (docs/assets.md): the engine renders a seamless loop into an
 * `AudioBuffer` at theme load, so no sound file is shipped.
 */
export type AmbientRecipe =
  | { readonly kind: 'hum'; readonly baseHz: number; readonly seconds: number }
  | { readonly kind: 'waves'; readonly seconds: number }
  | { readonly kind: 'birds'; readonly seconds: number }
  | { readonly kind: 'crickets'; readonly seconds: number };

/** A theme's sounds: asset URLs (Ogg Opus) decoded once at theme load, or synthesized recipes. */
export interface ThemeSounds {
  /** One URL per character, same order as `characters`; may be shorter (missing → synthesized). */
  readonly perCharacter: readonly string[];
  /** Seamless quiet loop (a file URL or a synthesized recipe), or null (Standard is clean). */
  readonly ambient: string | AmbientRecipe | null;
  readonly tada: string | null;
}

/** Frequency of note `step` (0-based, wraps over two octaves of the pentatonic scale). */
export function noteHz(profile: SoundProfile, step: number): number {
  const n = profile.scale.length;
  const i = ((step % (2 * n)) + 2 * n) % (2 * n);
  const semis = (profile.scale[i % n] ?? 0) + (i >= n ? 12 : 0);
  return profile.baseHz * 2 ** (semis / 12);
}

/** Letters and digits map to a fixed note, so "A" always sounds the same. */
export function letterStep(char: string): number {
  return char.toUpperCase().codePointAt(0) ?? 0;
}
