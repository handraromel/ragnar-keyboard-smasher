import { seeded } from '../core/rng';
import type { AmbientRecipe } from './sound-profile';

const TAU = Math.PI * 2;
const SEAM_S = 0.5; // crossfade at the loop point for the noise-based beds

/** Dark, slowly-swelling noise, made seamless by crossfading its tail into its head. */
function noiseBed(
  n: number,
  sr: number,
  seconds: number,
  swells: number,
  alpha: number,
  seed: number,
): Float32Array {
  const rnd = seeded(seed);
  const seam = Math.round(SEAM_S * sr);
  const y = new Float32Array(n + seam);
  let lp = 0;
  for (let i = 0; i < y.length; i++) {
    lp += alpha * (rnd() * 2 - 1 - lp); // one-pole low-pass: noise → a soft hiss
    y[i] = lp;
  }
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const k = i < seam ? i / seam : 1;
    const v = i < seam ? (y[i] ?? 0) * k + (y[n + i] ?? 0) * (1 - k) : (y[i] ?? 0);
    out[i] = v * (0.55 + 0.45 * Math.sin((TAU * swells * i) / n + 1.3));
  }
  void seconds;
  return out;
}

function normalize(buf: Float32Array, peak: number): Float32Array {
  let max = 1e-6;
  for (const v of buf) max = Math.max(max, Math.abs(v));
  const g = peak / max;
  for (let i = 0; i < buf.length; i++) buf[i] = (buf[i] ?? 0) * g;
  return buf;
}

/**
 * Renders a synthesized ambient bed as one loop of mono samples (docs/assets.md). Deterministic
 * (seeded), seamless (integer cycles or a crossfaded seam) and quiet (peak ≤ 0.5; the engine
 * plays it at a quarter of the volume and ducks it under effects).
 */
export function renderAmbient(recipe: AmbientRecipe, sampleRate: number): Float32Array {
  const n = Math.round(recipe.seconds * sampleRate);
  switch (recipe.kind) {
    case 'hum': {
      // Space "twinkles": a very quiet major chord with soft music-box notes over it.
      const out = new Float32Array(n);
      // Every partial has a whole number of cycles in the loop, so the seam cannot click.
      const partials = [2, 2.5, 3].map((m) => ({
        f: Math.max(1, Math.round(recipe.baseHz * m * recipe.seconds)) / recipe.seconds,
        a: 0.03,
      }));
      for (let i = 0; i < n; i++) {
        const t = i / sampleRate;
        let v = 0;
        for (const p of partials) v += p.a * Math.sin(TAU * p.f * t);
        out[i] = v * (0.7 + 0.3 * Math.sin((TAU * i) / n));
      }
      const rnd = seeded(17);
      const notes = [8, 10, 12, 16, 20]; // C6 E6 G6 C7 E7 over a C3 base
      for (let at = 0.3; at + 0.9 < recipe.seconds; at += 0.9) {
        const f = recipe.baseHz * (notes[Math.floor(rnd() * notes.length)] ?? 8);
        const i0 = Math.round(at * sampleRate);
        const len = Math.round(0.8 * sampleRate);
        for (let i = 0; i < len && i0 + i < n; i++) {
          const t = i / sampleRate;
          const env = Math.min(1, t / 0.01) * Math.exp(-t * 6) * (1 - i / len);
          out[i0 + i] = (out[i0 + i] ?? 0) + Math.sin(TAU * f * t) * env * 0.16;
        }
      }
      return out;
    }
    case 'waves':
      return normalize(
        noiseBed(
          n,
          sampleRate,
          recipe.seconds,
          Math.max(1, Math.round(recipe.seconds / 5)),
          0.045,
          21,
        ),
        0.45,
      );
    case 'birds': {
      const rnd = seeded(33);
      const out = noiseBed(n, sampleRate, recipe.seconds, 2, 0.02, 9); // a faint breeze
      normalize(out, 0.08);
      const calls = Math.max(3, Math.round(recipe.seconds / 1.8));
      for (let c = 0; c < calls; c++) {
        const start = 0.4 + rnd() * (recipe.seconds - 1.4);
        // Tunes, not noise: each bird sings on a note of a high C major pentatonic.
        const base = [2093, 2349, 2637, 3136][Math.floor(rnd() * 4)] ?? 2093;
        const chirps = 2 + Math.floor(rnd() * 3);
        for (let k = 0; k < chirps; k++) {
          const t0 = start + k * 0.16;
          const len = Math.round(0.11 * sampleRate);
          const i0 = Math.round(t0 * sampleRate);
          let phase = 0;
          for (let i = 0; i < len && i0 + i < n; i++) {
            const u = i / len;
            const f = base * (1 + 0.12 * u) * (k % 2 === 0 ? 1 : 1.25);
            phase += (TAU * f) / sampleRate;
            out[i0 + i] = (out[i0 + i] ?? 0) + Math.sin(phase) * Math.sin(Math.PI * u) ** 2 * 0.2;
          }
        }
      }
      return out;
    }
    case 'crickets': {
      // A friendly night: two soft "chirrup"s a second, rounded so they never buzz.
      const out = new Float32Array(n);
      const group = Math.round(0.5 * sampleRate);
      const step = Math.round(0.07 * sampleRate);
      const len = Math.round(0.045 * sampleRate);
      const f = 2637;
      for (let i = 0; i < n; i++) {
        const g = i % group;
        const k = g % step;
        if (g < step * 3 && k < len) {
          const env = Math.sin((Math.PI * k) / len) ** 2;
          out[i] = Math.sin((TAU * f * i) / sampleRate) * env * 0.06;
        }
      }
      return out;
    }
  }
}
