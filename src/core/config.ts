/** Constants: the single config source (§6.1). Not user settings. */

export const ESC_HOLD_MS = 10_000; // hold Esc this long to leave play
export const ESC_INDICATOR_AFTER_MS = 2000; // show the progress ring after this
export const ESC_REPEAT_GAP_MS = 1000; // stuck-key protection (§3.2)
export const INACTIVITY_RETURN_MS = 5 * 60_000; // no input this long → back to the start menu
export const PEEKABOO_COOLDOWN_MS = 20_000;
export const PEEKABOO_RANDOM_INPUTS: readonly [number, number] = [15, 40];
export const MAX_ENTITIES = 80;
export const MAX_SPAWNS_PER_FRAME = 8; // flood protection when mashing
export const ENTITY_LIFETIME_MS = 2500;
export const MAX_AUDIO_VOICES = 8;
export const MAX_DPR = 2; // cap the backing-store size on 4K screens
export const REFOCUS_THROTTLE_MS = 250;

/** A lock/unlock request that has not settled after this long is treated as failed (§6.3). */
export const TRANSITION_TIMEOUT_MS = 5000;

// Animation (§3.7)
export const MAX_PARTICLES = 300; // shared by bursts, trails, combos
export const ENTER_MS = 180;
export const EXIT_MS = 500;
export const FAST_EXIT_MS = 150; // recycled entity
export const COMBO_INPUTS = 6; // inputs within COMBO_WINDOW_MS → celebration
export const COMBO_WINDOW_MS = 1000;
export const COMBO_COOLDOWN_MS = 5000;
export const AMBIENT_IDLE_MS = 8000; // then: menu 30 fps, game loop sleeps
export const MOTION = { fast: 120, base: 220, slow: 400 } as const;

// Profile picture (§3.4)
export const AVATAR_MAX_INPUT_BYTES = 15 * 1024 * 1024;
export const AVATAR_SIZE_PX = 512;

// Toasts (§6.10): one per message, at most one every 3 s.
export const TOAST_MIN_INTERVAL_MS = 3000;
export const TOAST_VISIBLE_MS = 5000;

// Play engine (Phase 3). Tuned constants, not preferences.
export const ENTITY_DYING_SLOTS = 32; // extra storage so a recycled entity can play its fast exit
export const INTENT_QUEUE_SIZE = 64; // ring buffer between the router and the frame loop
export const MAX_FRAME_DT_MS = 50; // dt clamp after a stall (§6.6)
export const IDLE_PHASE_MS = ENTITY_LIFETIME_MS - ENTER_MS - EXIT_MS; // shapes: 1820 ms
export const LETTER_IDLE_MS = 2200; // letters hold still longer (§3.7.3)
export const LETTER_SCALE = 1.35; // letters pop in larger than shapes
export const BURST_PARTICLES: readonly [number, number] = [6, 10];
export const PARTICLE_LIFE_MS = 650;
export const TRAIL_PARTICLE_LIFE_MS = 800;
export const CELEBRATION_MS = 1000; // combo shower length
export const CELEBRATION_PARTICLES_PER_FRAME = 3;
export const RIPPLE_MS = 900; // wheel effect (Standard: colour ripple)
export const MAX_RIPPLES = 4;
export const SCENE_CYCLE_MS = 40_000; // Standard scene: one slow colour loop
export const AMBIENT_FRAME_MS = 1000 / 30; // ambient mode runs at 30 fps
export const AMBIENT_SPAWN_MS = 2000; // ambient director: one slow character this often
export const CURSOR_SMOOTHING_PER_MS = 0.02; // fraction of the gap closed per ms (frame-rate independent)
export const CURSOR_SIZE_PX = 44;

// Settings (§6.9)
export const SETTINGS_KEY = 'ragnar.settings.v1';
export const SETTINGS_WRITE_DEBOUNCE_MS = 300;
export const RESET_CONFIRM_MS = 3000; // "Reset all settings": tap twice within this
export const SCHEME_FADE_MS = 300; // canvas cross-fade on a scheme change (§3.7.2)
// Audio (Phase 4). The values the user can change live in settings.ts (DEFAULT_SETTINGS).
/**
 * AudioContext latency hint: 0 = the smallest buffer the device accepts (2.7 ms vs 10.7 ms for
 * 'interactive' on the dev machine, measured in Electron on PipeWire). Output latency of the sound
 * server (~23 ms there) is outside the app's control; see docs/performance.md.
 */
export const AUDIO_LATENCY_HINT = 0;

// Themes (Phase 6)
export const ATLAS_BASE_PX = 192; // sprite bitmap edge in CSS px, × min(dpr, MAX_DPR) (§6.11)
export const THUMBNAIL_ATLAS_PX = 96; // the Settings thumbnails' own, smaller atlas
export const THEME_SWITCH_CACHED_MS = 100; // budgets (§10), asserted by the perf spec
export const THEME_SWITCH_FIRST_MS = 400;
export const PEEKABOO_MS = 1500; // how long Ragnar stays in view
export const PEEKABOO_SLIDE_MS = 320; // slide in / out
export const THUMBNAIL_SIZE = { w: 192, h: 108 } as const; // CSS px of a theme card's live thumbnail
export const AMBIENT_SAMPLE_RATE = 22_050; // synthesized ambient beds are low-passed anyway
export const PEEKABOO_PHOTO_RATIO = 0.6; // photo radius ÷ frame half-size (the frame art's hole)

// Voice: a gentle, light teacher for children under 5. Two choices in Settings; every tunable is
// here. `pitch` / `rate` are multipliers on the espeak voice's own (1 = unchanged). A man's voice
// was too heavy at 0.8, so both voices now sit at or above 1 and speak a touch slower than normal.
// `variants` are espeak-ng "+name" variants, best first; the picker ignores anything not listed.
export type VoiceId = 'man' | 'woman';
export const VOICE_IDS: readonly VoiceId[] = ['man', 'woman'];
export interface VoiceProfile {
  readonly pitch: number;
  readonly rate: number;
  readonly cheerPitch: number; // praise is a little brighter than the letters
  readonly pitchJitter: number; // ± per utterance, so the same letter is never said flatly
  readonly rateJitter: number;
  readonly variants: readonly string[];
}
export const VOICE_PROFILES: Readonly<Record<VoiceId, VoiceProfile>> = {
  man: {
    pitch: 1.1,
    rate: 0.92,
    cheerPitch: 1.2,
    pitchJitter: 0.05,
    rateJitter: 0.04,
    // john and ed are the lightest men; Michael / Mike / robert / david are deep.
    variants: ['john', 'ed', 'adam', 'paul', 'max', 'reed', 'michael', 'mike', 'robert', 'david'],
  },
  woman: {
    pitch: 1.12,
    rate: 0.82, // slow and clear, with room between words
    cheerPitch: 1.25,
    pitchJitter: 0.04,
    rateJitter: 0.03,
    // steph* are clean and soft; f5 has no roughness; f1/f3/f4 are more theatrical.
    variants: ['steph', 'steph2', 'steph3', 'f5', 'f2', 'f4', 'f3', 'f1', 'linda', 'annie'],
  },
};
export const VOICE_CHEER_GAP_MS = 1500; // praise is rate-limited on its own, apart from the letters
export const VOICE_CHEERS: readonly string[] = [
  'Wow!',
  'Yay!',
  'Great job!',
  'Hooray!',
  'Super smashing!',
  'Whee!',
];
export const VOICE_PEEKABOO = 'Peek-a-boo!';
export const PEEKABOO_AVATAR_PX = 256; // the peek-a-boo photo bitmap (decoded once when Play starts)
