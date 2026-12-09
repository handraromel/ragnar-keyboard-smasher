/**
 * What Esc does in the Menu (§6.5): closes the topmost open layer (cropper, then Settings sheet).
 * Views push a handler while open and remove it on close. The input router is the only key
 * listener and calls `handle()`.
 */
export class BackStack {
  readonly #stack: (() => void)[] = [];

  /** Returns the function that removes this handler again. */
  push(handler: () => void): () => void {
    this.#stack.push(handler);
    return () => {
      const i = this.#stack.lastIndexOf(handler);
      if (i >= 0) this.#stack.splice(i, 1);
    };
  }

  get depth(): number {
    return this.#stack.length;
  }

  /** Runs the topmost handler. True when there was one. */
  handle = (): boolean => {
    const top = this.#stack[this.#stack.length - 1];
    if (top === undefined) return false;
    top();
    return true;
  };
}
