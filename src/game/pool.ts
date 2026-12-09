/**
 * Fixed-capacity pool (§6.6): every object is allocated once, up front. `acquire` is O(1) from a
 * free stack; when nothing is free the caller decides what to do (`oldest` finds the victim).
 * Nothing here allocates after construction.
 */
export interface Poolable {
  active: boolean;
  /** Spawn order, set by the pool: lower = older. */
  seq: number;
  /** Slot index, set once by the pool (makes `release` O(1)). */
  index: number;
}

export class Pool<T extends Poolable> {
  readonly items: readonly T[];
  readonly #free: Int32Array;
  #freeCount: number;
  #seq = 0;
  #count = 0;

  constructor(capacity: number, create: () => T) {
    const items: T[] = [];
    for (let i = 0; i < capacity; i++) {
      const item = create();
      item.index = i;
      items.push(item);
    }
    this.items = items;
    this.#free = new Int32Array(capacity);
    this.#freeCount = capacity;
    for (let i = 0; i < capacity; i++) this.#free[i] = capacity - 1 - i;
  }

  get capacity(): number {
    return this.items.length;
  }

  /** Number of active items. */
  get count(): number {
    return this.#count;
  }

  /** Marks a free item active and returns it, or null when the pool is full. */
  acquire(): T | null {
    if (this.#freeCount === 0) return null;
    const item = this.items[this.#free[--this.#freeCount] ?? 0];
    if (item === undefined) return null;
    item.active = true;
    item.seq = ++this.#seq;
    this.#count++;
    return item;
  }

  /** Returns an active item to the free stack. Releasing twice is a no-op. */
  release(item: T): void {
    if (!item.active) return;
    item.active = false;
    this.#count--;
    this.#free[this.#freeCount++] = item.index;
  }

  /** The active item with the lowest `seq` for which `eligible` holds (O(n), only on overflow). */
  oldest(eligible: (item: T) => boolean): T | null {
    let best: T | null = null;
    for (const item of this.items) {
      if (item.active && eligible(item) && (best === null || item.seq < best.seq)) best = item;
    }
    return best;
  }
}

/**
 * A ring of preallocated items for things with a short, similar lifetime (particles): `acquire`
 * always succeeds and overwrites the OLDEST slot once the ring is full, so nothing is ever
 * allocated or searched. Items go inactive on their own when their life ends.
 */
export class RingPool<T extends { active: boolean }> {
  readonly items: readonly T[];
  #next = 0;

  constructor(capacity: number, create: () => T) {
    const items: T[] = [];
    for (let i = 0; i < capacity; i++) items.push(create());
    this.items = items;
  }

  acquire(): T {
    const item = this.items[this.#next]!; // index is always in range
    this.#next = (this.#next + 1) % this.items.length;
    item.active = true;
    return item;
  }
}
