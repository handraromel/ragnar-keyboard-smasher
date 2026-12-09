import type { AppController } from '../app/app-controller';
import type { ExitGuard } from '../app/exit-guard';
import type { ReducedMotion } from '../core/reduced-motion';
import type { IntentQueue } from '../input/intent-queue';
import { CanvasRenderer } from '../render/canvas-renderer';
import type { ThemePack } from '../themes/theme';
import { Game } from './game';
import type { GameEventListener } from './game-events';
import { GameLoop } from './loop';
import type { SchemeId } from './palette';
import type { ActiveTheme } from '../themes/registry';

export interface PlaySessionOptions {
  canvas: HTMLCanvasElement;
  controller: Pick<AppController, 'state' | 'subscribe'>;
  guard: Pick<ExitGuard, 'tick' | 'holding'>;
  intents: IntentQueue;
  theme: ThemePack;
  scheme: SchemeId;
  /** Starts in `ambient` (the menu scene) unless the app is already Locked. */
  reducedMotion: ReducedMotion;
  requestFrame?: (cb: () => void) => number;
  cancelFrame?: (id: number) => void;
  now?: () => number;
  onEvent?: GameEventListener;
}

/**
 * Wires the one engine: Game + CanvasRenderer + the one GameLoop, in two modes on one canvas
 * (§4). While the app is Locked the game runs in `play` mode: each frame it polls the Esc hold
 * (`guard.tick`), runs the game, draws, and sleeps when everything is idle (§3.7.4); input wakes
 * it through `wake()`. In the Menu (and while Locking) it runs `ambient` at 30 fps as the menu's
 * background scene. It stops while Unlocking (the frozen frame is hidden by the menu) and while
 * the Settings sheet fully covers the menu (`setPaused`).
 */
export class PlaySession {
  readonly game: Game;
  readonly renderer: CanvasRenderer;
  readonly loop: GameLoop;
  readonly #guard: Pick<ExitGuard, 'tick' | 'holding'>;
  readonly #now: () => number;
  readonly #off: (() => void)[] = [];
  readonly #sync: () => void;
  #paused = false;

  constructor(o: PlaySessionOptions) {
    this.#now = o.now ?? (() => performance.now());
    this.#guard = o.guard;
    this.game = new Game({
      theme: o.theme,
      intents: o.intents,
      reducedMotion: () => o.reducedMotion.value,
      ...(o.onEvent !== undefined ? { onEvent: o.onEvent } : {}),
    });
    this.loop = new GameLoop({
      frame: (now, dt) => this.#frame(now, dt),
      throttled: () => this.game.mode === 'ambient',
      requestFrame: o.requestFrame ?? ((cb) => requestAnimationFrame(cb)),
      cancelFrame:
        o.cancelFrame ??
        ((id) => {
          cancelAnimationFrame(id);
        }),
      now: this.#now,
    });
    this.renderer = new CanvasRenderer({
      canvas: o.canvas,
      game: this.game,
      theme: o.theme,
      scheme: o.scheme,
      reducedMotion: () => o.reducedMotion.value,
      requestRedraw: () => {
        this.loop.wake();
      },
    });

    this.#sync = (): void => {
      const state = o.controller.state;
      if (state === 'Unlocking' || this.#paused) {
        this.loop.stop();
        return;
      }
      const mode = state === 'Locked' ? 'play' : 'ambient';
      if (this.game.mode !== mode || this.loop.state === 'stopped') {
        this.game.mode = mode;
        this.renderer.measure();
        this.game.reset(this.#now());
      }
      this.loop.start();
    };
    const sync = this.#sync;
    this.#off.push(o.controller.subscribe(sync));
    this.#off.push(
      o.reducedMotion.subscribe(() => {
        this.loop.wake();
      }),
    );
    sync();
  }

  wake(): void {
    this.loop.wake();
  }

  /** Switches the colour scheme with a 300 ms cross-fade (instant under reduced motion). */
  setScheme(id: SchemeId): void {
    this.renderer.setScheme(id);
    this.loop.wake();
  }

  /**
   * A theme and/or scheme became active (the registry committed it): one cross-fade, the new
   * sprites installed now (the registry closes the old atlas as soon as this returns). A new
   * theme means new characters, so the game starts fresh.
   */
  setActive(active: ActiveTheme): void {
    const themeChanged = active.pack !== this.game.theme;
    this.renderer.setLook(active.pack, active.atlas, active.scheme);
    if (themeChanged) {
      this.game.setTheme(active.pack);
      this.game.reset(this.#now());
    }
    this.loop.wake();
  }

  /** The peek-a-boo photo, decoded when play starts. */
  setAvatar(bitmap: ImageBitmap | null): void {
    this.renderer.setAvatar(bitmap);
  }

  /** Menu only: stop drawing while the Settings sheet covers the scene. */
  setPaused(paused: boolean): void {
    this.#paused = paused;
    this.#sync();
  }

  dispose(): void {
    this.loop.stop();
    this.renderer.dispose();
    for (const off of this.#off) off();
    this.#off.length = 0;
  }

  #frame(now: number, dt: number): boolean {
    this.#guard.tick(); // the 10 s Esc deadline is checked here, on the one rAF
    if (this.loop.state !== 'running') return false; // the tick ended play (left Locked)
    this.game.update(now, dt);
    this.renderer.draw(now);
    return this.#guard.holding || this.renderer.fading() || !this.game.isIdle(now);
  }
}
