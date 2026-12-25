import { generateWorld } from "@palimpsest/core";
import { describe, expect, it } from "vitest";
import { buildOverlayScene } from "../src/map/overlay/overlay-scene.js";
import { buildWorldIndex } from "../src/worker/index-build.js";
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

  it("lists the typed arrays of a world's society, of the index and of the overlay, each buffer once", () => {
    const world = generateWorld({ seed: "transfer", size: "tiny", historyYears: 100 });
    const index = buildWorldIndex(world);
    const overlay = buildOverlayScene(world);
    const expected = new Set<ArrayBuffer>();
    const walk = (value: unknown): void => {
      if (typeof value !== "object" || value === null) return;
      if (ArrayBuffer.isView(value)) expected.add(value.buffer as ArrayBuffer);
      else for (const v of Object.values(value)) walk(v);
    };
    walk(world.society);
    walk(index);
    walk(overlay);
    const found = transferablesOf({ world, index, overlay });
    expect(found.length).toBeGreaterThan(40 + overlay.chains.length);
    // The overlay alone: a buffer for every chain, of the provinces and of the climates, plus the
    // bounds of both, the two Csr rows, the spots of the cells and the settlements, the river
    // levels, the 33 arrays of label sites, the tints and the views' faith and peoples tints, each
    // listed once.
    const chains = overlay.chains.length + overlay.climates.chains.length;
    expect(transferablesOf(overlay)).toHaveLength(chains + 43);
    for (const buffer of expected) expect(found).toContain(buffer);
    expect(new Set(found).size).toBe(found.length);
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
