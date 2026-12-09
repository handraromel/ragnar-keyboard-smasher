// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppController } from '../../src/app/app-controller';
import type { AppState } from '../../src/app/states';
import { TOAST_VISIBLE_MS } from '../../src/core/config';
import { SettingsStore } from '../../src/core/settings';
import type { ProfileStore } from '../../src/profile/profile-store';
import type { Shell } from '../../src/shell/shell';
import { BackStack } from '../../src/ui/back-stack';
import { mountErrorPanel, showBootFailure } from '../../src/ui/error-panel';
import { mountEscIndicator } from '../../src/ui/esc-indicator';
import type { ProfileEditor } from '../../src/ui/profile-editor';
import { SettingsSheet } from '../../src/ui/settings-sheet';
import {
  mountStartMenu,
  WEB_DESKTOP_CHIP,
  WEB_NO_KEYBOARD_LOCK_NOTE,
} from '../../src/ui/start-menu';
import { createToastHost } from '../../src/ui/toast';
import html from '../../index.html?raw';

function loadMarkup(): void {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  document.body.replaceChildren(
    ...[...doc.body.children]
      .filter((el) => el.tagName !== 'SCRIPT')
      .map((el) => document.importNode(el, true)),
  );
}
const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

class FakeController {
  state: AppState = 'Menu';
  play = vi.fn(() => Promise.resolve(true));
  quit = vi.fn(() => Promise.resolve());
  #l = new Set<(s: AppState, p: AppState) => void>();
  #r = new Set<(p: boolean) => void>();
  subscribe(fn: (s: AppState, p: AppState) => void): () => void {
    this.#l.add(fn);
    return () => this.#l.delete(fn);
  }
  subscribeRelockPending(fn: (p: boolean) => void): () => void {
    this.#r.add(fn);
    return () => this.#r.delete(fn);
  }
  set(next: AppState): void {
    const prev = this.state;
    this.state = next;
    this.#l.forEach((fn) => {
      fn(next, prev);
    });
  }
  relock(p: boolean): void {
    this.#r.forEach((fn) => {
      fn(p);
    });
  }
}

beforeEach(loadMarkup);
afterEach(() => {
  vi.useRealTimers();
});

describe('toast (§3.7.2)', () => {
  it('shows with textContent, replaces the previous one, and hides itself', () => {
    vi.useFakeTimers();
    const host = createToastHost($('toast'));
    host.show('<b>hi</b>');
    expect($('toast').textContent).toBe('<b>hi</b>'); // text, never markup
    expect($('toast').dataset.show).toBe('true');
    vi.advanceTimersByTime(TOAST_VISIBLE_MS - 1);
    host.show('second'); // restarts the timer
    vi.advanceTimersByTime(TOAST_VISIBLE_MS - 1);
    expect($('toast').dataset.show).toBe('true');
    vi.advanceTimersByTime(2);
    expect($('toast').dataset.show).toBe('false');
    expect($('toast').getAttribute('role')).toBe('status');
  });
});

describe('fatal error panel (§6.10)', () => {
  it('Menu: shows the message and a working Reload', () => {
    const c = new FakeController();
    const reload = vi.fn();
    const show = mountErrorPanel(c, reload);
    show('Something broke');
    expect($('error-panel').hidden).toBe(false);
    expect($('error-message').textContent).toBe('Something broke');
    expect($<HTMLButtonElement>('error-reload').disabled).toBe(false);
    expect($('error-locked-hint').hidden).toBe(true);
    $('error-reload').click();
    expect(reload).toHaveBeenCalledOnce();
  });

  it('Locked: Reload is disabled and the panel says to hold Esc first (errors never unlock)', () => {
    const c = new FakeController();
    c.state = 'Locked';
    const reload = vi.fn();
    const show = mountErrorPanel(c, reload);
    show('Something broke');
    expect($<HTMLButtonElement>('error-reload').disabled).toBe(true);
    expect($('error-locked-hint').hidden).toBe(false);
    $('error-reload').click();
    expect(reload).not.toHaveBeenCalled();
    c.set('Unlocking');
    c.set('Menu'); // the parent held Esc
    expect($<HTMLButtonElement>('error-reload').disabled).toBe(false);
  });

  it('boot failure panel works without a controller', () => {
    showBootFailure('Please reload.');
    expect($('error-panel').hidden).toBe(false);
    expect($<HTMLButtonElement>('error-reload').disabled).toBe(false);
  });
});

