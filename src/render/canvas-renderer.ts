import { CURSOR_SIZE_PX, MAX_DPR, PEEKABOO_PHOTO_RATIO, SCHEME_FADE_MS } from '../core/config';
import { createPose, particleState, pose, rippleProgress, type Pose } from '../game/motion';
import { cursorSquish, type Game } from '../game/game';
import { characterColor, SCHEMES, type SchemeId, type SchemeTokens } from '../game/palette';
import { decorateShape, shapePaths } from '../game/shapes';
import type { SpriteAtlas } from '../themes/sprite-atlas';
import type { BackgroundSource, ThemePack } from '../themes/theme';
import { reportError } from '../core/errors';
import { sparklePath } from '../themes/scene-util';
import { createBackgroundSource } from './background';
import { createDomLayer, SceneCache, type Layer } from './scene-cache';

const FONT = '700 100px Fredoka, ui-rounded, system-ui, sans-serif';
const GLYPH_UNITS = 100; // font size the glyph transform is built around
const GLOW_UNITS = 78; // half-size of a letter's glow image, in glyph units (a letter is ~100 tall)
const GLOW_PX = 128; // the glow image's own size (soft, so low resolution is fine)

export interface RendererOptions {
  canvas: HTMLCanvasElement;
  game: Game;
  theme: ThemePack;
  scheme: SchemeId;
  reducedMotion: () => boolean;
  /** Called when something outside a frame needs one (resize, context restored). */
  requestRedraw: () => void;
  /** The active theme's rasterized sprites (null for Standard). Owned by the registry. */
  atlas?: SpriteAtlas | null;
  /** Thumbnail mode: a fixed size, no ResizeObserver, no listeners; drawn once by the caller. */
  fixed?: { w: number; h: number; dpr: number };
}

/** A sprite as the 2D context draws it. */
type Sprite = CanvasImageSource;

/**
 * Draws the game onto the one full-viewport canvas (§6.7). Order per frame: scene background →
 * static scene layer → ripples → entities → particles → cursor. Reads no layout in the frame:
 * size arrives from a `ResizeObserver` and is applied at the start of the next draw.
 * Nothing here allocates per frame (poses and particle states are reused objects).
 */
export class CanvasRenderer {
  readonly #canvas: HTMLCanvasElement;
  readonly #game: Game;
  #theme: ThemePack;
  readonly #reduced: () => boolean;
  readonly #redraw: () => void;
  readonly #ctx: CanvasRenderingContext2D;
  readonly #scene = new SceneCache(createDomLayer);
  readonly #pose: Pose = createPose();
  readonly #pstate = { x: 0, y: 0, alpha: 1, scale: 1 };
  readonly #abort = new AbortController();
  /** Bitmaps by character index (looked up once per atlas, not per frame), cursor and frame. */
  #sprites: (Sprite | undefined)[] = [];
  #cursorSprite: Sprite | undefined;
  #frameSprite: Sprite | undefined;
  #avatar: ImageBitmap | null = null;
  #fixedDpr: number | null = null;
  #observer: ResizeObserver | null = null;
  #schemeId: SchemeId;
  #tokens: SchemeTokens;
  #background: BackgroundSource;
  #cssW = 0;
  #cssH = 0;
  #dpr = 1;
  #sizeDirty = true;
  #lost = false;
  /** Scheme cross-fade (§6.7): the previous frame, drawn over the new one with falling alpha. */
  #fadeFrom: Layer | null = null;
  #fadeStart = -1;
  /** Soft round glows for Galaxy letters, one per colour, built on first use (see `#glow`). */
  readonly #glows = new Map<string, Layer>();

