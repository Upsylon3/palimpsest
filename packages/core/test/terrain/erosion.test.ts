import { describe, expect, it } from "vitest";
import { createFlatMesh } from "../../src/geometry/flat-mesh";
import type { FlatMesh } from "../../src/geometry/mesh";
import { accumulate, computeDrainage } from "../../src/hydrology/drainage";
import { createStreams } from "../../src/rng/streams";
import { assignPlates } from "../../src/terrain/plates";
import { computeElevation } from "../../src/terrain/elevation";
import { erode } from "../../src/terrain/erosion";
import { SIZE_TABLE, resolveSettings } from "../../src/world/settings";
import type { ResolvedSettings, WorldSize } from "../../src/world/settings";

interface Built {
  s: ResolvedSettings;
  mesh: FlatMesh;
  before: Float32Array;
  after: Float32Array;
}

const cache = new Map<string, Built>();
function built(seed: string, size: WorldSize = "tiny"): Built {
  const key = `${size}/${seed}`;
  let b = cache.get(key);
  if (!b) {
    const s = resolveSettings({ seed, size });
    const streams = createStreams(seed);
    const mesh = createFlatMesh(SIZE_TABLE[size], streams("mesh"));
    const plates = assignPlates(mesh, s, streams("plates"));
    const before = computeElevation(mesh, plates, s, streams("elevation"));
    const copy = before.slice();
    const after = erode(mesh, before, s);
    expect(Array.from(before)).toEqual(Array.from(copy));
    b = { s, mesh, before, after };
    cache.set(key, b);
  }
  return b;
}

function meanLandDrop(b: Built): number {
  let sum = 0;
  let n = 0;
  for (let c = 0; c < b.mesh.cellCount; c++) {
    if (b.before[c]! >= 0) {
      sum += b.before[c]! - b.after[c]!;
      n++;
    }
  }
  return sum / n;
}

function meanDropRatio(b: Built): number {
  let before = 0;
  let n = 0;
  for (let c = 0; c < b.mesh.cellCount; c++) {
    if (b.before[c]! >= 0) {
      before += b.before[c]!;
      n++;
    }
  }
  return meanLandDrop(b) / (before / n);
}

describe("erode", () => {
  it("lowers the land by up to 15 %, never raises a cell and never moves the shore or the sea bed", () => {
    for (const seed of ["palimpsest", "a", "b"]) {
      const b = built(seed);
      expect(b.after).not.toBe(b.before);
      for (let c = 0; c < b.mesh.cellCount; c++) {
        const [before, after] = [b.before[c]!, b.after[c]!];
        if (before < 0) expect(Object.is(after, before)).toBe(true);
        else expect(after).toBeGreaterThanOrEqual(Math.min(before, 1));
        expect(after).toBeLessThanOrEqual(before);
      }
      const ratio = meanDropRatio(b);
      expect(ratio, seed).toBeGreaterThan(0);
      expect(ratio, seed).toBeLessThan(0.15);
    }
  });

  it("treats the sea as sea level: deepening every sea cell leaves the eroded land unchanged", () => {
    const b = built("palimpsest");
    const deeper = b.before.map((e) => (e < 0 ? 2 * e : e));
    const again = erode(b.mesh, deeper, b.s);
    for (let c = 0; c < b.mesh.cellCount; c++) {
      if (b.before[c]! >= 0) expect(again[c]).toBe(b.after[c]);
    }
  });
});

// How erosion shapes standard worlds. The geography is frozen (world/geography-digest.test.ts), so these can only move when it is
// changed on purpose: they run in the slow suite (HISTORY_SLOW=1).
describe.skipIf(process.env.HISTORY_SLOW !== "1")("erosion of standard worlds", () => {
  // The tiny world has only a handful of cells in its top 1% (all low coastal mouths), so the
  // valley comparison runs on standard worlds, where that group holds hundreds of cells.
  it("carves valleys: high-accumulation cells drop more than the average land cell, which drops little", () => {
    for (const seed of ["palimpsest", "a"]) {
      const b = built(seed, "standard");
      const { mesh } = b;
      const outlet = new Uint8Array(mesh.cellCount);
      for (let c = 0; c < mesh.cellCount; c++) {
        outlet[c] = b.before[c]! < 0 || mesh.isMapEdge[c] === 1 ? 1 : 0;
      }
      const drainage = computeDrainage(mesh, b.before, outlet);
      const area = accumulate(mesh, drainage, Float64Array.from(mesh.area));
      const land: number[] = [];
      for (let c = 0; c < mesh.cellCount; c++) if (b.before[c]! >= 0) land.push(c);
      land.sort((p, q) => area[q]! - area[p]! || p - q);
      const top = land.slice(0, Math.floor(land.length / 100));
      expect(top.length).toBeGreaterThan(100);
      let topDrop = 0;
      for (const c of top) topDrop += b.before[c]! - b.after[c]!;
      topDrop /= top.length;
      expect(topDrop, seed).toBeGreaterThan(meanLandDrop(b));
      expect(meanDropRatio(b), seed).toBeGreaterThan(0.02);
      expect(meanDropRatio(b), seed).toBeLessThan(0.1);
    }
  });
});
