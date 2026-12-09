import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetErrorState, setErrorSink } from '../../src/core/errors';
import {
  AVATAR_NOT_SAVED_MESSAGE,
  ProfileStore,
  type AvatarBackend,
  type AvatarRecord,
} from '../../src/profile/profile-store';

function fakeBackend(over: Partial<AvatarBackend> = {}) {
  let record: AvatarRecord | null = null;
  const backend: AvatarBackend = {
    load: () => Promise.resolve(record),
    save: (r) => {
      record = r;
      return Promise.resolve();
    },
    clear: () => {
      record = null;
      return Promise.resolve();
    },
    ...over,
  };
  return {
    backend,
    get record() {
      return record;
    },
  };
}

function setup(over: Partial<AvatarBackend> = {}) {
  const fb = fakeBackend(over);
  let n = 0;
  const created: string[] = [];
  const revoked: string[] = [];
  const store = new ProfileStore({
    backend: fb.backend,
    createObjectUrl: () => {
      const u = `blob:${++n}`;
      created.push(u);
      return u;
    },
    revokeObjectUrl: (u) => revoked.push(u),
    defaultUrl: 'default.svg',
  });
  return { fb, store, created, revoked };
}

describe('ProfileStore', () => {
  const toast = vi.fn();
  beforeEach(() => {
    resetErrorState();
    toast.mockReset();
    setErrorSink({ toast });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  it('starts on the default picture', () => {
    const { store } = setup();
    expect(store.url).toBe('default.svg');
    expect(store.isDefault).toBe(true);
  });

  it('save shows the new picture, stores it, and keeps exactly one object URL live', async () => {
    const { store, fb, created, revoked } = setup();
    await store.save(new Blob(['a']));
    await store.save(new Blob(['b']));
    expect(created).toEqual(['blob:1', 'blob:2']);
    expect(revoked).toEqual(['blob:1']);
    expect(store.url).toBe('blob:2');
    expect(fb.record).not.toBeNull();
  });

  it('subscribers get the url and whether it is the default', async () => {
    const { store } = setup();
    const seen: [string, boolean][] = [];
    store.subscribe((u, d) => seen.push([u, d]));
    await store.save(new Blob(['a']));
    await store.useDefault();
    expect(seen).toEqual([
      ['blob:1', false],
      ['default.svg', true],
    ]);
  });

  it('useDefault deletes the record and revokes the object URL', async () => {
    const { store, fb, revoked } = setup();
    await store.save(new Blob(['a']));
    await store.useDefault();
    expect(fb.record).toBeNull();
    expect(revoked).toEqual(['blob:1']);
    expect(store.isDefault).toBe(true);
  });

  it('init loads a saved picture', async () => {
    const { store, fb } = setup();
    await fb.backend.save({ blob: new Blob(['x']), updatedAt: 1 });
    await store.init();
    expect(store.url).toBe('blob:1');
  });

  it('IndexedDB unavailable on save: the picture stays for the session and the parent is told (§9)', async () => {
    const { store } = setup({ save: () => Promise.reject(new Error('quota')) });
    await store.save(new Blob(['a']));
    expect(store.url).toBe('blob:1');
    expect(store.memoryOnly).toBe(true);
    expect(toast).toHaveBeenCalledWith(AVATAR_NOT_SAVED_MESSAGE);
  });

  it('a failing load falls back to the default and logs (no user message)', async () => {
    const { store } = setup({ load: () => Promise.reject(new Error('no idb')) });
    await store.init();
    expect(store.isDefault).toBe(true);
    expect(toast).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalled();
  });

  it('a slow init cannot overwrite a newer save (last wins)', async () => {
    let release: (r: AvatarRecord | null) => void = () => undefined;
    const { store } = setup({
      load: () =>
        new Promise((res) => {
          release = res;
        }),
    });
    const init = store.init();
    await store.save(new Blob(['new']));
    release({ blob: new Blob(['old']), updatedAt: 1 });
    await init;
    expect(store.url).toBe('blob:1'); // the save, not the stale load
  });
});
