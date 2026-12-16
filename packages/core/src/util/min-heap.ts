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
