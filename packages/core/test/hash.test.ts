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

it("hashString128 is cyrb128, frozen for 'palimpsest'", () => {
  const inputs = ["", "a", "palimpsest", "a\u0000b", "x\ud83d\ude00y", "abcdefghij".repeat(100)];
  for (const s of inputs) expect(hashString128(s)).toEqual(cyrb128Reference(s));
  expect(hashString128("palimpsest")).toEqual([2592548090, 3703297, 2140602373, 1577862611]);
});

describe("Hasher", () => {
  it("tells apart values, their types, their order and their boundaries", () => {
    const pairs: [string, string][] = [
      [h(new Float32Array([1, 2])), h(new Float64Array([1, 2]))],
      [h(new Int32Array([1])), h(new Uint32Array([1]))],
      [h(new Uint8Array([1])), h(new Uint8ClampedArray([1]))],
      [h(new BigInt64Array([1n])), h(new BigUint64Array([1n]))],
      [h("1"), h(1)],
      [h(new Uint8Array([])), h(new Uint16Array([]))],
      [h(new DataView(new ArrayBuffer(2))), h(new Uint8Array(2))],
      [h("a", "b"), h("b", "a")],
      [h("ab", "c"), h("a", "bc")],
      [h(-0), h(0)],
      [h("é"), h("e")],
    ];
    pairs.forEach(([a, b], i) => expect(a, `pair ${i}`).not.toBe(b));
  });

  it("gives one digest for the same content: 32 hex characters", () => {
    expect(h("a", 1, new Uint8Array([1, 2, 3]))).toMatch(/^[0-9a-f]{32}$/);
    // A window of an array is only its window, and any NaN is NaN.
    const big = new Float32Array([9, 1, 2, 3, 9]);
    expect(h(big.subarray(1, 4))).toBe(h(new Float32Array([1, 2, 3])));
    const otherNaN = new Float64Array(new Uint32Array([1, 0x7ff80000]).buffer)[0]!;
    expect(h(otherNaN)).toBe(h(NaN));
  });

  it("can be read and then updated further", () => {
    const hasher = new Hasher().update("a");
    const d1 = hasher.digest();
    expect(hasher.digest()).toBe(d1);
    expect(hasher.update("b").digest()).toBe(h("a", "b"));
  });
});
