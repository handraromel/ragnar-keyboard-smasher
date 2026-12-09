import { describe, expect, it } from 'vitest';
import { IntentQueue, type Intent } from '../../src/input/intent-queue';

describe('IntentQueue', () => {
  it('delivers intents in order and empties itself', () => {
    const q = new IntentQueue(8);
    q.pushKey('KeyA', 'a', false);
    q.pushPointer(1, 2);
    q.pushWheel(3, 4, 50);
    const seen: string[] = [];
    expect(
      q.drain(8, (i: Intent) => {
        seen.push(i.type);
      }),
    ).toBe(3);
    expect(seen).toEqual(['key', 'pointer', 'wheel']);
    expect(q.pending).toBe(false);
  });

  it('visits at most `max` but reports and discards the rest', () => {
    const q = new IntentQueue(16);
    for (let i = 0; i < 10; i++) q.pushKey('KeyA', 'a', false);
    let visited = 0;
    expect(
      q.drain(4, () => {
        visited++;
      }),
    ).toBe(10);
    expect(visited).toBe(4);
    expect(q.pending).toBe(false);
  });

  it('drops NEW intents when full (flood protection) without growing', () => {
    const q = new IntentQueue(4);
    for (let i = 0; i < 100; i++) q.pushKey('KeyA', String(i % 10), false);
    expect(q.drain(100, () => undefined)).toBe(4);
  });

  it('reuses slots: a slot never carries stale fields into the next intent', () => {
    const q = new IntentQueue(2);
    q.pushKey('KeyA', 'a', true);
    q.drain(2, () => undefined);
    q.pushPointer(5, 6);
    q.drain(2, (i) => {
      expect(i.char).toBeNull();
      expect(i.repeat).toBe(false);
      expect(i.code).toBe('');
    });
  });

  it('coalesces pointer moves to the latest position', () => {
    const q = new IntentQueue();
    q.pushMove(1, 1);
    q.pushMove(9, 8);
    expect(q.pending).toBe(true);
    const out = { x: 0, y: 0 };
    expect(q.takeMove(out)).toBe(true);
    expect(out).toEqual({ x: 9, y: 8 });
    expect(q.takeMove(out)).toBe(false);
  });
});
