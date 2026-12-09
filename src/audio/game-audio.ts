import type { GameEvent } from '../game/game-events';
import { soundsFor, type ThemePack } from '../themes/theme';
import type { AudioEngine } from './audio-engine';
import type { Speech } from './speech';

export interface AudioPrefs {
  soundOn: boolean;
  sayLetters: boolean;
}

/**
 * The one place that turns game events into sound and speech. The game only calls the listener
 * this returns, so game code never imports audio. Settings (Phase 5) will feed `prefs`.
 */
export function createGameAudio(
  engine: AudioEngine,
  speech: Speech,
  prefs: () => AudioPrefs,
): (e: Readonly<GameEvent>) => void {
  return (e) => {
    const p = prefs();
    if (!p.soundOn) return;
    switch (e.type) {
      case 'letter':
        engine.playLetter(e.glyph);
        if (p.sayLetters) speech.speakLetter(e.glyph);
        break;
      case 'shape':
        engine.playCharacter(e.sprite);
        break;
      case 'combo':
        engine.playCombo();
        if (p.sayLetters) speech.speakCheer('combo'); // the voice, not an effect: it follows its toggle
        break;
      case 'peekaboo':
        engine.playTada();
        if (p.sayLetters) speech.speakCheer('peekaboo');
        break;
      case 'wheel':
        engine.playWheel();
        break;
    }
  };
}

/** Activate a theme's sounds. Failures inside are logged by the engine; this never throws. */
export function activateThemeSounds(
  engine: AudioEngine,
  theme: ThemePack,
  night = false,
): Promise<void> {
  return engine.loadTheme(soundsFor(theme, night), theme.sound);
}
