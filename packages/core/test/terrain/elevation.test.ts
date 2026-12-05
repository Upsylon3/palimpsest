import { describe, expect, it } from "vitest";
import { Hasher } from "../../src/hash";
import { createFlatMesh } from "../../src/geometry/flat-mesh";
import type { Mesh } from "../../src/geometry/mesh";
import { createStreams } from "../../src/rng/streams";
import { assignPlates } from "../../src/terrain/plates";
import type { PlateMap } from "../../src/terrain/plates";
import { computeElevation } from "../../src/terrain/elevation";
import { SIZE_TABLE, resolveSettings } from "../../src/world/settings";
import type { ResolvedSettings } from "../../src/world/settings";
import { tinyMesh } from "../fixtures/synthetic";

interface Built {
  s: ResolvedSettings;
  mesh: Mesh;
  plates: PlateMap;
  elevation: Float32Array;
}

function build(seed: string): Built {
  const s = resolveSettings({ seed, size: "tiny" });
  const streams = createStreams(seed);
  const mesh = createFlatMesh(SIZE_TABLE.tiny, streams("mesh"));
  const plates = assignPlates(mesh, s, streams("plates"));
  const elevation = computeElevation(mesh, plates, s, streams("elevation"));
  return { s, mesh, plates, elevation };
}

const cache = new Map<string, Built>();
function built(seed: string): Built {
  let b = cache.get(seed);
  if (!b) {
    b = build(seed);
    cache.set(seed, b);
  }
  return b;
}

function landShare(b: Built): number {
  let land = 0;
  let total = 0;
  for (let c = 0; c < b.mesh.cellCount; c++) {
    total += b.mesh.area[c]!;
    if (b.elevation[c]! >= 0) land += b.mesh.area[c]!;
  }
  return land / total;
}

/** 99th percentile of the elevation step between neighbouring land cells, m. */
function landStepP99(b: Built): number {
  const steps: number[] = [];
  const { mesh, elevation } = b;
  for (let c = 0; c < mesh.cellCount; c++) {
    for (let k = mesh.neighborStart[c]!; k < mesh.neighborStart[c + 1]!; k++) {
      const n = mesh.neighborList[k]!;
      if (n > c && elevation[c]! >= 0 && elevation[n]! >= 0) {
        steps.push(Math.abs(elevation[c]! - elevation[n]!));
      }
    }
  }
  steps.sort((x, y) => x - y);
  return steps[Math.floor(0.99 * (steps.length - 1))]!;
}

