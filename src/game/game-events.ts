/**
 * What the game tells whoever listens (audio today). The game never imports audio: it calls an
 * optional callback (§6.8, Phase 4). The event object is reused for every call to keep the frame
 * loop allocation-free, so listeners must read it synchronously and not keep it.
 */
export interface GameEvent {
  /** `letter`: a glyph spawned; `shape`: a theme character spawned; `combo`; `wheel`; `peekaboo`. */
  type: 'letter' | 'shape' | 'combo' | 'wheel' | 'peekaboo';
  /** The character for `letter` (upper case), else ''. */
  glyph: string;
  /** Index into the theme's `characters` for `shape`, else -1. */
  sprite: number;
}

export type GameEventListener = (event: Readonly<GameEvent>) => void;
