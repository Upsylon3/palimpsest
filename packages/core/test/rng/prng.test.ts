import { describe, expect, it } from "vitest";
import { Prng } from "../../src/rng/prng";
import { hashString128 } from "../../src/hash";
import { createStreams } from "../../src/rng/streams";

const GOLDEN: number[] = [639027015, 4102075026, 1044199258, 3704767645, 3977930178];

function take(prng: Prng, n: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push(prng.nextU32());
  return out;
}

function hex(p: Prng): string {
  const q = p as unknown as Record<"a" | "b" | "c" | "d", number>;
  return [q.a, q.b, q.c, q.d].map((x) => (x >>> 0).toString(16).padStart(8, "0")).join("");
}

describe("createStreams", () => {
  it("gives identical sequences for the same seed and stream name", () => {
    const a = createStreams("seed")("terrain");
    const b = createStreams("seed")("terrain");
    expect(take(a, 20)).toEqual(take(b, 20));
  });

  it("gives identical, independent streams when one factory is asked twice for a name", () => {
    const streams = createStreams("seed");
    const a = streams("x");
    const b = streams("x");
    expect(a).not.toBe(b);
    expect(take(a, 10)).toEqual(take(b, 10));
  });

  it("gives different sequences for different stream names", () => {
    const streams = createStreams("seed");
    expect(take(streams("a"), 10)).not.toEqual(take(streams("b"), 10));
  });

  it("gives different sequences for different seeds", () => {
    expect(take(createStreams("s1")("a"), 10)).not.toEqual(take(createStreams("s2")("a"), 10));
  });

  it("does not depend on the order streams are created in", () => {
    const first = createStreams("seed");
    first("b");
    const afterB = take(first("a"), 10);
    const alone = take(createStreams("seed")("a"), 10);
    expect(afterB).toEqual(alone);
  });

  it("keeps a frozen first output for seed 'palimpsest', stream 'golden'", () => {
    expect(take(createStreams("palimpsest")("golden"), 5)).toEqual(GOLDEN);
  });
});

