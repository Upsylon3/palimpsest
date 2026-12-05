import { describe, expect, it } from "vitest";
import { Hasher } from "../../src/hash";
import { createFlatMesh } from "../../src/geometry/flat-mesh";
import type { Mesh } from "../../src/geometry/mesh";
import { accumulate, computeDrainage } from "../../src/hydrology/drainage";
import { createStreams } from "../../src/rng/streams";
import { assignPlates } from "../../src/terrain/plates";
import { computeElevation } from "../../src/terrain/elevation";
import { erode } from "../../src/terrain/erosion";
import { SIZE_TABLE, resolveSettings } from "../../src/world/settings";
import type { ResolvedSettings, WorldSize } from "../../src/world/settings";

interface Built {
  s: ResolvedSettings;
  mesh: Mesh;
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

const SEEDS = ["palimpsest", "a", "b"];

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
  for (const seed of SEEDS) {
    describe(`seed ${seed}`, () => {
      it("returns a new array and leaves sea cells bit-identical", () => {
        const b = built(seed);
        expect(b.after).not.toBe(b.before);
        expect(b.after.length).toBe(b.before.length);
        for (let c = 0; c < b.mesh.cellCount; c++) {
          if (b.before[c]! < 0) expect(Object.is(b.after[c], b.before[c])).toBe(true);
        }
      });

      it("keeps the land/sea mask and never raises a cell", () => {
        const b = built(seed);
        let maxBefore = -Infinity;
        let maxAfter = -Infinity;
        for (let c = 0; c < b.mesh.cellCount; c++) {
          expect(b.after[c]! >= 0).toBe(b.before[c]! >= 0);
          expect(b.after[c]!).toBeLessThanOrEqual(b.before[c]!);
          if (b.before[c]! >= 0) {
            expect(b.after[c]!).toBeGreaterThanOrEqual(Math.min(b.before[c]!, 1));
          }
          maxBefore = Math.max(maxBefore, b.before[c]!);
          maxAfter = Math.max(maxAfter, b.after[c]!);
        }
        expect(maxAfter).toBeLessThanOrEqual(maxBefore);
      });

      it("lowers the mean land elevation by more than 0 and less than 15%", () => {
        const ratio = meanDropRatio(built(seed));
        expect(ratio).toBeGreaterThan(0);
        expect(ratio).toBeLessThan(0.15);
      });
    });
  }

  // The tiny world has only a handful of cells in its top 1% (all low coastal mouths), so the
  // valley comparison runs on standard worlds, where that group holds hundreds of cells.
  for (const seed of ["palimpsest", "a"]) {
    it(`carves valleys on a standard world (seed ${seed}): high-accumulation cells drop more than the average land cell`, () => {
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
      expect(topDrop).toBeGreaterThan(meanLandDrop(b));
    });

    it(`keeps the mean land drop light on a standard world (seed ${seed})`, () => {
      const ratio = meanDropRatio(built(seed, "standard"));
      expect(ratio).toBeGreaterThan(0.02);
      expect(ratio).toBeLessThan(0.1);
    });
  }

  it("treats the sea as sea level: deepening every sea cell leaves the eroded land unchanged", () => {
    const b = built("palimpsest");
    const deeper = b.before.map((e) => (e < 0 ? 2 * e : e));
    const again = erode(b.mesh, deeper, b.s);
    for (let c = 0; c < b.mesh.cellCount; c++) {
      if (b.before[c]! >= 0) expect(again[c]).toBe(b.after[c]);
    }
  });

  it("is deterministic", () => {
    const b = built("a");
    const again = erode(b.mesh, b.before, b.s);
    expect(new Hasher().update(again).digest()).toBe(new Hasher().update(b.after).digest());
  });

  it("matches the frozen digest for the tiny palimpsest world", () => {
    const d = new Hasher().update(built("palimpsest").after).digest();
    expect(d).toBe("ff026ac01560e44c83c2c72169127a19");
  });
});
