import { AudioEngine, createBrowserContext } from './audio/audio-engine';
import { activateThemeSounds, createGameAudio } from './audio/game-audio';
import { MusicPlayer, type MusicId } from './audio/music';
import { createBrowserSpeech } from './audio/speech';
import { AppController } from './app/app-controller';
import { ExitGuard } from './app/exit-guard';
import { installGlobalErrorHandlers, reportError, setErrorSink } from './core/errors';
import { createReducedMotion } from './core/reduced-motion';
import { browserStorage, SettingsStore, type SettingsV1 } from './core/settings';
import { PlaySession } from './game/play-session';
import { InputRouter } from './input/input-router';
import { IntentQueue } from './input/intent-queue';
import { createIdbBackend, ProfileStore } from './profile/profile-store';
import { createShell } from './shell';
import { AvatarBitmap } from './profile/avatar-bitmap';
import { drawThumbnail } from './render/thumbnail';
import { ThemeRegistry } from './themes/registry';
import { soundsFor, type ThemeId } from './themes/theme';
import { standardTheme } from './themes/standard';
import { ThemeThumbnails } from './ui/theme-thumbnails';
import { AvatarCropper } from './ui/avatar-cropper';
import { BackStack } from './ui/back-stack';
import { byId } from './ui/dom';
import { mountErrorPanel, showBootFailure } from './ui/error-panel';
import { mountEscIndicator } from './ui/esc-indicator';
import { ProfileEditor } from './ui/profile-editor';
import { SettingsSheet } from './ui/settings-sheet';
import { mountStartMenu, showAvatarSaved } from './ui/start-menu';
import { createToastHost } from './ui/toast';

const BOOT_FAILED_MESSAGE = 'Something went wrong while starting. Please reload.';

