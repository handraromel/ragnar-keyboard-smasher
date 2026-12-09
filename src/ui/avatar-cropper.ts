import { reportError } from '../core/errors';
import {
  AVATAR_ENCODE_MESSAGE,
  MAX_ZOOM,
  clampCrop,
  initialCrop,
  renderAvatar,
  visibleSide,
  type Crop,
} from '../profile/image-import';
import type { BackStack } from './back-stack';
import { byId } from './dom';

const PREVIEW_PX = 320;

/**
 * The circular crop dialog (§6.12): a native `<dialog>` (focus trap, inert page), a canvas
 * preview under a circular mask, pointer drag (`setPointerCapture`), wheel and pinch zoom, and
 * three range inputs (zoom, left–right, up–down) so it works from the keyboard without any key
 * listener (the router is the only one, §6.5). The crop is always clamped so the circle is fully
 * covered. Listeners live on the dialog's own elements and are removed on close (AbortController).
 */
export class AvatarCropper {
  readonly #dialog = byId('cropper', HTMLDialogElement);
  readonly #canvas = byId('crop-canvas', HTMLCanvasElement);
  readonly #zoom = byId('crop-zoom', HTMLInputElement);
  readonly #sx = byId('crop-x', HTMLInputElement);
  readonly #sy = byId('crop-y', HTMLInputElement);
  readonly #error = byId('crop-error', HTMLElement);
  readonly #save = byId('crop-save', HTMLButtonElement);
  readonly #cancel = byId('crop-cancel', HTMLButtonElement);
  readonly #back: BackStack;
  #bitmap: ImageBitmap | null = null;
  #crop: Crop = { cx: 0, cy: 0, zoom: 1 };
  #busy = false;

  constructor(back: BackStack) {
    this.#back = back;
  }

  get isOpen(): boolean {
    return this.#dialog.open;
  }

  /** Resolves with the encoded 512×512 picture, or null when the parent cancelled. */
  open(bitmap: ImageBitmap): Promise<Blob | null> {
    this.#bitmap = bitmap;
    this.#crop = initialCrop(bitmap.width, bitmap.height);
    this.#busy = false;
    this.#error.hidden = true;
    this.#save.disabled = false;
    this.#syncControls();
    this.#draw();

    return new Promise<Blob | null>((resolve) => {
      const abort = new AbortController();
      const opts = { signal: abort.signal };
      const popBack = this.#back.push(() => {
        finish(null);
      });
      const finish = (result: Blob | null): void => {
        abort.abort();
        popBack();
        if (this.#dialog.open) this.#dialog.close();
        this.#bitmap = null;
        resolve(result);
      };

      this.#cancel.addEventListener(
        'click',
        () => {
          finish(null);
        },
        opts,
      );
      // The native Esc / close request routes to the same path.
      this.#dialog.addEventListener(
        'cancel',
        (e) => {
          e.preventDefault();
          finish(null);
        },
        opts,
      );
      this.#save.addEventListener(
        'click',
        () => {
          if (this.#busy || this.#bitmap === null) return;
          this.#busy = true;
          this.#save.disabled = true;
          this.#save.setAttribute('aria-busy', 'true');
          renderAvatar(this.#bitmap, this.#crop).then(
            (blob) => {
              this.#busy = false;
              this.#save.removeAttribute('aria-busy');
              finish(blob);
            },
            (err: unknown) => {
              this.#busy = false;
              this.#save.disabled = false;
              this.#save.removeAttribute('aria-busy');
              reportError(err);
              this.#error.textContent = AVATAR_ENCODE_MESSAGE;
              this.#error.hidden = false;
            },
          );
        },
        opts,
      );

