import { describe, expect, it, vi } from 'vitest';
import { once } from '../../src/core/once';

describe('once', () => {
  it('concurrent callers share one in-flight promise', async () => {
    const fn = vi.fn(() => Promise.resolve(42));
    const load = once(fn);
    const [a, b] = await Promise.all([load(), load()]);
    expect([a, b]).toEqual([42, 42]);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('caches a success', async () => {
    const fn = vi.fn(() => Promise.resolve('x'));
    const load = once(fn);
    await load();
    await load();
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('a rejection is not cached: the next call retries', async () => {
    const fn = vi.fn().mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce('ok');
    const load = once(fn);
    await expect(load()).rejects.toThrow('boom');
    await expect(load()).resolves.toBe('ok');
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('concurrent callers of a failing load all see the rejection', async () => {
    const load = once(() => Promise.reject(new Error('nope')));
    const results = await Promise.allSettled([load(), load()]);
    expect(results.map((r) => r.status)).toEqual(['rejected', 'rejected']);
  });
});
