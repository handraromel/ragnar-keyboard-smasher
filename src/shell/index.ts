import { DesktopShell } from './desktop-shell';
import type { Shell } from './shell';
import { WebShell } from './web-shell';

/** Picks the implementation once at startup. */
export function createShell(): Shell {
  const bridge = window.ragnarShell;
  return bridge === undefined ? new WebShell() : new DesktopShell(bridge);
}