describe('Esc-hold ring (§3.2)', () => {
  it('appears only after 2 s of the 10 s hold, fills, and hides on release', () => {
    const progress = mountEscIndicator();
    const ring = $('esc-ring');
    const fill = document.getElementById('esc-ring-fill')!;
    progress(0.05);
    progress(0.19);
    expect(ring.dataset.show).toBeUndefined();
    progress(0.2);
    expect(ring.dataset.show).toBe('true');
    const at20 = Number(fill.style.getPropertyValue('stroke-dashoffset'));
    progress(0.8);
    expect(Number(fill.style.getPropertyValue('stroke-dashoffset'))).toBeLessThan(at20);
    progress(null);
    expect(ring.dataset.show).toBe('false');
    expect(ring.dataset.draining).toBe('true');
  });

  it('a hold cancelled before the ring showed does nothing', () => {
    const progress = mountEscIndicator();
    progress(0.1);
    progress(null);
    expect($('esc-ring').dataset.show).toBeUndefined();
  });

  it('is hidden from assistive tech (information for the parent, not a control)', () => {
    expect($('esc-ring').getAttribute('aria-hidden')).toBe('true');
  });
});

describe('start menu', () => {
  function mount(
    opts: {
      kind?: 'web' | 'desktop';
      keyboardLock?: boolean;
      themeLoading?: Parameters<typeof mountStartMenu>[0]['themeLoading'];
    } = {},
  ) {
    const c = new FakeController();
    const shell: Shell = {
      kind: opts.kind ?? 'web',
      guarantees: { blocksClose: opts.kind === 'desktop', blocksEscExit: opts.kind === 'desktop' },
    } as Shell;
    const store = {
      url: 'default.svg',
      subscribe: () => () => undefined,
    } as unknown as ProfileStore;
    const settings = new SettingsStore({ storage: null, report: vi.fn() });
    const editor = {
      choose: vi.fn(),
      useDefault: vi.fn(() => Promise.resolve()),
    } as unknown as ProfileEditor;
    const sheet = new SettingsSheet({
      settings,
      speech: { status: { state: 'unknown' }, subscribe: () => () => undefined },
      store,
      editor,
      back: new BackStack(),
      onVolumeCommit: vi.fn(),
    });
    const onPlayGesture = vi.fn();
    const onQuit = vi.fn();
    mountStartMenu({
      controller: c as unknown as AppController,
      shell,
      store,
      sheet,
      editor,
      onPlayGesture,
      onQuit,
      keyboardLockAvailable: opts.keyboardLock ?? true,
      ...(opts.themeLoading !== undefined ? { themeLoading: opts.themeLoading } : {}),
    });
    return { c, sheet, editor, onPlayGesture, onQuit };
  }

  it('Play reads "Loading theme…" and stays disabled while a theme loads, then comes back', () => {
    let loading = true;
    const subs = new Set<(l: boolean) => void>();
    mount({
      themeLoading: {
        get loading() {
          return loading;
        },
        subscribeLoading: (fn) => {
          subs.add(fn);
          return () => subs.delete(fn);
        },
      },
    });
    expect($<HTMLButtonElement>('play').disabled).toBe(true);
    expect($('play').textContent).toContain('Loading theme…');
    expect($('play').getAttribute('aria-busy')).toBe('true');
    loading = false;
    subs.forEach((fn) => {
      fn(false);
    });
    expect($<HTMLButtonElement>('play').disabled).toBe(false);
    expect($('play').textContent).toContain('Play');
    expect($('play').getAttribute('aria-busy')).toBe('false');
  });

  it('builds the title letters with index and colour variables, and starts focus on Play', () => {
    mount();
    const letters = [...document.querySelectorAll<HTMLElement>('#title-letters span')];
    expect(letters.map((l) => l.textContent).join('')).toBe('Ragnar');
    expect(letters[2]?.style.getPropertyValue('--i')).toBe('2');
    expect(letters[2]?.style.getPropertyValue('--c')).toBe('var(--c3)');
    expect(document.activeElement).toBe($('play'));
  });

  it('Play runs the gesture hook then starts the lock; Settings opens the sheet', () => {
    const { c, sheet, onPlayGesture } = mount();
    $('play').click();
    expect(onPlayGesture).toHaveBeenCalledOnce();
    expect(c.play).toHaveBeenCalledOnce();
    $('settings').click();
    expect(sheet.isOpen).toBe(true);
    expect($<HTMLButtonElement>('play').disabled).toBe(true); // no lock request from behind the sheet
    $('play').click();
    expect(c.play).toHaveBeenCalledOnce();
    sheet.close();
    expect($<HTMLButtonElement>('play').disabled).toBe(false);
  });

  it('the camera badge opens the picker directly', () => {
    const { editor } = mount();
    $('change-photo').click();
    expect(editor.choose).toHaveBeenCalledOnce();
  });

  it('web: no Quit; the chip tells the parent to use the desktop app (§9 note without Keyboard Lock)', () => {
    mount({ kind: 'web', keyboardLock: true });
    expect($('quit').hidden).toBe(true);
    expect($('web-chip').hidden).toBe(false);
    expect($('web-chip').textContent).toBe(WEB_DESKTOP_CHIP);
    loadMarkup();
    mount({ kind: 'web', keyboardLock: false });
    expect($('web-chip').textContent).toBe(WEB_NO_KEYBOARD_LOCK_NOTE);
    expect(WEB_NO_KEYBOARD_LOCK_NOTE).toBe(
      "Some browser shortcuts can't be blocked here — use the desktop app.",
    );
  });

  it('desktop: Quit shows (and flushes settings first); no web chip', () => {
    const { c, onQuit } = mount({ kind: 'desktop' });
    expect($('quit').hidden).toBe(false);
    expect($('web-chip').hidden).toBe(true);
    $('quit').click();
    expect(onQuit).toHaveBeenCalledOnce();
    expect(c.quit).toHaveBeenCalledOnce();
  });

  it('mirrors the state: menu visible while Menu/Locking, hidden while Locked; buttons disabled while busy', () => {
    const { c } = mount();
    expect($('menu').hidden).toBe(false);
    c.set('Locking');
    expect(document.body.dataset.state).toBe('Locking');
    expect($('menu').hidden).toBe(false);
    expect($<HTMLButtonElement>('play').disabled).toBe(true);
    expect($('play').getAttribute('aria-busy')).toBe('true');
    c.set('Locked');
    expect($('menu').hidden).toBe(true);
  });

  it('the first show is the launch animation; the return from play is the shortened welcome back', () => {
    const { c } = mount();
    c.set('Locking');
    c.set('Locked');
    c.set('Unlocking');
    c.set('Menu');
    expect($('menu').dataset.enter).toBe('back');
    expect($('menu').hidden).toBe(false);
  });

  it('web: a forced fullscreen exit shows the soft "tap anywhere" glow (§9) until re-locked', () => {
    const { c } = mount();
    expect($('relock-glow').hidden).toBe(true);
    c.relock(true);
    expect($('relock-glow').hidden).toBe(false);
    c.relock(false);
    expect($('relock-glow').hidden).toBe(true);
  });
});
