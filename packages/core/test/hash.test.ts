import { describe, expect, it } from "vitest";
import { Hasher, hashString128 } from "../src/hash";

function h(...values: (string | number | ArrayBufferView)[]): string {
  const hasher = new Hasher();
  for (const v of values) hasher.update(v);
  return hasher.digest();
}

// Test-only copy of the reference cyrb128.
function cyrb128Reference(str: string): [number, number, number, number] {
  let h1 = 1779033703,
    h2 = 3144134277,
    h3 = 1013904242,
    h4 = 2773480762;
  for (let i = 0, k; i < str.length; i++) {
    k = str.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4;
  h2 ^= h1;
  h3 ^= h1;
  h4 ^= h1;
  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}

describe("hashString128", () => {
  it("matches the reference cyrb128", () => {
    const inputs = ["", "a", "palimpsest", "a\u0000b", "x\ud83d\ude00y", "abcdefghij".repeat(100)];
    for (const s of inputs) expect(hashString128(s)).toEqual(cyrb128Reference(s));
  });
  it("is deterministic and returns four unsigned 32-bit words", () => {
    const a = hashString128("hello");
    expect(hashString128("hello")).toEqual(a);
    expect(a).toHaveLength(4);
    for (const w of a) {
      expect(Number.isInteger(w)).toBe(true);
      expect(w).toBeGreaterThanOrEqual(0);
      expect(w).toBeLessThan(2 ** 32);
    }
  });

  it("differs for different inputs", () => {
    expect(hashString128("a")).not.toEqual(hashString128("b"));
    expect(hashString128("")).not.toEqual(hashString128("\u0000"));
  });

  it("keeps a frozen vector for 'palimpsest'", () => {
    expect(hashString128("palimpsest")).toEqual([2592548090, 3703297, 2140602373, 1577862611]);
  });
});

describe("Hasher", () => {
  it("hashes deterministically to 32 lowercase hex characters", () => {
    const d = h("a", 1, new Uint8Array([1, 2, 3]));
    expect(d).toMatch(/^[0-9a-f]{32}$/);
    expect(h("a", 1, new Uint8Array([1, 2, 3]))).toBe(d);
  });

  it("tags array types", () => {
    expect(new Hasher().update(new Float32Array([1, 2])).digest()).not.toBe(
      new Hasher().update(new Float64Array([1, 2])).digest(),
    );
    expect(h(new Int32Array([1]))).not.toBe(h(new Uint32Array([1])));
    expect(h(new Uint8Array([1]))).not.toBe(h(new Uint8ClampedArray([1])));
    expect(h(new BigInt64Array([1n]))).not.toBe(h(new BigUint64Array([1n])));
  });

  it("tags the value kind", () => {
    expect(h("1")).not.toBe(h(1));
    expect(h(new Uint8Array([]))).not.toBe(h(new Uint16Array([])));
    expect(h(new DataView(new ArrayBuffer(2)))).not.toBe(h(new Uint8Array(2)));
  });

  it("is order-sensitive and separates update boundaries", () => {
    expect(h("a", "b")).not.toBe(h("b", "a"));
    expect(h("ab", "c")).not.toBe(h("a", "bc"));
  });

  it("keeps -0 distinct from 0 and canonicalises NaN", () => {
    expect(h(-0)).not.toBe(h(0));
    const otherNaN = new Float64Array(new Uint32Array([1, 0x7ff80000]).buffer)[0]!;
    expect(Number.isNaN(otherNaN)).toBe(true);
    expect(h(otherNaN)).toBe(h(NaN));
  });

  it("hashes a subarray as just its window", () => {
    const big = new Float32Array([9, 1, 2, 3, 9]);
    expect(h(big.subarray(1, 4))).toBe(h(new Float32Array([1, 2, 3])));
    const bytes = new Uint8Array([7, 7, 5, 6]);
    expect(h(bytes.subarray(2))).toBe(h(new Uint8Array([5, 6])));
  });

  it("hashes strings over UTF-16 code units", () => {
    expect(h("é")).not.toBe(h("e"));
    expect(h("😀")).toBe(h("\ud83d\ude00"));
  });

  it("makes digest() repeatable and lets update continue afterwards", () => {
    const hasher = new Hasher().update("a");
    const d1 = hasher.digest();
    expect(hasher.digest()).toBe(d1);
    hasher.update("b");
    expect(hasher.digest()).toBe(h("a", "b"));
    expect(hasher.digest()).not.toBe(d1);
  });

  it("gives the same digest for a large array fed in one update", () => {
    const data = new Float64Array(10000).map((_, i) => i * 0.5);
    expect(h(data)).toBe(h(new Float64Array(data)));
  });
});
