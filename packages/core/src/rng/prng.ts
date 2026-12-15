import { TWO_32, hashString128, hex32 } from "../hash";
import { TAU, dcos, dlog, dsin } from "../math/dmath";

/**
 * Seeded generator: sfc32 with 15 warm-up rounds. Uses 32-bit integer
 * arithmetic only, so every engine produces the same sequence.
 */
export class Prng {
  private a: number;
  private b: number;
  private c: number;
  private d: number;
  private spare: number | null = null;

  /** The four state words are copied, never aliased. */
  constructor(state: readonly [number, number, number, number]) {
    this.a = state[0] | 0;
    this.b = state[1] | 0;
    this.c = state[2] | 0;
    this.d = state[3] | 0;
    for (let i = 0; i < 15; i++) this.nextU32();
  }

  /** Next unsigned 32-bit integer. */
  nextU32(): number {
    const t = (((this.a + this.b) | 0) + this.d) | 0;
    this.d = (this.d + 1) | 0;
    this.a = this.b ^ (this.b >>> 9);
    this.b = (this.c + (this.c << 3)) | 0;
    this.c = (this.c << 21) | (this.c >>> 11);
    this.c = (this.c + t) | 0;
    return t >>> 0;
  }

  /** Uniform float in [0, 1): `nextU32() / 2^32`, exactly representable. */
  next(): number {
    return this.nextU32() / TWO_32;
  }

  /**
   * Uniform integer in [min, max], both ends included. One 32-bit draw: a span above 2^32 is
   * accepted but cannot reach every integer in it (no caller comes near).
   */
  int(min: number, max: number): number {
    if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || min > max) {
      throw new RangeError(`Prng.int: invalid range [${min}, ${max}]`);
    }
    return min + Math.floor(this.next() * (max - min + 1));
  }

  /** Uniform float in [min, max). */
  range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  /** True with probability `p`. */
  chance(p: number): boolean {
    return this.next() < p;
  }

  /** A uniformly chosen item. Throws RangeError on an empty array. */
  pick<T>(items: readonly T[]): T {
    if (items.length === 0) throw new RangeError("Prng.pick: empty array");
    return items[Math.floor(this.next() * items.length)] as T;
  }

  /**
   * An index chosen with probability proportional to its weight. Zero-weight
   * indices are never returned. Throws RangeError if any weight is negative, NaN
   * or infinite, or if every weight is zero.
   */
  weightedIndex(weights: ArrayLike<number>): number {
    let total = 0;
    let last = -1;
    for (let i = 0; i < weights.length; i++) {
      const w = weights[i] as number;
      if (!Number.isFinite(w) || w < 0) {
        throw new RangeError(`Prng.weightedIndex: invalid weight ${w} at index ${i}`);
      }
      if (w > 0) last = i;
      total += w;
    }
    if (last < 0 || !Number.isFinite(total)) {
      throw new RangeError("Prng.weightedIndex: no positive weight");
    }
    const r = this.next() * total;
    let acc = 0;
    for (let i = 0; i < weights.length; i++) {
      const w = weights[i] as number;
      if (w === 0) continue;
      acc += w;
      if (r < acc) return i;
    }
    return last;
  }

  /** In-place Fisher–Yates shuffle. Returns the same array. */
  shuffle<T>(items: T[]): T[] {
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      const tmp = items[i] as T;
      items[i] = items[j] as T;
      items[j] = tmp;
    }
    return items;
  }

  /**
   * Normal deviate (Box–Muller using the deterministic math functions). The
   * second value of each pair is cached, so the cache is part of this
   * generator's state; a fork or a fresh generator starts with none.
   */
  normal(mean = 0, sd = 1): number {
    let z: number;
    if (this.spare !== null) {
      z = this.spare;
      this.spare = null;
    } else {
      const u1 = 1 - this.next(); // in (0, 1], so the log is finite
      const u2 = this.next();
      const r = Math.sqrt(-2 * dlog(u1));
      const theta = TAU * u2;
      z = r * dcos(theta);
      this.spare = r * dsin(theta);
    }
    return mean + sd * z;
  }

  /**
   * A new generator derived from this one's current state and `name`. Pure: it
   * does not advance this generator, so two forks with the same name taken from
   * the same state are identical.
   */
  fork(name: string): Prng {
    const state = hex32(this.a) + hex32(this.b) + hex32(this.c) + hex32(this.d);
    return new Prng(hashString128(state + "\u0000" + name));
  }
}
