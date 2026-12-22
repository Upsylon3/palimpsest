import { describe, expect, it } from "vitest";
import { Prng } from "../../src/rng/prng";
import { createStreams } from "../../src/rng/streams";

const GOLDEN: number[] = [639027015, 4102075026, 1044199258, 3704767645, 3977930178];

function take(prng: Prng, n: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push(prng.nextU32());
  return out;
}

const mean = (values: number[]): number => values.reduce((a, b) => a + b, 0) / values.length;

describe("createStreams", () => {
  it("makes a stream from the seed and its name only, whenever it is made", () => {
    const streams = createStreams("seed");
    streams("b");
    const a = take(streams("a"), 10);
    expect(take(streams("a"), 10)).toEqual(a);
    expect(take(createStreams("seed")("a"), 10)).toEqual(a);
    expect(take(streams("b"), 10)).not.toEqual(a);
    expect(take(createStreams("other")("a"), 10)).not.toEqual(a);
  });

  it("keeps a frozen first output for seed 'palimpsest', stream 'golden'", () => {
    expect(take(createStreams("palimpsest")("golden"), 5)).toEqual(GOLDEN);
  });
});

describe("Prng", () => {
  it("draws int(min, max) uniformly with both ends included, and rejects bad bounds", () => {
    const p = createStreams("int")("int");
    const counts = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 60000; i++) counts[p.int(0, 5)]!++;
    for (const c of counts) expect(Math.abs(c - 10000)).toBeLessThan(1000);
    expect(p.int(7, 7)).toBe(7);
    const negative = new Set(Array.from({ length: 200 }, () => p.int(-3, -1)));
    expect([...negative].sort()).toEqual([-1, -2, -3]);
    for (const [min, max] of [
      [5, 4],
      [0.5, 3],
      [0, 2.5],
      [NaN, 3],
      [0, Infinity],
    ] as const) {
      expect(() => p.int(min, max), `int(${min}, ${max})`).toThrow(RangeError);
    }
  });

  it("keeps next(), range(), chance() and pick() in bounds", () => {
    const p = createStreams("u")("u");
    const items = ["a", "b", "c"];
    for (let i = 0; i < 10000; i++) {
      const v = p.next();
      expect(v >= 0 && v < 1).toBe(true);
      const r = p.range(-2, 3);
      expect(r >= -2 && r < 3).toBe(true);
    }
    for (let i = 0; i < 200; i++) {
      expect(p.chance(0)).toBe(false);
      expect(p.chance(1)).toBe(true);
      expect(items).toContain(p.pick(items));
    }
    expect(() => p.pick([])).toThrow(RangeError);
  });

  it("weights indices in proportion, never one of weight 0, and rejects bad weights", () => {
    const p = createStreams("w")("w");
    const counts = [0, 0, 0, 0, 0];
    for (let i = 0; i < 40000; i++) counts[p.weightedIndex(new Float64Array([0, 1, 0, 3, 0]))]!++;
    expect([counts[0], counts[2], counts[4]]).toEqual([0, 0, 0]);
    expect(Math.abs(counts[3]! / 40000 - 0.75)).toBeLessThan(0.02);
    for (const bad of [[0, 0, 0], [], [1, -1], [1, NaN], [1, Infinity]]) {
      expect(() => p.weightedIndex(bad), JSON.stringify(bad)).toThrow(RangeError);
    }
  });

  it("shuffles in place and keeps every element", () => {
    const arr = [1, 2, 3, 4, 5, 6, 7, 8];
    expect(createStreams("s")("s").shuffle(arr)).toBe(arr);
    expect(arr).not.toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect([...arr].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it("draws normal(mean, sd) with that mean and spread", () => {
    const p = createStreams("n")("n");
    const unit = Array.from({ length: 100000 }, () => p.normal());
    expect(Math.abs(mean(unit))).toBeLessThan(0.02);
    expect(Math.abs(Math.sqrt(mean(unit.map((v) => v * v))) - 1)).toBeLessThan(0.02);
    const scaled = Array.from({ length: 20000 }, () => p.normal(10, 2));
    expect(Math.abs(mean(scaled) - 10)).toBeLessThan(0.1);
  });

  it("forks by name and state without touching the parent or its spare normal", () => {
    const a = createStreams("f")("f");
    const b = createStreams("f")("f");
    const x = take(a.fork("x"), 10);
    expect(take(a.fork("x"), 10)).toEqual(x);
    expect(take(a.fork("y"), 10)).not.toEqual(x);
    expect(take(a, 10)).toEqual(take(b, 10));
    expect(take(a.fork("x"), 10)).not.toEqual(x);
    // A normal leaves a second one cached in the parent: a fork starts without it.
    a.normal();
    const spare = createStreams("f")("f");
    take(spare, 10);
    spare.normal();
    expect(a.fork("z").normal()).not.toBe(spare.normal());
  });
});