/** Bootstrap: wire the modules, install the global error hooks (§6.10). */
function boot(): void {
  installGlobalErrorHandlers();

  const shell = createShell();
  const controller = new AppController(shell);
  const toasts = createToastHost(byId('toast', HTMLElement));
  const showFatal = mountErrorPanel(controller);
  setErrorSink({ toast: (m) => toasts.show(m), fatal: showFatal });

  // Settings first: everything else reads them. A corrupt value shows "Settings were reset".
  const settings = new SettingsStore({ storage: browserStorage() });
  // One theme source (§6.11). Standard is bundled; the others are lazy chunks, imported once.
  const registry = new ThemeRegistry({
    standard: standardTheme,
    loaders: {
      standard: () => Promise.resolve(standardTheme),
      galaxy: () => import('./themes/galaxy').then((m) => m.galaxyTheme),
      ocean: () => import('./themes/ocean').then((m) => m.oceanTheme),
      farm: () => import('./themes/farm').then((m) => m.farmTheme),
    },
  });
  const root = document.documentElement;
  root.dataset.scheme = settings.current.scheme; // the CSS colours follow at once (cross-fade)

  const guard = new ExitGuard(controller, { onProgress: mountEscIndicator() });
  const intents = new IntentQueue();
  const reducedMotion = createReducedMotion();

  // One AudioContext, created now (it starts suspended) and resumed inside the Play click (§6.8).
  const audio = new AudioEngine({ createContext: createBrowserContext });
  const speech = createBrowserSpeech();
  void activateThemeSounds(audio, standardTheme, settings.current.scheme === 'night');
  void speech.detect();

  // Settings → audio. "Game sound" off and Mute silence everything (effects, ambient, speech);
  // "Say letter names" only gates the voice, so muting the voice never mutes the effects.
  const audible = (s: Readonly<SettingsV1>): boolean => s.soundOn && !s.muted;
  const syncAudio = (): void => {
    const s = settings.current;
    audio.setVolume(s.volume);
    audio.setMuted(!audible(s));
    speech.setVolume(s.volume);
    speech.setVoice(s.voice);
    audio.setAmbient(controller.state === 'Locked' && audible(s));
    if (!audible(s)) speech.cancel();
  };
  // Music: the menu has its own track; while playing, the active theme's. A theme picked in
  // Settings only changes the music once play starts (the menu keeps its own track).
  const music = new MusicPlayer(() => audio.musicPort);
  const syncMusic = (): void => {
    const s = settings.current;
    audio.setMusicVolume(s.musicVolume);
    const wanted = s.musicOn && audible(s);
    const id: MusicId = controller.state === 'Locked' ? registry.active.pack.id : 'menu';
    music.play(wanted ? id : null);
    document.body.dataset.music = wanted ? 'on' : 'off';
  };
  syncAudio();
  syncMusic();
  settings.subscribe(() => {
    syncAudio();
    syncMusic();
  });
  controller.subscribe((state) => {
    syncAudio();
    syncMusic();
    if (state !== 'Locked') speech.cancel();
  });

  const store = new ProfileStore({ backend: createIdbBackend() });
  void store.init();
  const back = new BackStack();
  const cropper = new AvatarCropper(back);
  const sheetRef: { current: SettingsSheet | null } = { current: null };
  const editor = new ProfileEditor(
    store,
    cropper,
    (message) => {
      const sheet = sheetRef.current;
      if (sheet?.isOpen === true) sheet.showPhotoMessage(message);
      else if (message !== null) toasts.show(message); // opened from the menu's camera badge
    },
    showAvatarSaved,
  );
  const sheet = new SettingsSheet({
    settings,
    speech,
    store,
    editor,
    back,
    thumbnails: new ThemeThumbnails({
      registry,
      canvases: new Map(
        [...document.querySelectorAll<HTMLCanvasElement>('canvas[data-thumb]')].map((c) => [
          c.dataset.thumb as ThemeId,
          c,
        ]),
      ),
      scheme: () => settings.current.scheme,
      draw: drawThumbnail,
    }),
    onVolumeCommit: () => {
      audio.playCharacter(0); // a short theme sound so the parent hears the level (§3.4)
    },
    onVoiceCommit: () => {
      if (audible(settings.current) && settings.current.sayLetters) speech.preview();
    },
    onGesture: () => {
      void audio.unlock();
    },
  });
  sheetRef.current = sheet;

  mountStartMenu({
    themeLoading: registry,
    controller,
    shell,
    store,
    sheet,
    editor,
    onPlayGesture: () => {
      void audio.unlock();
    },
    onQuit: () => {
      settings.flush();
    },
    onLetterTap: (ch) => {
      void audio.unlock();
      if (audible(settings.current)) audio.playLetter(ch);
    },
    keyboardLockAvailable: typeof navigator.keyboard?.lock === 'function',
  }); // first, so the canvas is sized before the loop measures it

  const session = new PlaySession({
    canvas: byId('game', HTMLCanvasElement),
    controller,
    guard,
    intents,
    theme: standardTheme,
    scheme: settings.current.scheme,
    reducedMotion,
    onEvent: createGameAudio(audio, speech, () => ({
      soundOn: audible(settings.current),
      sayLetters: settings.current.sayLetters,
    })),
  });
  // A theme or scheme becomes active: one cross-fade in the scene, the matching sounds, and
  // `data-theme` (set only now, so what the page says is what is actually showing).
  registry.onChange((active) => {
    session.setActive(active);
    root.dataset.theme = active.pack.id;
    void audio.loadTheme(soundsFor(active.pack, active.scheme === 'night'), active.pack.sound);
    syncMusic();
  });
  settings.subscribe((s, previous) => {
    root.dataset.scheme = s.scheme;
    if (s.theme !== previous.theme || s.scheme !== previous.scheme) {
      void registry.activate(s.theme, s.scheme);
    }
  });
  void registry.activate(settings.current.theme, settings.current.scheme); // the saved theme, at boot

  // Ragnar's peek-a-boo photo: decoded once when Play starts (§3.7.3).
  const avatarBitmap = new AvatarBitmap({
    url: () => store.url,
    onBitmap: (b) => {
      session.setAvatar(b);
    },
  });
  controller.subscribe((state) => {
    if (state === 'Locking') void avatarBitmap.refresh();
  });
  // The sheet covers the whole scene: stop drawing it while it is open (§3.7.4).
  sheet.subscribeOpen((open) => {
    session.setPaused(open);
  });

  const router = new InputRouter(
    controller,
    guard,
    {
      queue: intents,
      wake: () => {
        session.wake();
      },
    },
    back.handle,
  );
  router.start((cb) => shell.onSyntheticKey(cb));

  // A browser starts the AudioContext suspended: the menu music begins at the first touch.
  window.addEventListener(
    'pointerdown',
    () => {
      void audio.unlock();
    },
    { once: true },
  );

  // A write is debounced by 300 ms; do not lose one when the window goes away.
  window.addEventListener('pagehide', () => {
    settings.flush();
  });

  // The canvas draws Fredoka text; the menu may not have asked for the face yet.
  document.fonts.load("700 100px 'Fredoka'").catch((err: unknown) => {
    reportError(err); // logged only: the canvas falls back to ui-rounded, system-ui (§9)
  });

  // If the platform is already locked (renderer reloaded after a crash), resume as Locked.
  void controller.init();
}

try {
  boot();
} catch (err) {
  reportError(err);
  showBootFailure(BOOT_FAILED_MESSAGE);
}