      const frame = this.#canvas.parentElement;
      if (frame !== null) this.#bindPointer(frame, opts);
      this.#zoom.addEventListener(
        'input',
        () => {
          this.#set({ ...this.#crop, zoom: Number(this.#zoom.value) / 100 });
        },
        opts,
      );
      const onSlide = (): void => {
        const b = this.#bitmap;
        if (b === null) return;
        const half = visibleSide(b.width, b.height, this.#crop.zoom) / 2;
        const at = (v: string, size: number): number =>
          half + (Number(v) / 1000) * Math.max(0, size - 2 * half);
        this.#set({
          ...this.#crop,
          cx: at(this.#sx.value, b.width),
          cy: at(this.#sy.value, b.height),
        });
      };
      this.#sx.addEventListener('input', onSlide, opts);
      this.#sy.addEventListener('input', onSlide, opts);

      this.#dialog.showModal();
    });
  }

  #bindPointer(frame: HTMLElement, opts: { signal: AbortSignal }): void {
    const pointers = new Map<number, { x: number; y: number }>();
    let pinchDist = 0;
    const dist = (): number => {
      const [a, b] = [...pointers.values()];
      return a === undefined || b === undefined ? 0 : Math.hypot(a.x - b.x, a.y - b.y);
    };
    frame.addEventListener(
      'pointerdown',
      (e) => {
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        frame.setPointerCapture(e.pointerId);
        if (pointers.size === 2) pinchDist = dist();
      },
      opts,
    );
    frame.addEventListener(
      'pointermove',
      (e) => {
        const prev = pointers.get(e.pointerId);
        const b = this.#bitmap;
        if (prev === undefined || b === null) return;
        const next = { x: e.clientX, y: e.clientY };
        pointers.set(e.pointerId, next);
        if (pointers.size >= 2) {
          const d = dist();
          if (pinchDist > 0 && d > 0)
            this.#set({ ...this.#crop, zoom: this.#crop.zoom * (d / pinchDist) });
          pinchDist = d;
          return;
        }
        // One finger / the mouse: drag the photo under the circle.
        const rect = frame.getBoundingClientRect();
        const perPx = visibleSide(b.width, b.height, this.#crop.zoom) / Math.max(1, rect.width);
        this.#set({
          ...this.#crop,
          cx: this.#crop.cx - (next.x - prev.x) * perPx,
          cy: this.#crop.cy - (next.y - prev.y) * perPx,
        });
      },
      opts,
    );
    const end = (e: PointerEvent): void => {
      pointers.delete(e.pointerId);
      pinchDist = 0;
    };
    frame.addEventListener('pointerup', end, opts);
    frame.addEventListener('pointercancel', end, opts);
    frame.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.#set({ ...this.#crop, zoom: this.#crop.zoom * Math.exp(-e.deltaY * 0.0015) });
      },
      { signal: opts.signal, passive: false },
    );
  }

  #set(next: Crop): void {
    const b = this.#bitmap;
    if (b === null) return;
    this.#crop = clampCrop(b.width, b.height, next);
    this.#syncControls();
    this.#draw();
  }

  #syncControls(): void {
    const b = this.#bitmap;
    if (b === null) return;
    const { cx, cy, zoom } = this.#crop;
    this.#zoom.value = String(Math.round(zoom * 100));
    this.#zoom.max = String(MAX_ZOOM * 100);
    const half = visibleSide(b.width, b.height, zoom) / 2;
    const pos = (v: number, size: number): string => {
      const range = size - 2 * half;
      return String(range > 0.5 ? Math.round(((v - half) / range) * 1000) : 500);
    };
    this.#sx.value = pos(cx, b.width);
    this.#sy.value = pos(cy, b.height);
  }

  #draw(): void {
    const b = this.#bitmap;
    const ctx = this.#canvas.getContext('2d');
    if (b === null || ctx === null) return;
    const side = visibleSide(b.width, b.height, this.#crop.zoom);
    ctx.clearRect(0, 0, PREVIEW_PX, PREVIEW_PX);
    ctx.drawImage(
      b,
      this.#crop.cx - side / 2,
      this.#crop.cy - side / 2,
      side,
      side,
      0,
      0,
      PREVIEW_PX,
      PREVIEW_PX,
    );
  }
}