describe("elevation", () => {
  for (const seed of ["a", "b", "c"]) {
    it(`keeps land area within 0.015 of landFraction (tiny, seed ${seed})`, () => {
      const b = built(seed);
      const err = Math.abs(landShare(b) - b.s.landFraction);
      console.info(`land error seed ${seed}: ${err.toFixed(5)}`);
      expect(err).toBeLessThanOrEqual(0.015);
    });
  }

  it("makes every map-edge cell water", () => {
    for (const seed of ["a", "b", "c"]) {
      const { mesh, elevation } = built(seed);
      for (let c = 0; c < mesh.cellCount; c++) {
        if (mesh.isMapEdge[c] === 1) expect(elevation[c]!).toBeLessThanOrEqual(-50);
      }
    }
  });

  it("keeps elevation within [-maxDepth, maxPeak] with no NaN", () => {
    for (const seed of ["a", "b", "c"]) {
      const { s, elevation } = built(seed);
      for (let c = 0; c < elevation.length; c++) {
        const e = elevation[c]!;
        expect(Number.isNaN(e)).toBe(false);
        expect(e).toBeGreaterThanOrEqual(-s.maxDepth - 1e-3);
        expect(e).toBeLessThanOrEqual(s.maxPeak + 1e-3);
      }
    }
  });

  it("grows contiguous plates, plateCount of them, continental share within 0.12", () => {
    for (const seed of ["a", "b", "c"]) {
      const { s, mesh, plates } = built(seed);
      expect(plates.plates.length).toBe(s.plateCount);
      const seen = new Uint8Array(mesh.cellCount);
      const components = new Int32Array(s.plateCount);
      for (let start = 0; start < mesh.cellCount; start++) {
        if (seen[start]) continue;
        const id = plates.plateOf[start]!;
        components[id]!++;
        const stack = [start];
        seen[start] = 1;
        while (stack.length > 0) {
          const c = stack.pop()!;
          for (let k = mesh.neighborStart[c]!; k < mesh.neighborStart[c + 1]!; k++) {
            const n = mesh.neighborList[k]!;
            if (!seen[n] && plates.plateOf[n] === id) {
              seen[n] = 1;
              stack.push(n);
            }
          }
        }
      }
      for (let p = 0; p < s.plateCount; p++) expect(components[p]).toBe(1);
      let cont = 0;
      let total = 0;
      for (let c = 0; c < mesh.cellCount; c++) {
        total += mesh.area[c]!;
        if (plates.plates[plates.plateOf[c]!]!.continental) cont += mesh.area[c]!;
      }
      const share = cont / total;
      console.info(
        `continental share seed ${seed}: ${share.toFixed(4)} (target ${s.continentalShare.toFixed(4)})`,
      );
      expect(Math.abs(share - s.continentalShare)).toBeLessThanOrEqual(0.12);
    }
  });

  it("raises mountains where continental plates converge", () => {
    const mesh = tinyMesh();
    const s = resolveSettings({ seed: "palimpsest", size: "tiny", landFraction: 0.45 });
    const plateOf = new Uint16Array(mesh.cellCount);
    for (let c = 0; c < mesh.cellCount; c++) plateOf[c] = mesh.x[c]! < 800 ? 0 : 1;
    const plates: PlateMap = {
      plateOf,
      plates: [
        { id: 0, continental: true, driftX: 1, driftY: 0 },
        { id: 1, continental: true, driftX: -1, driftY: 0 },
      ],
    };
    const elevation = computeElevation(mesh, plates, s, createStreams("conv")("elevation"));
    let near = 0;
    let nearN = 0;
    let far = 0;
    let farN = 0;
    for (let c = 0; c < mesh.cellCount; c++) {
      if (mesh.isMapEdge[c] === 1) continue;
      const d = Math.abs(mesh.x[c]! - 800);
      if (d <= 40) {
        near += elevation[c]!;
        nearN++;
      } else if (d > 400) {
        far += elevation[c]!;
        farN++;
      }
    }
    const margin = near / nearN - far / farN;
    console.info(`mountain margin: ${margin.toFixed(1)} m`);
    expect(margin).toBeGreaterThan(500);
  });

  it("is deterministic", () => {
    const digest = (b: Built): string =>
      new Hasher().update(b.plates.plateOf).update(b.elevation).digest();
    expect(digest(build("palimpsest"))).toBe(digest(build("palimpsest")));
    expect(digest(build("a"))).not.toBe(digest(build("b")));
  });

  it("keeps neighbouring land cells smooth (tiny)", () => {
    // First version: 3030 m; second: 2429 m; v3: 2017 m; current: 2193 m. Threshold: 1.5 x current.
    // On tiny this no longer separates the first version from the current one; the standard test is the strong one.
    expect(landStepP99(built("palimpsest"))).toBeLessThan(3290);
  });

  it("keeps neighbouring land cells smooth (standard)", () => {
    // First version: 1417 m; second: 592 m; v3: 278 m; current: 311 m. Threshold: 1.5 x current.
    const seed = "palimpsest";
    const s = resolveSettings({ seed, size: "standard" });
    const streams = createStreams(seed);
    const mesh = createFlatMesh(SIZE_TABLE.standard, streams("mesh"));
    const plates = assignPlates(mesh, s, streams("plates"));
    const elevation = computeElevation(mesh, plates, s, streams("elevation"));
    expect(landStepP99({ s, mesh, plates, elevation })).toBeLessThan(467);
  });

  it("matches the frozen digest for the tiny palimpsest world", () => {
    const b = build("palimpsest");
    const d = new Hasher().update(b.elevation).digest();
    expect(d).toBe("cfd42a6dfb0c01c4a4d4a7f3c30cd93b");
  });
});
