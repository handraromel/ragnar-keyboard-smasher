import { describe, expect, it } from 'vitest';
import { EscHoldGate } from '../../src/input/esc-gate';

const HOLD = 10_000;
const GAP = 1000;
const gate = (): EscHoldGate => new EscHoldGate(HOLD, GAP);

describe('EscHoldGate', () => {
  it('does not exit at HOLD - 1 ms', () => {
    const g = gate();
    g.escDown(false, 0);
    expect(g.tick(HOLD - 1)).toEqual({ kind: 'holding', progress: (HOLD - 1) / HOLD });
  });

  it('exits at exactly HOLD, and only once', () => {
    const g = gate();
    g.escDown(false, 0);
    expect(g.tick(HOLD)).toEqual({ kind: 'exit' });
    expect(g.tick(HOLD + 1)).toEqual({ kind: 'idle' });
    expect(g.escDown(true, HOLD + 2)).toEqual({ kind: 'idle' }); // OS repeats after the exit
    expect(g.isHolding).toBe(false);
  });

  it('reports progress from 0 at the first keydown', () => {
    expect(gate().escDown(false, 500)).toEqual({ kind: 'holding', progress: 0 });
  });

  it('keyup before HOLD cancels', () => {
    const g = gate();
    g.escDown(false, 0);
    expect(g.escUp()).toEqual({ kind: 'cancelled' });
    expect(g.tick(HOLD + 5000)).toEqual({ kind: 'idle' });
  });

  it('any other input cancels the hold', () => {
    const g = gate();
    g.escDown(false, 0);
    expect(g.other()).toEqual({ kind: 'cancelled' });
    expect(g.tick(HOLD)).toEqual({ kind: 'idle' });
  });

  it('other input and keyup are idle when nothing is held', () => {
    const g = gate();
    expect(g.other()).toEqual({ kind: 'idle' });
    expect(g.escUp()).toEqual({ kind: 'idle' });
  });

  it('a repeat-only hold (no initial non-repeat keydown) never starts', () => {
    const g = gate();
    for (let t = 0; t <= 2 * HOLD; t += 40) expect(g.escDown(true, t)).toEqual({ kind: 'idle' });
    expect(g.isHolding).toBe(false);
  });

  it('repeats that stop for more than the gap cancel the hold (stuck key)', () => {
    const g = gate();
    g.escDown(false, 0);
    g.escDown(true, 600);
    g.escDown(true, 640);
    expect(g.tick(640 + GAP)).toMatchObject({ kind: 'holding' });
    expect(g.tick(640 + GAP + 1)).toEqual({ kind: 'cancelled' });
  });

  it('keeps holding while repeats keep arriving, and exits at HOLD', () => {
    const g = gate();
    g.escDown(false, 0);
    for (let t = 600; t < HOLD; t += 40) expect(g.escDown(true, t).kind).toBe('holding');
    expect(g.escDown(true, HOLD)).toEqual({ kind: 'exit' });
  });

  it('with no repeats at all and no keyup, exits at HOLD', () => {
    const g = gate();
    g.escDown(false, 0);
    expect(g.tick(5000).kind).toBe('holding');
    expect(g.tick(HOLD)).toEqual({ kind: 'exit' });
  });

  it('is idle again after an exit and can start a new hold', () => {
    const g = gate();
    g.escDown(false, 0);
    g.tick(HOLD);
    expect(g.escDown(false, 20_000)).toEqual({ kind: 'holding', progress: 0 });
    expect(g.tick(20_000 + HOLD)).toEqual({ kind: 'exit' });
  });
});
