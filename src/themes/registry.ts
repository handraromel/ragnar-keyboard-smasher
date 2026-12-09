import { ATLAS_BASE_PX, MAX_DPR, THUMBNAIL_ATLAS_PX } from '../core/config';
import { once } from '../core/once';
import { reportError } from '../core/errors';
import { SCHEMES, type SchemeId } from '../game/palette';
import { atlasPx, browserRasterizer, SpriteAtlas, type Rasterizer } from './sprite-atlas';
import type { ThemeId, ThemePack } from './theme';

export const THEME_LOAD_FAILED_MESSAGE = "That theme couldn't be loaded. Using Standard.";

export type ThemeLoaders = Readonly<Record<ThemeId, () => Promise<ThemePack>>>;

/** What consumers receive when a theme becomes the active one. */
export interface ActiveTheme {
  readonly pack: ThemePack;
  /** Null for Standard. Owned by the registry: it is closed right after `onChange` returns. */
  readonly atlas: SpriteAtlas | null;
  readonly scheme: SchemeId;
}

export type ActivateResult =
  | { readonly status: 'ready'; readonly active: ActiveTheme; readonly fellBack: boolean }
  | { readonly status: 'superseded' };

export interface ThemeRegistryOptions {
  loaders: ThemeLoaders;
  /** Standard is always bundled: the fallback needs no import and cannot fail to load. */
  standard: ThemePack;
  rasterize?: Rasterizer;
  getDpr?: () => number;
  report?: typeof reportError;
}

type Listener = (active: ActiveTheme) => void;

/**
 * The one theme source (§6.11). `load(id)` imports a theme's chunk once (memoized with `once()`:
 * concurrent callers share one promise, a failure is not cached so a retry works). `activate()`
 * is last-request-wins: tapping Galaxy → Ocean → Farm can only end on Farm, and a slow Galaxy load
 * can never overwrite it. Each activation rasterizes the sprite atlas for the scheme, hands the
 * new `ActiveTheme` to the listeners synchronously, and only then closes the previous atlas, so
 * nothing ever draws a closed bitmap and only one theme's art is in memory.
 * A theme that fails to load (chunk or sprites) falls back to Standard with one toast.
 */
export class ThemeRegistry {
  readonly #o: Required<Omit<ThemeRegistryOptions, 'loaders' | 'standard'>>;
  readonly #standard: ThemePack;
  readonly #loads = new Map<ThemeId, () => Promise<ThemePack>>();
  readonly #loaded = new Map<ThemeId, ThemePack>();
  readonly #listeners = new Set<Listener>();
  #token = 0;
  #active: ActiveTheme;
  #loading = 0;
  readonly #busy = new Set<(loading: boolean) => void>();

  constructor(options: ThemeRegistryOptions) {
    this.#o = {
      rasterize: options.rasterize ?? browserRasterizer,
      getDpr: options.getDpr ?? (() => window.devicePixelRatio || 1),
      report: options.report ?? reportError,
    };
    this.#standard = options.standard;
    this.#loaded.set('standard', options.standard);
    for (const id of Object.keys(options.loaders) as ThemeId[]) {
      const loader = options.loaders[id];
      this.#loads.set(id, once(loader));
    }
    this.#active = { pack: options.standard, atlas: null, scheme: 'bright' };
  }

  get active(): ActiveTheme {
    return this.#active;
  }

  /** The chunk of `id` if it has been imported already. */
  loaded(id: ThemeId): ThemePack | null {
    return this.#loaded.get(id) ?? null;
  }

  /** True while an activation is in flight (Play shows "Loading theme…"). */
  get loading(): boolean {
    return this.#loading > 0;
  }

  subscribeLoading(fn: (loading: boolean) => void): () => void {
    this.#busy.add(fn);
    return () => this.#busy.delete(fn);
  }

  /** Called with every committed activation, before the previous atlas is closed. */
  onChange(fn: Listener): () => void {
    this.#listeners.add(fn);
    return () => this.#listeners.delete(fn);
  }

  /** Imports a theme chunk once. Concurrent callers share the promise. */
  load(id: ThemeId): Promise<ThemePack> {
    const cached = this.#loaded.get(id);
    if (cached !== undefined) return Promise.resolve(cached);
    const load = this.#loads.get(id);
    if (load === undefined) return Promise.reject(new Error(`Unknown theme "${id}"`));
    return load().then((pack) => {
      this.#loaded.set(id, pack);
      return pack;
    });
  }

  /** A separate small atlas for a Settings thumbnail; the caller closes it (§6.11). */
  async buildThumbnailAtlas(pack: ThemePack, scheme: SchemeId): Promise<SpriteAtlas | null> {
    if (pack.art === null) return null;
    return SpriteAtlas.build(pack.art, SCHEMES[scheme], THUMBNAIL_ATLAS_PX, this.#o.rasterize);
  }

  /**
   * Makes `id` the active theme under `scheme` (last request wins). On failure Standard becomes
   * active instead and the parent is told once; the saved setting is left alone so the next
   * launch retries.
   */
  async activate(id: ThemeId, scheme: SchemeId): Promise<ActivateResult> {
    const token = ++this.#token;
    this.#setLoading(+1);
    try {
      let fellBack = false;
      let pack: ThemePack;
      let atlas: SpriteAtlas | null = null;
      try {
        pack = await this.load(id);
        atlas = await this.#buildAtlas(pack, scheme);
      } catch (err) {
        this.#o.report(err, { userMessage: THEME_LOAD_FAILED_MESSAGE });
        fellBack = true;
        pack = this.#standard;
        atlas = null;
      }
      if (token !== this.#token) {
        atlas?.close(); // a newer request won while this one was loading
        return { status: 'superseded' };
      }
      this.#commit({ pack, atlas, scheme });
      return { status: 'ready', active: this.#active, fellBack };
    } finally {
      this.#setLoading(-1);
    }
  }

  #buildAtlas(pack: ThemePack, scheme: SchemeId): Promise<SpriteAtlas | null> {
    if (pack.art === null) return Promise.resolve(null);
    const px = atlasPx(ATLAS_BASE_PX, this.#o.getDpr(), MAX_DPR);
    return SpriteAtlas.build(pack.art, SCHEMES[scheme], px, this.#o.rasterize);
  }

  #commit(next: ActiveTheme): void {
    const previous = this.#active;
    this.#active = next;
    try {
      for (const fn of [...this.#listeners]) fn(next);
    } catch (err) {
      this.#o.report(err);
    } finally {
      if (previous.atlas !== next.atlas) previous.atlas?.close(); // after consumers swapped
    }
  }

  #setLoading(delta: number): void {
    const before = this.#loading > 0;
    this.#loading += delta;
    const after = this.#loading > 0;
    if (before !== after) for (const fn of [...this.#busy]) fn(after);
  }
}
