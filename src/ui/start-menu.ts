import type { AppController } from '../app/app-controller';
import type { AppState } from '../app/states';
import type { ProfileStore } from '../profile/profile-store';
import type { Shell } from '../shell/shell';
import { byId } from './dom';
import type { ProfileEditor } from './profile-editor';
import type { SettingsSheet } from './settings-sheet';

const TITLE_TILTS_DEG = [-4, 3, -2, 4, -3, 2] as const;

export const WEB_DESKTOP_CHIP = 'For a fully locked experience, use the desktop app';
/** §9: Keyboard Lock is unavailable (Firefox/Safari). */
export const WEB_NO_KEYBOARD_LOCK_NOTE =
  "Some browser shortcuts can't be blocked here — use the desktop app.";

export interface StartMenuDeps {
  controller: AppController;
  shell: Shell;
  store: ProfileStore;
  sheet: SettingsSheet;
  editor: ProfileEditor;
  /** Runs synchronously inside the Play click (user gesture): e.g. audio unlock. */
  onPlayGesture?: () => void;
  /** Runs before a quit request (e.g. flush pending settings). */
  onQuit?: () => void;
  /** A title letter was tapped: play its note (the same note the game gives that letter). */
  onLetterTap?: (ch: string) => void;
  keyboardLockAvailable: boolean;
  /** The theme registry: Play stays disabled, reading "Loading theme…", while a theme loads (§3.3). */
  themeLoading?: {
    readonly loading: boolean;
    subscribeLoading(fn: (l: boolean) => void): () => void;
  };
}

/**
 * The start menu (§3.3): avatar with halo and camera badge, title, Play, Settings, footer.
 * Text is set with `textContent` only; per-element values go through `style.setProperty`
 * (CSP, §8). The title colours are `var(--cN)` so a scheme change cross-fades in CSS.
 * Entrance, idle and transition animations are CSS keyed to `data-enter` and `body[data-state]`.
 */
export function mountStartMenu(d: StartMenuDeps): void {
  const { controller, shell, store, sheet, editor } = d;

  const letters = byId('title-letters', HTMLSpanElement);
  [...'Ragnar'].forEach((ch, i) => {
    const span = document.createElement('span');
    span.textContent = ch;
    span.style.setProperty('--i', String(i));
    span.style.setProperty('--c', `var(--c${(i % 5) + 1})`);
    span.style.setProperty('--tilt', `${TITLE_TILTS_DEG[i] ?? 0}deg`);
    span.addEventListener('pointerdown', () => {
      if (sheet.isOpen || controller.state !== 'Menu') return;
      d.onLetterTap?.(ch);
      // A squash-and-hop on top of the CSS animations (it uses `scale`, they use `translate`).
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        span.animate(
          [
            { scale: '1' },
            { scale: '1.28 0.78', offset: 0.25 },
            { scale: '0.92 1.12', offset: 0.55 },
            { scale: '1' },
          ],
          { duration: 420, easing: 'ease-out' },
        );
      }
    });
    letters.append(span);
  });

  // Drifting music notes: decoration that only shows while the menu music is on (CSS keyed to
  // body[data-music]). Their positions and timings are per-element custom properties (CSP, §8).
  const notes = byId('music-notes', HTMLElement);
  ['♪', '♫', '♪', '♫', '♪'].forEach((glyph, i) => {
    const n = document.createElement('span');
    n.textContent = glyph;
    n.style.setProperty('--x', `${[-62, 54, -28, 70, 8][i] ?? 0}%`);
    n.style.setProperty('--d', `${i * 1.7}s`);
    n.style.setProperty('--nc', `var(--c${((i * 2) % 5) + 1})`);
    notes.append(n);
  });

  const play = byId('play', HTMLButtonElement);
  const settingsBtn = byId('settings', HTMLButtonElement);
  const badge = byId('change-photo', HTMLButtonElement);
  const quit = byId('quit', HTMLButtonElement);
  const webChip = byId('web-chip', HTMLElement);
  const menu = byId('menu', HTMLElement);
  const avatar = byId('avatar', HTMLImageElement);
  const glow = byId('relock-glow', HTMLElement);

  quit.hidden = shell.kind !== 'desktop';
  webChip.hidden = shell.guarantees.blocksEscExit;
  webChip.textContent = d.keyboardLockAvailable ? WEB_DESKTOP_CHIP : WEB_NO_KEYBOARD_LOCK_NOTE;

  avatar.src = store.url;
  const wrap = avatar.parentElement;
  wrap?.addEventListener('animationend', (e) => {
    if (e.target === avatar) delete wrap.dataset.saved; // the pop finished: ready for the next save
  });
  store.subscribe((url) => {
    avatar.src = url;
  });

  play.addEventListener('click', () => {
    if (sheet.isOpen) return; // no lock request from behind the sheet (§6.3)
    d.onPlayGesture?.();
    void controller.play();
  });
  settingsBtn.addEventListener('click', () => {
    sheet.open(settingsBtn);
  });
  badge.addEventListener('click', () => {
    editor.choose();
  });
  quit.addEventListener('click', () => {
    d.onQuit?.();
    void controller.quit();
  });

  controller.subscribeRelockPending((pending) => {
    glow.hidden = !pending;
  });

  const playLabel = play.querySelector('span');
  let loading = d.themeLoading?.loading ?? false;
  const showLoading = (): void => {
    if (playLabel !== null) playLabel.textContent = loading ? 'Loading theme…' : 'Play';
    play.disabled = controller.state !== 'Menu' || sheet.isOpen || loading;
    play.setAttribute('aria-busy', String(loading || controller.state === 'Locking'));
  };
  d.themeLoading?.subscribeLoading((l) => {
    loading = l;
    showLoading();
  });

  const render = (state: AppState, previous: AppState | null): void => {
    document.body.dataset.state = state;
    const showMenu = state === 'Menu' || state === 'Locking';
    if (showMenu && menu.hidden) {
      // Coming back from play is the shortened "welcome back"; the first show is the launch.
      menu.dataset.enter = previous === 'Unlocking' ? 'back' : 'launch';
    }
    menu.hidden = !showMenu;
    const busy = state !== 'Menu';
    play.disabled = busy || sheet.isOpen || loading;
    settingsBtn.disabled = busy;
    badge.disabled = busy;
    quit.disabled = busy;
    play.setAttribute('aria-busy', String(loading || state === 'Locking'));
    if (state === 'Menu' && previous !== null && !sheet.isOpen) play.focus();
  };
  controller.subscribe((state, previous) => {
    render(state, previous);
  });
  sheet.subscribeOpen(() => {
    showLoading();
  });
  render(controller.state, null);
  showLoading();
  play.focus(); // focus starts on Play (§3.3)
}

/** A new photo was saved: one fast halo spin and a small pop (§3.7.2). CSS clears the flag. */
export function showAvatarSaved(): void {
  const wrap = byId('avatar', HTMLImageElement).parentElement;
  if (wrap !== null) wrap.dataset.saved = 'true';
}