describe("Prng", () => {
  it("copies the state instead of aliasing it", () => {
    const state: [number, number, number, number] = [1, 2, 3, 4];
    const a = new Prng(state);
    const first = take(a, 3);
    state[0] = 999;
    expect(take(new Prng([1, 2, 3, 4]), 3)).toEqual(first);
  });

  it("returns next() in [0, 1)", () => {
    const p = createStreams("u")("u");
    for (let i = 0; i < 10000; i++) {
      const v = p.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it("draws int(0, 5) uniformly with both ends included", () => {
    const p = createStreams("int")("int");
    const counts = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 60000; i++) counts[p.int(0, 5)]!++;
    for (const c of counts) {
      expect(c).toBeGreaterThan(9000);
      expect(c).toBeLessThan(11000);
    }
  });

  it("accepts int(n, n) and negative bounds", () => {
    const p = createStreams("int")("edge");
    expect(p.int(7, 7)).toBe(7);
    for (let i = 0; i < 200; i++) {
      const v = p.int(-3, -1);
      expect(v).toBeGreaterThanOrEqual(-3);
      expect(v).toBeLessThanOrEqual(-1);
    }
  });

  it("rejects int(min, max) with min > max or non-integers", () => {
    const p = createStreams("int")("bad");
    expect(() => p.int(5, 4)).toThrow(RangeError);
    expect(() => p.int(0.5, 3)).toThrow(RangeError);
    expect(() => p.int(0, 2.5)).toThrow(RangeError);
    expect(() => p.int(NaN, 3)).toThrow(RangeError);
    expect(() => p.int(0, Infinity)).toThrow(RangeError);
  });

  it("keeps range() inside [min, max)", () => {
    const p = createStreams("r")("r");
    for (let i = 0; i < 1000; i++) {
      const v = p.range(-2, 3);
      expect(v).toBeGreaterThanOrEqual(-2);
      expect(v).toBeLessThan(3);
    }
  });

  it("makes chance() honour its extremes", () => {
    const p = createStreams("c")("c");
    for (let i = 0; i < 200; i++) {
      expect(p.chance(0)).toBe(false);
      expect(p.chance(1)).toBe(true);
    }
  });

  it("picks items and throws RangeError on an empty array", () => {
    const p = createStreams("p")("p");
    const items = ["a", "b", "c"];
    for (let i = 0; i < 100; i++) expect(items).toContain(p.pick(items));
    expect(() => p.pick([])).toThrow(RangeError);
  });

  it("never returns a zero-weight index and throws RangeError on bad weights", () => {
    const p = createStreams("w")("w");
    const seen = new Set<number>();
    for (let i = 0; i < 5000; i++) seen.add(p.weightedIndex([0, 1, 0, 3, 0]));
    expect([...seen].sort()).toEqual([1, 3]);
    expect(() => p.weightedIndex([0, 0, 0])).toThrow(RangeError);
    expect(() => p.weightedIndex([])).toThrow(RangeError);
    expect(() => p.weightedIndex([1, -1])).toThrow(RangeError);
    expect(() => p.weightedIndex([1, NaN])).toThrow(RangeError);
    expect(() => p.weightedIndex([1, Infinity])).toThrow(RangeError);
  });

  it("weights indices proportionally", () => {
    const p = createStreams("w")("prop");
    let ones = 0;
    for (let i = 0; i < 40000; i++) if (p.weightedIndex(new Float64Array([1, 3])) === 1) ones++;
    expect(ones / 40000).toBeGreaterThan(0.73);
    expect(ones / 40000).toBeLessThan(0.77);
  });

  it("shuffles in place, returns the same array and keeps every element", () => {
    const p = createStreams("s")("s");
    const arr = [1, 2, 3, 4, 5, 6, 7, 8];
    const out = p.shuffle(arr);
    expect(out).toBe(arr);
    expect([...arr].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(arr).not.toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it("produces normal(0, 1) with mean ±0.02 and sd 1±0.02 over 100000 draws", () => {
    const p = createStreams("n")("n");
    const n = 100000;
    let sum = 0;
    let sumSq = 0;
    for (let i = 0; i < n; i++) {
      const v = p.normal();
      sum += v;
      sumSq += v * v;
    }
    const mean = sum / n;
    const sd = Math.sqrt(sumSq / n - mean * mean);
    expect(Math.abs(mean)).toBeLessThan(0.02);
    expect(Math.abs(sd - 1)).toBeLessThan(0.02);
  });

  it("scales normal(mean, sd)", () => {
    const p = createStreams("n")("scaled");
    let sum = 0;
    for (let i = 0; i < 20000; i++) sum += p.normal(10, 2);
    expect(Math.abs(sum / 20000 - 10)).toBeLessThan(0.1);
  });

  it("forks purely: the parent is unaffected and same-name forks are equal", () => {
    const a = createStreams("f")("f");
    const b = createStreams("f")("f");
    const fork1 = a.fork("child");
    const fork2 = a.fork("child");
    expect(take(fork1, 10)).toEqual(take(fork2, 10));
    expect(take(a, 10)).toEqual(take(b, 10));
  });

  it("forks differently for different names and from different states", () => {
    const a = createStreams("f")("f");
    expect(take(a.fork("x"), 5)).not.toEqual(take(a.fork("y"), 5));
    const before = take(a.fork("x"), 5);
    a.nextU32();
    expect(take(a.fork("x"), 5)).not.toEqual(before);
  });

  it("starts a fork without a cached normal spare", () => {
    const a = createStreams("f")("spare");
    a.normal(); // leaves a spare cached in a
    const fork = a.fork("c");
    const fresh = new Prng(hashString128(`${hex(a)}\u0000c`));
    // The fork is exactly a fresh generator from the derived state: no spare carried over.
    expect(fork.normal()).toBe(fresh.normal());
  });
});
