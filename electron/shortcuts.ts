/** The subset of Electron's `Input` the blocklist needs. */
export interface KeyInput {
  type: string;
  key: string;
  code: string;
  control: boolean;
  shift: boolean;
  alt: boolean;
  meta: boolean;
}

/**
 * Chromium-internal shortcuts main cancels while locked (§7.2): reload, zoom, devtools. Normal
 * keys are never blocked. The application menu is already null, so this is defence in depth; the
 * renderer still gets the key as a "synthetic" event, so the baby gets feedback and the Esc-hold
 * gate sees it as other input.
 */
export function isBlockedShortcut(input: KeyInput): boolean {
  if (input.type !== 'keyDown' && input.type !== 'keyUp') return false;
  if (input.code === 'F5' || input.code === 'F12') return true;
  if (!input.control && !input.meta) return false;
  const key = input.key.toLowerCase();
  if (key === 'r') return true; // Ctrl+R, Ctrl+Shift+R
  if (key === 'i' && input.shift) return true; // Ctrl+Shift+I
  return ['+', '=', '-', '_', '0'].includes(key); // zoom in / out / reset
}
