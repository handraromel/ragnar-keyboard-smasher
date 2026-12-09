import type { AppController } from '../app/app-controller';
import { byId } from './dom';

/**
 * The fatal error panel (§6.10): full screen, plain language, a Reload button. Errors never
 * unlock the app: while the app is not in Menu (Locked, or locking/unlocking) the Reload button
 * is disabled and the panel tells the parent to hold Esc first, so a baby cannot reload by
 * pressing buttons. The Esc hold keeps working underneath (the router and guard are unaffected).
 */
export function mountErrorPanel(
  controller: Pick<AppController, 'state' | 'subscribe'>,
  reload: () => void = () => {
    location.reload();
  },
): (message: string) => void {
  const panel = byId('error-panel', HTMLElement);
  const message = byId('error-message', HTMLElement);
  const hint = byId('error-locked-hint', HTMLElement);
  const button = byId('error-reload', HTMLButtonElement);

  const sync = (): void => {
    const inMenu = controller.state === 'Menu';
    button.disabled = !inMenu;
    hint.hidden = inMenu;
  };
  controller.subscribe(sync);
  button.addEventListener('click', () => {
    if (controller.state === 'Menu') reload();
  });

  return (text) => {
    message.textContent = text;
    sync();
    panel.hidden = false;
    if (controller.state === 'Menu') button.focus();
  };
}

/** Used when boot itself failed, before any controller exists: always offers Reload. */
export function showBootFailure(text: string): void {
  const panel = document.getElementById('error-panel');
  const message = document.getElementById('error-message');
  const button = document.getElementById('error-reload');
  if (panel === null || message === null) return;
  message.textContent = text;
  panel.hidden = false;
  if (button instanceof HTMLButtonElement) {
    button.disabled = false;
    button.addEventListener('click', () => {
      location.reload();
    });
    button.focus();
  }
}
