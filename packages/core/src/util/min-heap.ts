/**
 * Binary min-heap over preallocated typed arrays: Float64 keys, Int32 values.
 * Entries order by key, then by value, so pops are fully deterministic. The
 * capacity is fixed; pushing beyond it throws.
 */
export class MinHeap {
  private readonly keys: Float64Array;
  private readonly values: Int32Array;
  private count = 0;

  constructor(capacity: number) {
    this.keys = new Float64Array(capacity);
    this.values = new Int32Array(capacity);
  }

  get size(): number {
    return this.count;
  }

  clear(): void {
    this.count = 0;
  }

  /** Key of the smallest entry; throws on an empty heap. */
  peekKey(): number {
    if (this.count === 0) throw new RangeError("empty heap");
    return this.keys[0]!;
  }

  /** Value of the smallest entry; throws on an empty heap. */
  peekValue(): number {
    if (this.count === 0) throw new RangeError("empty heap");
    return this.values[0]!;
  }

  push(key: number, value: number): void {
    if (this.count >= this.keys.length) throw new RangeError("MinHeap capacity exceeded");
    const { keys, values } = this;
    let i = this.count++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      const pk = keys[p]!;
      if (pk < key || (pk === key && values[p]! < value)) break;
      keys[i] = pk;
      values[i] = values[p]!;
      i = p;
    }
    keys[i] = key;
    values[i] = value;
  }

  /** Removes the smallest entry (read it with `peekKey` / `peekValue` first); throws on an empty heap. */
  pop(): void {
    if (this.count === 0) throw new RangeError("empty heap");
    const { keys, values } = this;
    this.count--;
    const size = this.count;
    if (size === 0) return;
    const key = keys[size]!;
    const value = values[size]!;
    let i = 0;
    for (;;) {
      let child = 2 * i + 1;
      if (child >= size) break;
      const r = child + 1;
      if (
        r < size &&
        (keys[r]! < keys[child]! || (keys[r] === keys[child] && values[r]! < values[child]!))
      ) {
        child = r;
      }
      const ck = keys[child]!;
      if (key < ck || (key === ck && value < values[child]!)) break;
      keys[i] = ck;
      values[i] = values[child]!;
      i = child;
    }
    keys[i] = key;
    values[i] = value;
  }
}

/**
 * Binary min-heap of the ids 0..n-1, each at most once, whose keys only fall while they are in
 * it: `set` inserts an id or lowers its key, so a search never pops a stale entry. Entries order
 * by key, then by id, so pops are fully deterministic.
 */
export class IndexedMinHeap {
  private readonly keys: Float64Array;
  private readonly heap: Int32Array;
  /** Where each id sits in `heap`, -1 when it is not in it. */
  private readonly pos: Int32Array;
  private count = 0;

  constructor(n: number) {
    this.keys = new Float64Array(n);
    this.heap = new Int32Array(n);
    this.pos = new Int32Array(n).fill(-1);
  }

  get size(): number {
    return this.count;
  }

  clear(): void {
    for (let i = 0; i < this.count; i++) this.pos[this.heap[i]!] = -1;
    this.count = 0;
  }

  /** Inserts `id` with `key`, or lowers its key to `key`; a key no lower than its own is ignored. */
  set(id: number, key: number): void {
    const { keys, heap, pos } = this;
    let i = pos[id]!;
    if (i < 0) i = this.count++;
    else if (key >= keys[id]!) return;
    keys[id] = key;
    while (i > 0) {
      const p = (i - 1) >> 1;
      const q = heap[p]!;
      const qk = keys[q]!;
      if (qk < key || (qk === key && q < id)) break;
      heap[i] = q;
      pos[q] = i;
      i = p;
    }
    heap[i] = id;
    pos[id] = i;
  }

  /** Removes the id with the smallest key and returns it; throws on an empty heap. */
  pop(): number {
    if (this.count === 0) throw new RangeError("empty heap");
    const { keys, heap, pos } = this;
    const top = heap[0]!;
    pos[top] = -1;
    const size = --this.count;
    if (size > 0) {
      const id = heap[size]!;
      const key = keys[id]!;
      let i = 0;
      for (;;) {
        let child = 2 * i + 1;
        if (child >= size) break;
        const r = child + 1;
        if (r < size) {
          const a = heap[child]!;
          const b = heap[r]!;
          if (keys[b]! < keys[a]! || (keys[b] === keys[a] && b < a)) child = r;
        }
        const c = heap[child]!;
        const ck = keys[c]!;
        if (key < ck || (key === ck && id < c)) break;
        heap[i] = c;
        pos[c] = i;
        i = child;
      }
      heap[i] = id;
      pos[id] = i;
    }
    return top;
  }
}
