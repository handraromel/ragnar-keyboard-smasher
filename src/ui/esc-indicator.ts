import { ESC_INDICATOR_AFTER_MS, ESC_HOLD_MS } from '../core/config';
import { byId } from './dom';

const CIRCUMFERENCE = 163.36; // 2π × 26, matches the CSS dasharray

/**
 * The Esc-hold ring (§3.2, §6.12). It appears after ESC_INDICATOR_AFTER_MS of holding and fills
 * toward ESC_HOLD_MS; releasing early drains it and fades it out. Purely a view: the exit is
 * decided by the gate's time check, never by anything here. Feed it `ExitGuard`'s `onProgress`.
 */
export function mountEscIndicator(): (progress: number | null) => void {
  const root = byId('esc-ring', HTMLElement);
  const fill = root.querySelector('#esc-ring-fill');
  if (!(fill instanceof SVGElement)) throw new Error('Missing #esc-ring-fill in index.html');
  const showFrom = ESC_INDICATOR_AFTER_MS / ESC_HOLD_MS;
  let visible = false;

  const setOffset = (fraction: number): void => {
    fill.style.setProperty('stroke-dashoffset', String(CIRCUMFERENCE * (1 - fraction)));
  };

  return (progress) => {
    if (progress === null) {
      if (!visible) return;
      visible = false;
      root.dataset.draining = 'true'; // CSS eases the ring back to empty while it fades
      root.dataset.show = 'false';
      setOffset(0);
      return;
    }
    if (progress < showFrom) return;
    if (!visible) {
      visible = true;
      root.dataset.draining = 'false';
      root.dataset.show = 'true';
    }
    setOffset(progress);
  };
}
