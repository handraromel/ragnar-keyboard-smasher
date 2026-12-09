import type { Behavior } from '../game/entity';
import type { AmbientRecipe, SoundProfile, ThemeSounds } from '../audio/sound-profile';
import type { SceneTokens } from '../game/palette';

export type ThemeId = 'standard' | 'galaxy' | 'ocean' | 'farm';

export interface CharacterDef {
  /** Key into the art (Standard: a `Path2D` in `game/shapes.ts`; other themes: a sprite id). */
  readonly id: string;
  readonly behavior: Behavior;
}

/** How a letter is drawn (§3.5): the only place a theme changes the glyph pass. */
export type LetterStyle = 'fill' | 'glow' | 'bubble' | 'sign';
/** Trail / burst / shower particle look (§3.5). */
export type ParticleStyle = 'confetti' | 'stardust' | 'bubble' | 'petal';
/** What the mouse wheel does to the scene (§3.5). */
export type WheelEffect = 'ripple' | 'warp' | 'swell' | 'gust';

/**
 * SVG sources for a theme's sprites (§3.5, §6.11). Plain strings in the theme chunk, rasterized
 * through `<img>` (scripts never run there, §8). Two tint placeholders are replaced per scheme:
 * `{{b}}` (body) and `{{a}}` (accent); everything else is fixed art.
 */
export interface ThemeArt {
  readonly sprites: Readonly<Record<string, string>>;
}

/**
 * A theme is a data pack (§6.11); the engine never branches on a theme id. Standard lives in the
 * main bundle and draws `Path2D` shapes; the others are lazy chunks with a sprite atlas.
 */
export interface ThemePack {
  readonly id: ThemeId;
  readonly label: string;
  readonly characters: readonly CharacterDef[];
  /** The pointer cursor: a character id from the same art. */
  readonly cursor: CharacterDef;
  /** Null for Standard (shapes are paths). */
  readonly art: ThemeArt | null;
  readonly letterStyle: LetterStyle;
  readonly particles: ParticleStyle;
  readonly wheel: WheelEffect;
  /** Sprite id of the peek-a-boo frame, or null for the procedural rainbow ring (Standard). */
  readonly peekabooFrame: string | null;
  /** Sound files / ambient recipe (may be empty) and the synthesized profile that backs the rest. */
  readonly sounds: ThemeSounds;
  /** Ambient bed for the Night scheme, where the theme has one (Farm: crickets). */
  readonly nightAmbient?: AmbientRecipe | null;
  readonly sound: SoundProfile;
  readonly scene: {
    /** Once per resize / scheme change, into an offscreen canvas that is then blitted per frame. */
    buildStatic(ctx: Ctx2D, w: number, h: number, tokens: SceneTokens): void;
    /** Per frame, cheap: fills the moving background (Standard) or nothing (opaque static layer). */
    drawBackground(ctx: Ctx2D, t: number, w: number, h: number, bg: BackgroundSource): void;
    /** Per frame, cheap: the moving parts drawn over the static layer (twinkles, waves, grass). */
    drawAnimated?(
      ctx: Ctx2D,
      t: number,
      w: number,
      h: number,
      tokens: SceneTokens,
      reduced: boolean,
    ): void;
  };
}

export type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** What the scene needs from the scheme and motion preference to paint one frame. */
export interface BackgroundSource {
  readonly tokens: SceneTokens;
  readonly reducedMotion: boolean;
  /** Lookup of the cycling background colour at frame time `t`, from a precomputed table. */
  colorAt(t: number): string;
}

/** The sounds to load for a theme under a scheme (Night may swap the ambient bed). */
export function soundsFor(pack: ThemePack, night: boolean): ThemeSounds {
  if (night && pack.nightAmbient !== undefined)
    return { ...pack.sounds, ambient: pack.nightAmbient };
  return pack.sounds;
}
