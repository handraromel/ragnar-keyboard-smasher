import { TOAST_VISIBLE_MS } from '../core/config';

export interface ToastHost {
  /** Shows one message; replaces the one on screen. */
  show(message: string): void;
}

/**
 * Toast host (§3.7.2, §6.10): slides in from the top with a small bounce and fades out after
 * TOAST_VISIBLE_MS (CSS, `data-show`; transform/opacity only). Text is set with `textContent`.
 * Dedupe and rate limiting live in `reportError`; this shows one message at a time.
 */
export function createToastHost(host: HTMLElement): ToastHost {
  let hideTimer: ReturnType<typeof setTimeout> | null = null;
  return {
    show(message) {
      host.textContent = message;
      host.dataset.show = 'true';
      if (hideTimer !== null) clearTimeout(hideTimer);
      hideTimer = setTimeout(() => {
        host.dataset.show = 'false';
        hideTimer = null;
      }, TOAST_VISIBLE_MS);
    },
  };
}
