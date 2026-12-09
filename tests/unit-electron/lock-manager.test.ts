import { describe, expect, it, vi } from 'vitest';
import { LockManager, type KioskDriver } from '../../electron/lock-manager';

function deferred() {
  let resolve!: () => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function driver(overrides: Partial<KioskDriver> = {}): KioskDriver {
  return {
    engage: vi.fn(() => Promise.resolve()),
    release: vi.fn(() => Promise.resolve()),
    ...overrides,
  };
}

describe('LockManager', () => {
  it('starts unlocked; lock and unlock move through the in-between states', async () => {
    const seen: string[] = [];
    const m = new LockManager(driver(), { onChange: (s) => seen.push(s) });
    expect(m.state).toBe('unlocked');
    await m.lock();
    await m.unlock();
    expect(seen).toEqual(['locking', 'locked', 'unlocking', 'unlocked']);
  });

  it('is idempotent: lock when locked and unlock when unlocked do nothing', async () => {
    const d = driver();
    const m = new LockManager(d);
    await m.unlock();
    await m.lock();
    await m.lock();
    expect(d.engage).toHaveBeenCalledTimes(1);
    expect(d.release).not.toHaveBeenCalled();
  });

  it('serializes: operations never interleave, and run in call order', async () => {
    const engaging = deferred();
    const order: string[] = [];
    const d = driver({
      engage: vi.fn(() => {
        order.push('engage:start');
        return engaging.promise.then(() => {
          order.push('engage:end');
        });
      }),
      release: vi.fn(() => {
        order.push('release');
        return Promise.resolve();
      }),
    });
    const m = new LockManager(d);
    const a = m.lock();
    const b = m.unlock(); // arrives while the lock is still in flight
    await Promise.resolve();
    expect(order).toEqual(['engage:start']); // release has not started
    engaging.resolve();
    await Promise.all([a, b]);
    expect(order).toEqual(['engage:start', 'engage:end', 'release']);
    expect(m.state).toBe('unlocked');
  });

  it('concurrent lock() calls engage once', async () => {
    const d = driver();
    const m = new LockManager(d);
    await Promise.all([m.lock(), m.lock(), m.lock()]);
    expect(d.engage).toHaveBeenCalledTimes(1);
  });

  it('a failed lock ends unlocked, tries to release a half-applied kiosk, and rejects', async () => {
    const err = new Error('no fullscreen');
    const d = driver({ engage: vi.fn(() => Promise.reject(err)) });
    const m = new LockManager(d);
    await expect(m.lock()).rejects.toBe(err);
    expect(m.state).toBe('unlocked');
    expect(d.release).toHaveBeenCalledTimes(1);
  });

  it('a failed unlock STAYS locked (errors never unlock), re-engages, and rejects', async () => {
    const err = new Error('cannot leave');
    const d = driver();
    const m = new LockManager(d);
    await m.lock();
    vi.mocked(d.release).mockRejectedValueOnce(err);
    await expect(m.unlock()).rejects.toBe(err);
    expect(m.state).toBe('locked');
    expect(m.unlocked).toBe(false);
    expect(d.engage).toHaveBeenCalledTimes(2);
  });

  it('a failure does not poison the queue', async () => {
    const d = driver();
    vi.mocked(d.engage).mockRejectedValueOnce(new Error('first fails'));
    const m = new LockManager(d);
    await expect(m.lock()).rejects.toThrow();
    await expect(m.lock()).resolves.toBeUndefined();
    expect(m.state).toBe('locked');
  });

  it('reports rollback failures through onError instead of swallowing them', async () => {
    const onError = vi.fn();
    const d = driver({
      engage: vi.fn(() => Promise.reject(new Error('a'))),
      release: vi.fn(() => Promise.reject(new Error('b'))),
    });
    const m = new LockManager(d, { onError });
    await expect(m.lock()).rejects.toThrow('a');
    expect(onError).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'b' }),
      expect.any(String),
    );
  });

  it('exposes what the guards need: enforcing only when settled locked; reported state', async () => {
    const engaging = deferred();
    const m = new LockManager(driver({ engage: () => engaging.promise }));
    const p = m.lock();
    expect(m.enforcing).toBe(false); // a leave-full-screen during locking must not be undone
    expect(m.reported).toBe('unlocked');
    expect(m.unlocked).toBe(false); // cannot quit mid-lock
    engaging.resolve();
    await p;
    expect(m.enforcing).toBe(true);
    expect(m.reported).toBe('locked');
  });

  it('is not enforcing while unlocking (the expected leave-full-screen must be allowed)', async () => {
    const releasing = deferred();
    const m = new LockManager(driver({ release: () => releasing.promise }));
    await m.lock();
    const p = m.unlock();
    await Promise.resolve();
    expect(m.enforcing).toBe(false);
    expect(m.unlocked).toBe(false);
    releasing.resolve();
    await p;
    expect(m.unlocked).toBe(true);
  });
});
