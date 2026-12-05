import { describe, expect, it } from "vitest";
import { Hasher } from "../../src/hash";
import { createFlatMesh } from "../../src/geometry/flat-mesh";
import type { Mesh } from "../../src/geometry/mesh";
import { createStreams } from "../../src/rng/streams";
import { assignPlates } from "../../src/terrain/plates";
import type { PlateMap } from "../../src/terrain/plates";
import { computeElevation } from "../../src/terrain/elevation";
import { SIZE_TABLE, resolveSettings } from "../../src/world/settings";
import type { ResolvedSettings, WorldSize } from "../../src/world/settings";
import { tinyMesh } from "../fixtures/synthetic";

interface Built {
  s: ResolvedSettings;
  mesh: Mesh;
  plates: PlateMap;
  elevation: Float32Array;
}

function build(seed: string, size: WorldSize = "tiny"): Built {
  const s = resolveSettings({ seed, size });
  const streams = createStreams(seed);
  const mesh = createFlatMesh(SIZE_TABLE[size], streams("mesh"));
  const plates = assignPlates(mesh, s, streams("plates"));
  const elevation = computeElevation(mesh, plates, s, streams("elevation"));
  return { s, mesh, plates, elevation };
}

const cache = new Map<string, Built>();
function built(seed: string, size: WorldSize = "tiny"): Built {
  const key = `${size}/${seed}`;
  let b = cache.get(key);
  if (!b) {
    b = build(seed, size);
    cache.set(key, b);
  }
  return b;
}

/** One map side: its length, a cell's distance to it and a cell's coordinate along it, km. */
interface Side {
  length: number;
  dist: (c: number) => number;
  along: (c: number) => number;
}

function mapSides(mesh: Mesh): Side[] {
  return [
    { length: mesh.height, dist: (c) => mesh.x[c]!, along: (c) => mesh.y[c]! },
    { length: mesh.height, dist: (c) => mesh.width - mesh.x[c]!, along: (c) => mesh.y[c]! },
    { length: mesh.width, dist: (c) => mesh.y[c]!, along: (c) => mesh.x[c]! },
    { length: mesh.width, dist: (c) => mesh.height - mesh.y[c]!, along: (c) => mesh.x[c]! },
  ];
}

/**
 * Longest stretch of coast that keeps a constant distance to a map side, km: coast cells within
 * 0.25 min(width, height) of a side, binned by that distance in bins 2 spacing wide, their positions
 * along the side merged into runs with gaps of at most 2 spacing.
 */
function frameHugging(b: Built): number {
  const { mesh, elevation, s } = b;
  const band = 0.25 * Math.min(mesh.width, mesh.height);
  const step = 2 * s.spacing;
  const coast: number[] = [];
  for (let c = 0; c < mesh.cellCount; c++) {
    if (elevation[c]! < 0) continue;
    for (let k = mesh.neighborStart[c]!; k < mesh.neighborStart[c + 1]!; k++) {
      if (elevation[mesh.neighborList[k]!]! < 0) {
        coast.push(c);
        break;
      }
    }
  }
  let longest = 0;
  for (const side of mapSides(mesh)) {
    const bins = new Map<number, number[]>();
    for (const c of coast) {
      const d = side.dist(c);
      if (d > band) continue;
      const key = Math.floor(d / step);
      const list = bins.get(key) ?? [];
      list.push(side.along(c));
      bins.set(key, list);
    }
    for (const list of bins.values()) {
      list.sort((p, q) => p - q);
      let start = list[0]!;
      for (let i = 1; i <= list.length; i++) {
        if (i === list.length || list[i]! - list[i - 1]! > step) {
          longest = Math.max(longest, list[i - 1]! - start);
          if (i < list.length) start = list[i]!;
        }
      }
    }
  }
  return longest;
}

/**
 * Longest stretch of a map side along which the land closest to that side stays within a strip
 * `strip` km wide, km: the side is cut into columns 2 spacing wide; a column counts if it has land
 * within 0.25 min(width, height) of the side. Catches coasts that run along the edge at a distance
 * that wanders a little, which the binned measure above splits into short runs.
 */
function frameStrip(b: Built, strip: number): number {
  const { mesh, elevation, s } = b;
  const band = 0.25 * Math.min(mesh.width, mesh.height);
  const step = 2 * s.spacing;
  let longest = 0;
  for (const side of mapSides(mesh)) {
    const columns = Math.ceil(side.length / step);
    const outer = new Float64Array(columns).fill(Infinity);
    for (let c = 0; c < mesh.cellCount; c++) {
      if (elevation[c]! < 0) continue;
      const d = side.dist(c);
      if (d > band) continue;
      const k = Math.min(columns - 1, Math.floor(side.along(c) / step));
      outer[k] = Math.min(outer[k]!, d);
    }
    for (let i = 0; i < columns; i++) {
      if (outer[i] === Infinity) continue;
      let lo = outer[i]!;
      let hi = outer[i]!;
      let j = i + 1;
      while (j < columns && outer[j] !== Infinity) {
        lo = Math.min(lo, outer[j]!);
        hi = Math.max(hi, outer[j]!);
        if (hi - lo > strip) break;
        j++;
      }
      longest = Math.max(longest, (j - i) * step);
    }
  }
  return longest;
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
    expect(landStepP99(built("palimpsest", "standard"))).toBeLessThan(467);
  });

  for (const seed of ["palimpsest", "a"]) {
    it(`keeps coasts off the map frame (standard, seed ${seed})`, () => {
      // Before the open-ocean frame (coasts cut along the edge falloff): binned runs 314 and 258 km,
      // strip runs 1800 and 1710 km; with it: 309 and 223 km, 420 and 600 km.
      const b = built(seed, "standard");
      const hugging = frameHugging(b);
      const strip = frameStrip(b, 100);
      console.info(
        `frame seed ${seed}: binned ${hugging.toFixed(0)} km, strip ${strip.toFixed(0)} km`,
      );
      expect(hugging).toBeLessThan(450);
      expect(strip).toBeLessThan(900);
    });
  }

  it("matches the frozen digest for the tiny palimpsest world", () => {
    const b = build("palimpsest");
    const d = new Hasher().update(b.elevation).digest();
    expect(d).toBe("b8d296871abf31877b9ab5d00c8f73ff");
  });
});
