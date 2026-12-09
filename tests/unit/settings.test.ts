import { describe, expect, it, vi } from 'vitest';
import { SETTINGS_KEY } from '../../src/core/config';
import {
  DEFAULT_SETTINGS,
  SETTINGS_RESET_MESSAGE,
  SETTINGS_SAVE_FAILED_MESSAGE,
  SettingsStore,
  validateSettings,
  type KeyValueStorage,
} from '../../src/core/settings';

function memoryStorage(initial?: string): KeyValueStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  if (initial !== undefined) data.set(SETTINGS_KEY, initial);
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => {
      data.set(k, v);
    },
  };
}

/** Manual timers so the debounce is deterministic. */
function timers() {
  let next = 1;
  const pending = new Map<number, () => void>();
  return {
    setTimeout: (cb: () => void) => {
      pending.set(next, cb);
      return next++;
    },
    clearTimeout: (h: unknown) => {
      pending.delete(h as number);
    },
    fire: () => {
      const all = [...pending.values()];
      pending.clear();
      all.forEach((cb) => {
        cb();
      });
    },
    get count() {
      return pending.size;
    },
  };
}

describe('validateSettings', () => {
  it('accepts a complete valid value unchanged', () => {
    const v = { ...DEFAULT_SETTINGS, theme: 'galaxy', scheme: 'night', volume: 0.2, muted: true };
    expect(validateSettings(v)).toEqual({ settings: v, repaired: false });
  });

  it.each([null, 5, 'x', [], undefined])('falls back to defaults for %j', (raw) => {
    expect(validateSettings(raw)).toEqual({ settings: { ...DEFAULT_SETTINGS }, repaired: true });
  });

  it('replaces wrong types, bad enums and out-of-range volume field by field', () => {
    const { settings, repaired } = validateSettings({
      version: 1,
      theme: 'lava',
      scheme: 7,
      soundOn: 'yes',
      volume: 1.5,
      muted: 1,
      sayLetters: false,
    });
    expect(repaired).toBe(true);
    expect(settings).toEqual({ ...DEFAULT_SETTINGS, sayLetters: false });
  });

  it('validates the voice: man or woman, anything else falls back to man', () => {
    expect(validateSettings({ ...DEFAULT_SETTINGS, voice: 'woman' }).settings.voice).toBe('woman');
    const bad = validateSettings({ ...DEFAULT_SETTINGS, voice: 'robot' });
    expect(bad.settings.voice).toBe('man');
    expect(bad.repaired).toBe(true);
    // settings saved before the voice option existed load as 'man', and are NOT reported as damaged
    const old: Record<string, unknown> = { ...DEFAULT_SETTINGS };
    delete old.voice;
    expect(validateSettings(old)).toEqual({ settings: { ...DEFAULT_SETTINGS }, repaired: false });
  });

  it.each([-0.1, 1.01, Number.NaN, Infinity, '0.5'])('rejects volume %j', (volume) => {
    expect(validateSettings({ ...DEFAULT_SETTINGS, volume }).settings.volume).toBe(
      DEFAULT_SETTINGS.volume,
    );
  });

  it('ignores unknown keys and flags a wrong version', () => {
    const { settings, repaired } = validateSettings({
      ...DEFAULT_SETTINGS,
      evil: '<script>',
      version: 2,
    });
    expect(settings).toEqual(DEFAULT_SETTINGS);
    expect('evil' in settings).toBe(false);
    expect(repaired).toBe(true);
  });
});

