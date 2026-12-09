import { reportError } from '../core/errors';
import defaultAvatarUrl from './default-avatar.svg?url';

export const AVATAR_NOT_SAVED_MESSAGE =
  "Photo couldn't be saved; it will reset when the app closes.";

export interface AvatarRecord {
  readonly blob: Blob;
  readonly updatedAt: number;
}

/** Where the picture lives between runs. IndexedDB in the app; a fake in tests. */
export interface AvatarBackend {
  load(): Promise<AvatarRecord | null>;
  save(record: AvatarRecord): Promise<void>;
  clear(): Promise<void>;
}

const DB_NAME = 'ragnar';
const STORE = 'profile';
const KEY = 'avatar';

function wrap<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => {
      resolve(req.result);
    };
    req.onerror = () => {
      reject(req.error ?? new Error('IndexedDB request failed'));
    };
  });
}

/** IndexedDB backend (§6.9): `ragnar` database, `profile` store, key `avatar`. */
export function createIdbBackend(factory: IDBFactory | null = safeIdb()): AvatarBackend {
  const open = (): Promise<IDBDatabase> => {
    if (factory === null) return Promise.reject(new Error('IndexedDB is not available'));
    return new Promise((resolve, reject) => {
      const req = factory.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore(STORE);
      };
      req.onsuccess = () => {
        resolve(req.result);
      };
      req.onerror = () => {
        reject(req.error ?? new Error('IndexedDB open failed'));
      };
      req.onblocked = () => {
        reject(new Error('IndexedDB open was blocked'));
      };
    });
  };
  const run = async <T>(
    mode: IDBTransactionMode,
    fn: (store: IDBObjectStore) => IDBRequest<T>,
  ): Promise<T> => {
    const db = await open();
    try {
      const tx = db.transaction(STORE, mode);
      const done = new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => {
          resolve();
        };
        tx.onerror = () => {
          reject(tx.error ?? new Error('IndexedDB transaction failed'));
        };
        tx.onabort = () => {
          reject(tx.error ?? new Error('IndexedDB transaction aborted'));
        };
      });
      const result = await wrap(fn(tx.objectStore(STORE)));
      await done;
      return result;
    } finally {
      db.close();
    }
  };
  return {
    async load() {
      const v = await run('readonly', (s) => s.get(KEY) as IDBRequest<unknown>);
      if (typeof v !== 'object' || v === null) return null;
      const r = v as Partial<AvatarRecord>;
      // Stored data is untrusted (§8): it must be a real Blob.
      if (!(r.blob instanceof Blob) || typeof r.updatedAt !== 'number') return null;
      return { blob: r.blob, updatedAt: r.updatedAt };
    },
    async save(record) {
      await run('readwrite', (s) => s.put(record, KEY));
    },
    async clear() {
      await run('readwrite', (s) => s.delete(KEY));
    },
  };
}

function safeIdb(): IDBFactory | null {
  try {
    return typeof indexedDB === 'undefined' ? null : indexedDB;
  } catch (err) {
    reportError(err);
    return null;
  }
}

export interface ProfileStoreOptions {
  backend: AvatarBackend;
  createObjectUrl?: (blob: Blob) => string;
  revokeObjectUrl?: (url: string) => void;
  defaultUrl?: string;
}

type UrlListener = (url: string, isDefault: boolean) => void;

/**
 * The one owner of the profile picture (§4, §6.9). The menu and Settings only subscribe to its
 * URL. Exactly one object URL is live at a time; the old one is revoked after subscribers have
 * switched to the new one. If storage fails the picture is kept in memory for the session and the
 * parent is told once. A second `save` while one is in flight wins (last-wins token).
 */
export class ProfileStore {
  readonly #backend: AvatarBackend;
  readonly #create: (blob: Blob) => string;
  readonly #revoke: (url: string) => void;
  readonly #defaultUrl: string;
  readonly #listeners = new Set<UrlListener>();
  #url: string;
  #objectUrl: string | null = null;
  #token = 0;
  #memoryOnly = false;

  constructor(options: ProfileStoreOptions) {
    this.#backend = options.backend;
    this.#create = options.createObjectUrl ?? ((b) => URL.createObjectURL(b));
    this.#revoke =
      options.revokeObjectUrl ??
      ((u) => {
        URL.revokeObjectURL(u);
      });
    this.#defaultUrl = options.defaultUrl ?? defaultAvatarUrl;
    this.#url = this.#defaultUrl;
  }

  get url(): string {
    return this.#url;
  }
  get isDefault(): boolean {
    return this.#objectUrl === null;
  }

  subscribe(fn: UrlListener): () => void {
    this.#listeners.add(fn);
    return () => this.#listeners.delete(fn);
  }

  /** Loads the saved picture at boot. Failures fall back to the default (logged). */
  async init(): Promise<void> {
    const token = ++this.#token;
    try {
      const record = await this.#backend.load();
      if (record !== null && token === this.#token) this.#show(record.blob);
    } catch (err) {
      this.#memoryOnly = true;
      reportError(err); // storage unavailable: default picture; the save path tells the parent
    }
  }

  /** Shows `blob` now and stores it. Resolves when the store attempt has finished. */
  async save(blob: Blob): Promise<void> {
    const token = ++this.#token;
    this.#show(blob);
    try {
      await this.#backend.save({ blob, updatedAt: Date.now() });
      if (token === this.#token) this.#memoryOnly = false;
    } catch (err) {
      this.#memoryOnly = true;
      reportError(err, { userMessage: AVATAR_NOT_SAVED_MESSAGE });
    }
  }

  /** "Use default": removes the record and shows the bundled picture. */
  async useDefault(): Promise<void> {
    ++this.#token;
    this.#setUrl(this.#defaultUrl, null);
    try {
      await this.#backend.clear();
    } catch (err) {
      reportError(err, { userMessage: AVATAR_NOT_SAVED_MESSAGE });
    }
  }

  get memoryOnly(): boolean {
    return this.#memoryOnly;
  }

  #show(blob: Blob): void {
    const next = this.#create(blob);
    this.#setUrl(next, next);
  }

  #setUrl(url: string, objectUrl: string | null): void {
    const old = this.#objectUrl;
    this.#url = url;
    this.#objectUrl = objectUrl;
    for (const fn of [...this.#listeners]) fn(url, objectUrl === null);
    if (old !== null && old !== objectUrl) this.#revoke(old);
  }
}
