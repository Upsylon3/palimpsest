import { describe, expect, it } from "vitest";
import { newSeed, transferablesOf } from "../src/worker/transfer.js";

describe("transferablesOf", () => {
  it("lists each ArrayBuffer once, including shared ones, nested in arrays and objects", () => {
    const shared = new Float32Array(8);
    const view = new Uint8Array(shared.buffer, 4, 8);
    const own = new Int32Array(4);
    const plain = new ArrayBuffer(16);
    const value = {
      a: shared,
      nested: { list: [view, own, { deeper: plain }], again: shared },
      n: 3,
      s: "text",
      nothing: null,
    };
    const found = transferablesOf(value);
    expect(found).toHaveLength(3);
    expect(new Set(found)).toEqual(new Set([shared.buffer, own.buffer, plain]));
  });

  it("survives cycles and ignores values that carry no buffer", () => {
    const loop: { self?: unknown; data: Float64Array } = { data: new Float64Array(2) };
    loop.self = loop;
    expect(transferablesOf(loop)).toEqual([loop.data.buffer]);
    expect(transferablesOf(5)).toEqual([]);
    expect(transferablesOf(undefined)).toEqual([]);
  });
});

describe("newSeed", () => {
  it("makes 1000 distinct 10-character base-36 seeds", () => {
    const seeds = new Set<string>();
    for (let i = 0; i < 1000; i++) {
      const seed = newSeed();
      expect(seed).toMatch(/^[0-9a-z]{10}$/);
      seeds.add(seed);
    }
    expect(seeds.size).toBe(1000);
  });
});