describe('SettingsStore', () => {
  it('first run: defaults, no message', () => {
    const report = vi.fn();
    const s = new SettingsStore({ storage: memoryStorage(), report });
    expect(s.current).toEqual(DEFAULT_SETTINGS);
    expect(report).not.toHaveBeenCalled();
  });

  it('corrupt JSON → defaults and "Settings were reset" (§9)', () => {
    const report = vi.fn();
    const s = new SettingsStore({ storage: memoryStorage('{nope'), report });
    expect(s.current).toEqual(DEFAULT_SETTINGS);
    expect(report).toHaveBeenCalledWith(expect.any(Error), { userMessage: SETTINGS_RESET_MESSAGE });
  });

  it('an invalid field is repaired and reported, the valid ones are kept', () => {
    const report = vi.fn();
    const stored = JSON.stringify({ ...DEFAULT_SETTINGS, scheme: 'night', volume: 9 });
    const s = new SettingsStore({ storage: memoryStorage(stored), report });
    expect(s.current.scheme).toBe('night');
    expect(s.current.volume).toBe(DEFAULT_SETTINGS.volume);
    expect(report).toHaveBeenCalledWith(expect.any(Error), { userMessage: SETTINGS_RESET_MESSAGE });
  });

  it('blocked storage runs on defaults without a user message', () => {
    const report = vi.fn();
    const storage: KeyValueStorage = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => undefined,
    };
    const s = new SettingsStore({ storage, report });
    expect(s.current).toEqual(DEFAULT_SETTINGS);
    expect(report).toHaveBeenCalledWith(expect.any(Error));
  });

  it('update applies and notifies at once, but writes once after the debounce', () => {
    const storage = memoryStorage();
    const t = timers();
    const s = new SettingsStore({ storage, ...t, report: vi.fn() });
    const seen: number[] = [];
    s.subscribe((cur) => seen.push(cur.volume));
    s.update({ volume: 0.1 });
    s.update({ volume: 0.2 });
    s.update({ volume: 0.3 });
    expect(seen).toEqual([0.1, 0.2, 0.3]);
    expect(storage.data.has(SETTINGS_KEY)).toBe(false);
    expect(t.count).toBe(1); // one pending write, re-armed each time
    t.fire();
    expect(JSON.parse(storage.data.get(SETTINGS_KEY) ?? '{}')).toMatchObject({ volume: 0.3 });
  });

  it('ignores a no-op update and an invalid patch value', () => {
    const t = timers();
    const s = new SettingsStore({ storage: memoryStorage(), ...t, report: vi.fn() });
    const fn = vi.fn();
    s.subscribe(fn);
    s.update({ soundOn: true });
    s.update({ volume: 7 });
    expect(fn).not.toHaveBeenCalled();
    expect(t.count).toBe(0);
  });

  it('flush writes immediately and cancels the timer', () => {
    const storage = memoryStorage();
    const t = timers();
    const s = new SettingsStore({ storage, ...t, report: vi.fn() });
    s.update({ scheme: 'pastel' });
    s.flush();
    expect(JSON.parse(storage.data.get(SETTINGS_KEY) ?? '{}')).toMatchObject({ scheme: 'pastel' });
    expect(t.count).toBe(0);
    s.flush(); // nothing pending: no second write
  });

  it('a failed write toasts once ("Settings couldn\'t be saved") and keeps running', () => {
    const report = vi.fn();
    const t = timers();
    const storage: KeyValueStorage = {
      getItem: () => null,
      setItem: () => {
        throw new DOMException('full', 'QuotaExceededError');
      },
    };
    const s = new SettingsStore({ storage, ...t, report });
    s.update({ volume: 0.1 });
    t.fire();
    s.update({ volume: 0.2 });
    t.fire();
    expect(s.current.volume).toBe(0.2);
    const withMessage = report.mock.calls.filter(
      (c) => (c[1] as { userMessage?: string } | undefined)?.userMessage !== undefined,
    );
    expect(withMessage).toHaveLength(1);
    expect(withMessage[0]?.[1]).toEqual({ userMessage: SETTINGS_SAVE_FAILED_MESSAGE });
  });

  it('reset restores every default', () => {
    const s = new SettingsStore({ storage: memoryStorage(), ...timers(), report: vi.fn() });
    s.update({ scheme: 'night', soundOn: false, volume: 0.1, muted: true, sayLetters: false });
    s.reset();
    expect(s.current).toEqual(DEFAULT_SETTINGS);
  });
});