  constructor(o: RendererOptions) {
    this.#canvas = o.canvas;
    this.#game = o.game;
    this.#theme = o.theme;
    this.#reduced = o.reducedMotion;
    this.#redraw = o.requestRedraw;
    this.#schemeId = o.scheme;
    this.#tokens = SCHEMES[o.scheme];
    this.#background = createBackgroundSource(this.#tokens.scene, this.#reduced);
    const ctx = o.canvas.getContext('2d', { alpha: false, desynchronized: true });
    if (ctx === null) throw new Error('Canvas 2D is not available');
    this.#ctx = ctx;
    this.#setArt(o.atlas ?? null);

    if (o.fixed !== undefined) {
      this.#cssW = o.fixed.w;
      this.#cssH = o.fixed.h;
      this.#fixedDpr = o.fixed.dpr;
      this.#dpr = o.fixed.dpr;
      this.#sizeDirty = true;
      return; // a thumbnail: nothing to observe, nothing to restore
    }

    this.#observer = new ResizeObserver((entries) => {
      const box = entries[0]?.contentRect;
      if (box === undefined || box.width === 0 || box.height === 0) return; // hidden screen
      this.#cssW = Math.max(1, Math.round(box.width));
      this.#cssH = Math.max(1, Math.round(box.height));
      this.#sizeDirty = true;
      this.#redraw(); // the loop draws the new size on its next frame (then may sleep again)
    });
    this.#observer.observe(o.canvas);

    const opts = { signal: this.#abort.signal };
    o.canvas.addEventListener(
      'contextlost',
      (e) => {
        e.preventDefault(); // allows a restore
        this.#lost = true;
      },
      opts,
    );
    o.canvas.addEventListener(
      'contextrestored',
      () => {
        this.#lost = false;
        this.#scene.invalidate(); // offscreen layers and canvas state are rebuilt from scratch
        this.#sizeDirty = true;
        this.#redraw();
      },
      opts,
    );
  }

  /** Reads the canvas size once, outside the frame (when play starts), so frame one is sized. */
  measure(): void {
    if (this.#fixedDpr !== null) return;
    const box = this.#canvas.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) return;
    this.#cssW = Math.max(1, Math.round(box.width));
    this.#cssH = Math.max(1, Math.round(box.height));
    this.#sizeDirty = true;
  }

  get sceneBuilds(): number {
    return this.#scene.builds;
  }

  /** True while a scheme cross-fade is still running; the loop must not sleep until it ends. */
  fading(): boolean {
    return this.#fadeFrom !== null;
  }

  setScheme(id: SchemeId): void {
    if (id === this.#schemeId) return;
    this.#beginFade();
    this.#applyScheme(id);
    this.#redraw();
  }

  /**
   * A theme and/or scheme change in one step (§6.11): one cross-fade, the new sprites installed
   * before the registry closes the old atlas. The caller resets the game when the theme changed.
   */
  setLook(theme: ThemePack, atlas: SpriteAtlas | null, scheme: SchemeId): void {
    this.#beginFade();
    this.#theme = theme;
    this.#setArt(atlas);
    this.#applyScheme(scheme);
    this.#redraw();
  }

  /** The peek-a-boo photo, decoded once when play starts (§3.7.3); null until it is ready. */
  setAvatar(bitmap: ImageBitmap | null): void {
    this.#avatar = bitmap;
  }

  #applyScheme(id: SchemeId): void {
    this.#schemeId = id;
    this.#tokens = SCHEMES[id];
    this.#background = createBackgroundSource(this.#tokens.scene, this.#reduced);
  }

  #setArt(atlas: SpriteAtlas | null): void {
    const theme = this.#theme;
    this.#sprites = theme.characters.map((c) => atlas?.get(c.id));
    this.#cursorSprite = atlas?.get(theme.cursor.id);
    this.#frameSprite = theme.peekabooFrame === null ? undefined : atlas?.get(theme.peekabooFrame);
  }

  /** Keeps the frame on screen now as a bitmap to fade out over the new colours (§3.7.2). */
  #beginFade(): void {
    this.#fadeFrom = null;
    if (this.#reduced() || this.#lost || this.#cssW === 0 || this.#canvas.width === 0) return;
    try {
      const layer = createDomLayer(this.#canvas.width, this.#canvas.height);
      layer.ctx.drawImage(this.#canvas, 0, 0);
      this.#fadeFrom = layer;
      this.#fadeStart = -1;
    } catch (err) {
      reportError(err); // no fade: the scheme still switches
    }
  }

  dispose(): void {
    this.#observer?.disconnect();
    this.#observer = null;
    this.#abort.abort();
  }

  draw(now: number): void {
    if (this.#lost || this.#cssW === 0) return;
    const ctx = this.#ctx;
    if (this.#sizeDirty) this.#applySize();
    const w = this.#cssW;
    const h = this.#cssH;
    const dpr = this.#dpr;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    this.#theme.scene.drawBackground(ctx, now, w, h, this.#background);
    ctx.drawImage(
      this.#scene.get(this.#theme, this.#schemeId, this.#tokens.scene, w, h, dpr),
      0,
      0,
      w,
      h,
    );
    this.#theme.scene.drawAnimated?.(ctx, now, w, h, this.#tokens.scene, this.#reduced());

    this.#drawRipples(ctx, now);
    this.#drawEntities(ctx, now);
    this.#drawParticles(ctx, now);
    this.#drawPeek(ctx, now);
    this.#drawCursor(ctx, now);
    this.#drawFade(ctx, now);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
  }

  #drawFade(ctx: CanvasRenderingContext2D, now: number): void {
    const from = this.#fadeFrom;
    if (from === null) return;
    if (this.#fadeStart < 0) this.#fadeStart = now;
    const k = (now - this.#fadeStart) / SCHEME_FADE_MS;
    const sameSize =
      from.canvas instanceof OffscreenCanvas || from.canvas instanceof HTMLCanvasElement
        ? from.canvas.width === this.#canvas.width && from.canvas.height === this.#canvas.height
        : true;
    if (k >= 1 || !sameSize) {
      this.#fadeFrom = null; // done (or the size changed under it): the new colours are all there is
      return;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1 - k;
    ctx.drawImage(from.canvas, 0, 0);
    ctx.globalAlpha = 1;
  }

  #applySize(): void {
    this.#dpr = this.#fixedDpr ?? Math.min(window.devicePixelRatio || 1, MAX_DPR);
    const bw = Math.round(this.#cssW * this.#dpr);
    const bh = Math.round(this.#cssH * this.#dpr);
    if (this.#canvas.width !== bw) this.#canvas.width = bw;
    if (this.#canvas.height !== bh) this.#canvas.height = bh;
    this.#game.setViewport(this.#cssW, this.#cssH);
    this.#sizeDirty = false;
  }

  /** The wheel effect (§3.5): ripple, warp, swell or gust, by theme. Under reduced motion: a wash. */
  #drawRipples(ctx: CanvasRenderingContext2D, now: number): void {
    const reduced = this.#reduced();
    const w = this.#cssW;
    const h = this.#cssH;
    const wheel = this.#theme.wheel;
    for (const r of this.#game.ripples) {
      if (!r.active) continue;
      const p = rippleProgress(r, now);
      if (p < 0) continue;
      ctx.fillStyle = characterColor(this.#tokens, r.colorIdx);
      ctx.strokeStyle = ctx.fillStyle;
      if (reduced) {
        // No motion: a soft colour wash that fades in and out in place (still visible feedback).
        ctx.globalAlpha = 0.28 * Math.sin(p * Math.PI);
        ctx.fillRect(0, 0, w, h);
        continue;
      }
      if (wheel === 'warp') {
        // Stars stretch outward from the pointer: 24 short streaks.
        const reach = Math.hypot(w, h) * 0.6;
        ctx.globalAlpha = 0.7 * (1 - p);
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.beginPath();
        for (let k = 0; k < 24; k++) {
          const a = (k / 24) * Math.PI * 2;
          const r0 = p * reach * 0.35;
          const r1 = p * reach * (0.55 + (0.45 * ((k * 7) % 5)) / 5);
          ctx.moveTo(r.x + Math.cos(a) * r0, r.y + Math.sin(a) * r0);
          ctx.lineTo(r.x + Math.cos(a) * r1, r.y + Math.sin(a) * r1);
        }
        ctx.stroke();
      } else if (wheel === 'swell') {
        // A wave swells up from the bottom and falls back.
        const lift = Math.sin(p * Math.PI) * h * 0.4;
        ctx.globalAlpha = 0.4 * (1 - p * 0.5);
        ctx.beginPath();
        ctx.moveTo(0, h);
        const step = Math.max(14, w / 70);
        for (let x = 0; x <= w + step; x += step) {
          ctx.lineTo(x, h - lift + Math.sin(x / 90 + p * 9) * 14);
        }
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fill();
      } else if (wheel === 'gust') {
        // Wind streaks sweep across the scene.
        ctx.globalAlpha = 0.6 * Math.sin(p * Math.PI);
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        for (let k = 0; k < 14; k++) {
          const y = (((k * 37) % 100) / 100) * h;
          const x = (p * 1.5 - 0.25 + k * 0.012) * w;
          ctx.moveTo(x, y);
          ctx.quadraticCurveTo(x + w * 0.07, y - 14, x + w * 0.16, y);
        }
        ctx.stroke();
      } else {
        const radius = p * Math.hypot(w, h) * 0.7;
        ctx.globalAlpha = 0.5 * (1 - p);
        ctx.lineWidth = 26 * (1 - p) + 4;
        ctx.beginPath();
        ctx.arc(r.x, r.y, radius, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  #drawEntities(ctx: CanvasRenderingContext2D, now: number): void {
    const reduced = this.#reduced();
    const dpr = this.#dpr;
    const paths = shapePaths();
    const tokens = this.#tokens;
    const po = this.#pose;
    const style = this.#theme.letterStyle;
    ctx.lineJoin = 'round';
    ctx.font = FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const e of this.#game.drawList) {
      pose(e, now, reduced, po);
      if (po.alpha <= 0.001) continue;
      const cos = Math.cos(po.rotation);
      const sin = Math.sin(po.rotation);
      const half = e.size / 2;
      const unit = e.kind === 'glyph' ? e.size / GLYPH_UNITS : half;
      const sx = unit * po.scaleX * dpr;
      const sy = unit * po.scaleY * dpr;
      ctx.setTransform(cos * sx, sin * sx, -sin * sy, cos * sy, po.x * dpr, po.y * dpr);
      ctx.globalAlpha = po.alpha;
      ctx.fillStyle = characterColor(tokens, e.colorIdx);
      ctx.strokeStyle = tokens.outline;
      if (e.kind === 'glyph') {
        this.#drawGlyph(ctx, e.glyph, style, po.alpha);
        continue;
      }
      const sprite = this.#sprites[e.sprite];
      if (sprite !== undefined) {
        ctx.drawImage(sprite, -1, -1, 2, 2); // unit square: the transform scales it to `size`
        continue;
      }
      const def = this.#theme.characters[e.sprite];
      const path = def === undefined ? undefined : paths.get(def.id);
      if (def === undefined || path === undefined) continue;
      ctx.lineWidth = 0.16;
      ctx.stroke(path);
      ctx.fill(path);
      decorateShape(ctx, def.id, path);
    }
    ctx.globalAlpha = 1;
  }

  /** The cached glow image for a colour (a radial gradient to transparent); null if it cannot be made. */
  #glow(color: string): Layer | null {
    let layer = this.#glows.get(color) ?? null;
    if (layer === null) {
      try {
        layer = createDomLayer(GLOW_PX, GLOW_PX);
        const c = GLOW_PX / 2;
        const g = layer.ctx.createRadialGradient(c, c, 0, c, c, c);
        g.addColorStop(0, color);
        g.addColorStop(0.45, color);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        layer.ctx.fillStyle = g;
        layer.ctx.globalAlpha = 0.55;
        layer.ctx.fillRect(0, 0, GLOW_PX, GLOW_PX);
      } catch (err) {
        reportError(err); // letters just have no halo
        return null;
      }
      this.#glows.set(color, layer);
    }
    return layer;
  }

  /** One glyph in the theme's letter style (§3.5), in glyph units (font size 100). */
  #drawGlyph(
    ctx: CanvasRenderingContext2D,
    glyph: string,
    style: ThemePack['letterStyle'],
    alpha: number,
  ): void {
    const t = this.#tokens;
    switch (style) {
      case 'glow': {
        // A coloured halo drawn as ONE cached radial-glow image. The earlier fat `strokeText`
        // (38 units wide, up to 80 letters per frame) cost Galaxy half its frame rate (37 vs 75 rAF
        // callbacks/s in tests/perf/fps.spec.ts): stroking text outlines is slow, a drawImage is not.
        const fill = ctx.fillStyle;
        const halo = typeof fill === 'string' ? this.#glow(fill) : null;
        if (halo !== null) {
          ctx.globalCompositeOperation = 'lighter'; // light adds up: a glow, not a muddy outline
          ctx.globalAlpha = alpha * 0.8;
          ctx.drawImage(halo.canvas, -GLOW_UNITS, -GLOW_UNITS + 6, GLOW_UNITS * 2, GLOW_UNITS * 2);
        }
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = alpha;
        ctx.lineWidth = 12;
        ctx.strokeStyle = t.scene.galaxy.edge;
        ctx.strokeText(glyph, 0, 6);
        ctx.fillText(glyph, 0, 6);
        break;
      }
      case 'bubble': {
        // A see-through bubble letter with a deep outline and a shine.
        ctx.globalAlpha = alpha * 0.55;
        ctx.fillText(glyph, 0, 6);
        ctx.globalAlpha = alpha;
        ctx.lineWidth = 5;
        ctx.strokeStyle = t.scene.ocean.edge;
        ctx.strokeText(glyph, 0, 6);
        ctx.fillStyle = '#ffffff';
        ctx.globalAlpha = alpha * 0.85;
        ctx.beginPath();
        ctx.arc(-24, -30, 6, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'sign': {
        // A wooden sign with the letter painted on it.
        const farm = t.scene.farm;
        const fill = ctx.fillStyle;
        ctx.fillStyle = farm.fence;
        ctx.strokeStyle = farm.edge;
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.roundRect(-46, -54, 92, 108, 14);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.beginPath();
        ctx.roundRect(-39, -47, 78, 94, 9);
        ctx.fill();
        ctx.fillStyle = farm.edge;
        ctx.beginPath();
        ctx.arc(-34, -42, 3.5, 0, Math.PI * 2);
        ctx.arc(34, -42, 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = fill;
        ctx.lineWidth = 10;
        ctx.strokeText(glyph, 0, 6);
        ctx.fillText(glyph, 0, 6);
        break;
      }
      case 'fill':
        ctx.lineWidth = 16;
        ctx.strokeText(glyph, 0, 6);
        ctx.fillText(glyph, 0, 6);
        break;
    }
  }

  #drawParticles(ctx: CanvasRenderingContext2D, now: number): void {
    const dpr = this.#dpr;
    const tokens = this.#tokens;
    const st = this.#pstate;
    const style = this.#theme.particles;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    let lastColor = -1;
    for (const p of this.#game.particles.items) {
      if (!p.active || !particleState(p, now, st)) continue;
      if (p.colorIdx !== lastColor) {
        lastColor = p.colorIdx;
        const c = characterColor(tokens, p.colorIdx);
        ctx.fillStyle = c;
        ctx.strokeStyle = c;
      }
      ctx.globalAlpha = st.alpha;
      const s = p.size * st.scale;
      if (p.kind === 'ring') {
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(st.x, st.y, p.size * st.scale, 0, Math.PI * 2);
        ctx.stroke();
      } else if (style === 'stardust') {
        ctx.beginPath();
        sparklePath(ctx, st.x, st.y, s * 0.85); // a four-point twinkle
        ctx.fill();
      } else if (style === 'bubble') {
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(st.x, st.y, s * 0.6, 0, Math.PI * 2);
        ctx.stroke();
      } else if (style === 'petal') {
        ctx.beginPath();
        ctx.ellipse(
          st.x,
          st.y,
          s * 0.75,
          s * 0.4,
          p.bornAt * 0.01 + (now - p.bornAt) * 0.004,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      } else {
        // Confetti: round dots with a little star now and then.
        const star = (p.bornAt + p.size) % 3 < 1 ? shapePaths().get('star') : undefined;
        if (star !== undefined) {
          ctx.setTransform(s * dpr, 0, 0, s * dpr, st.x * dpr, st.y * dpr);
          ctx.fill(star);
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        } else {
          ctx.beginPath();
          ctx.arc(st.x, st.y, s * 0.55, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  /** Ragnar peeks in (§3.7.3): the photo in the theme's frame, from a screen edge. */
  #drawPeek(ctx: CanvasRenderingContext2D, now: number): void {
    const peek = this.#game.peek;
    const v = peek.visibility(now);
    if (v <= 0 || this.#avatar === null) return;
    const reduced = this.#reduced();
    const w = this.#cssW;
    const h = this.#cssH;
    const size = Math.min(w, h) * 0.36;
    const half = size / 2;
    const dpr = this.#dpr;
    // Centre: from fully outside the edge (v = 0) to half-way in (v = 1).
    const inward = -half * 1.1 + v * half * 1.65;
    let x = peek.along * w;
    let y = peek.along * h;
    switch (peek.edge) {
      case 0:
        x = inward;
        break;
      case 1:
        x = w - inward;
        break;
      case 2:
        y = inward;
        break;
      case 3:
        y = h - inward;
        break;
    }
    if (reduced) {
      // No sliding: it fades in and out in place, half-way in.
      x = peek.edge === 0 ? half * 0.55 : peek.edge === 1 ? w - half * 0.55 : x;
      y = peek.edge === 2 ? half * 0.55 : peek.edge === 3 ? h - half * 0.55 : y;
    }
    const t = peek.elapsed(now);
    const wobble = reduced || v < 1 ? 0 : Math.sin(t / 90) * 0.1;
    const c = Math.cos(wobble);
    const s = Math.sin(wobble);
    ctx.globalAlpha = reduced ? v : 1;
    // The photo, clipped to the frame's hole.
    ctx.setTransform(c * dpr, s * dpr, -s * dpr, c * dpr, x * dpr, y * dpr);
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, half * PEEKABOO_PHOTO_RATIO, 0, Math.PI * 2);
    ctx.clip();
    const r = half * PEEKABOO_PHOTO_RATIO;
    ctx.drawImage(this.#avatar, -r, -r, r * 2, r * 2);
    ctx.restore();
    if (this.#frameSprite !== undefined) {
      ctx.drawImage(this.#frameSprite, -half, -half, size, size);
    } else {
      // Standard: a rainbow ring in the scheme's five colours, outlined in white.
      ctx.lineCap = 'butt';
      for (let i = 0; i < 5; i++) {
        ctx.lineWidth = half * 0.075;
        ctx.strokeStyle = characterColor(this.#tokens, i);
        ctx.beginPath();
        ctx.arc(0, 0, half * (0.64 + i * 0.07), 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  #drawCursor(ctx: CanvasRenderingContext2D, now: number): void {
    const c = this.#game.cursor;
    if (!c.visible) return;
    const dpr = this.#dpr;
    const s = (CURSOR_SIZE_PX / 2) * cursorSquish(c, now, this.#reduced());
    if (this.#cursorSprite !== undefined) {
      ctx.setTransform(s * dpr, 0, 0, s * dpr, c.x * dpr, c.y * dpr);
      ctx.drawImage(this.#cursorSprite, -1, -1, 2, 2);
      return;
    }
    const path = shapePaths().get(this.#theme.cursor.id);
    if (path === undefined) return;
    ctx.setTransform(s * dpr, 0, 0, s * dpr, c.x * dpr, c.y * dpr);
    ctx.lineJoin = 'round';
    ctx.lineWidth = 0.18;
    ctx.fillStyle = this.#tokens.accent;
    ctx.strokeStyle = this.#tokens.outline;
    ctx.stroke(path);
    ctx.fill(path);
    decorateShape(ctx, this.#theme.cursor.id, path);
  }
}
