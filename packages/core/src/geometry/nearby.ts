import type { MeshData } from "./mesh";
import { placeOf } from "./place";

/** More buckets than there are along any side of a map. */
const SPAN = 4096;

/**
 * Things on a map, found by where they lie: those near a cell without a look at all the others. They
 * lie in buckets as wide as the farthest that is ever asked.
 */
export class Nearby {
  private readonly buckets = new Map<number, number[]>();

  constructor(
    private readonly mesh: MeshData,
    readonly km: number,
  ) {}

  private bucketOf(cell: number): [number, number, number] {
    const { x, y, z } = placeOf(this.mesh, cell);
    return [Math.floor(x / this.km), Math.floor(y / this.km), Math.floor(z / this.km)];
  }

  private key(i: number, j: number, k: number): number {
    return ((i + SPAN / 2) * SPAN + j + SPAN / 2) * SPAN + k + SPAN / 2;
  }

  add(cell: number, id: number): void {
    const key = this.key(...this.bucketOf(cell));
    const list = this.buckets.get(key);
    if (list === undefined) this.buckets.set(key, [id]);
    else list.push(id);
  }

  /** What lies within `km` of a cell, and some of what lies beyond, ascending by id. */
  around(cell: number): number[] {
    const [i, j, k] = this.bucketOf(cell);
    const out: number[] = [];
    for (let a = i - 1; a <= i + 1; a++)
      for (let b = j - 1; b <= j + 1; b++)
        for (let c = k - 1; c <= k + 1; c++)
          out.push(...(this.buckets.get(this.key(a, b, c)) ?? []));
    return out.sort((a, b) => a - b);
  }
}
