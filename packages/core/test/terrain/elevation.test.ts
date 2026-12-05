import { describe, expect, it } from "vitest";
import { Hasher } from "../../src/hash";
import { createFlatMesh } from "../../src/geometry/flat-mesh";
import type { Mesh } from "../../src/geometry/mesh";
import { createStreams } from "../../src/rng/streams";
import { CRUST_LAND_SHARE, assignPlates } from "../../src/terrain/plates";
import type { PlateMap } from "../../src/terrain/plates";
import { computeElevation } from "../../src/terrain/elevation";
import { knownWorld } from "../../src/terrain/known-world";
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

/**
 * Standard worlds the aggregate tests average over. Single-seed bounds move by 20% or more with any
 * change in the plate or elevation streams, so the tests below bound means over these four.
 */
const STANDARD_SEEDS = ["palimpsest", "a", "c", "e"];

function mean(values: number[]): number {
  return values.reduce((sum, v) => sum + v, 0) / values.length;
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
 * Longest stretch of a map side along which the land closest to that side stays within a strip
 * `strip` km wide, km: the side is cut into columns 2 spacing wide; a column counts if it has land
 * within 0.25 min(width, height) of the side. Catches coasts that run along the edge at a distance
 * that wanders a little.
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

/** Land area in shares of the known world's area (landFraction counts the known world). */
function landShare(b: Built): number {
  let land = 0;
  for (let c = 0; c < b.mesh.cellCount; c++) {
    if (b.elevation[c]! >= 0) land += b.mesh.area[c]!;
  }
  return land / knownWorld(b.mesh, b.s).area;
}

/** Area of the convex hull of the points (xs[i], ys[i]) (monotone chain). */
function hullArea(xs: number[], ys: number[]): number {
  const idx = xs.map((_, i) => i).sort((a, b) => xs[a]! - xs[b]! || ys[a]! - ys[b]!);
  const cross = (o: number, a: number, b: number): number =>
    (xs[a]! - xs[o]!) * (ys[b]! - ys[o]!) - (ys[a]! - ys[o]!) * (xs[b]! - xs[o]!);
  const half = (order: number[]): number[] => {
    const out: number[] = [];
    for (const p of order) {
      while (out.length >= 2 && cross(out[out.length - 2]!, out[out.length - 1]!, p) <= 0) {
        out.pop();
      }
      out.push(p);
    }
    return out.slice(0, -1);
  };
  const hull = half(idx).concat(half([...idx].reverse()));
  let a = 0;
  for (let i = 0; i < hull.length; i++) {
    const p = hull[i]!;
    const q = hull[(i + 1) % hull.length]!;
    a += xs[p]! * ys[q]! - xs[q]! * ys[p]!;
  }
  return Math.abs(a) / 2;
}

/**
 * Solidity (area over convex-hull area, from the cells' polygons) of each landmass of at least 2%
 * of the land, largest landmass first.
 */
function solidities(b: Built): number[] {
  const { mesh, elevation } = b;
  const masses = components(mesh, (c) => elevation[c]! >= 0).map((cells) => {
    let area = 0;
    for (const c of cells) area += mesh.area[c]!;
    return { cells, area };
  });
  let land = 0;
  for (const m of masses) land += m.area;
  return masses
    .filter((m) => m.area >= 0.02 * land)
    .sort((p, q) => q.area - p.area)
    .map((m) => {
      const xs: number[] = [];
      const ys: number[] = [];
      for (const c of m.cells) {
        for (let k = mesh.polygonStart[c]!; k < mesh.polygonStart[c + 1]!; k++) {
          xs.push(mesh.polygonX[k]!);
          ys.push(mesh.polygonY[k]!);
        }
      }
      return m.area / hullArea(xs, ys);
    });
}

/**
 * Share of the land farther than `km` from continental crust (cells of continental plates): land
 * raised from the ocean floor.
 */
function oceanicLandShare(b: Built, km: number): number {
  const { mesh, plates, elevation } = b;
  const dist = new Float64Array(mesh.cellCount).fill(Infinity);
  const queue: number[] = [];
  for (let c = 0; c < mesh.cellCount; c++) {
    if (plates.plates[plates.plateOf[c]!]!.continental) {
      dist[c] = 0;
      queue.push(c);
    }
  }
  for (let i = 0; i < queue.length; i++) {
    const c = queue[i]!;
    for (let k = mesh.neighborStart[c]!; k < mesh.neighborStart[c + 1]!; k++) {
      const nb = mesh.neighborList[k]!;
      const d = dist[c]! + mesh.distance(c, nb);
      if (d < dist[nb]! && d <= km + 1) {
        dist[nb] = d;
        queue.push(nb);
      }
    }
  }
  let land = 0;
  let far = 0;
  for (let c = 0; c < mesh.cellCount; c++) {
    if (elevation[c]! < 0) continue;
    land += mesh.area[c]!;
    if (dist[c]! > km) far += mesh.area[c]!;
  }
  return far / land;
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

/** Connected sets of cells where `inSet` holds, each listed from its lowest cell index. */
function components(mesh: Mesh, inSet: (c: number) => boolean): number[][] {
  const seen = new Uint8Array(mesh.cellCount);
  const out: number[][] = [];
  for (let start = 0; start < mesh.cellCount; start++) {
    if (seen[start] === 1 || !inSet(start)) continue;
    const comp = [start];
    seen[start] = 1;
    for (let i = 0; i < comp.length; i++) {
      const c = comp[i]!;
      for (let k = mesh.neighborStart[c]!; k < mesh.neighborStart[c + 1]!; k++) {
        const nb = mesh.neighborList[k]!;
        if (seen[nb] === 0 && inSet(nb)) {
          seen[nb] = 1;
          comp.push(nb);
        }
      }
    }
    out.push(comp);
  }
  return out;
}

/**
 * Elongation of each mountain region (connected land at or above 0.35 maxPeak, at least 15 cells):
 * the square root of the ratio of the principal variances of its area-weighted cell positions.
 * Sorted ascending.
 */
function rangeElongations(b: Built): number[] {
  const { mesh, elevation, s } = b;
  const threshold = 0.35 * s.maxPeak;
  const out: number[] = [];
  for (const region of components(mesh, (c) => elevation[c]! >= threshold)) {
    if (region.length < 15) continue;
    let area = 0;
    let mx = 0;
    let my = 0;
    for (const c of region) {
      area += mesh.area[c]!;
      mx += mesh.area[c]! * mesh.x[c]!;
      my += mesh.area[c]! * mesh.y[c]!;
    }
    mx /= area;
    my /= area;
    let sxx = 0;
    let syy = 0;
    let sxy = 0;
    for (const c of region) {
      const dx = mesh.x[c]! - mx;
      const dy = mesh.y[c]! - my;
      sxx += mesh.area[c]! * dx * dx;
      syy += mesh.area[c]! * dy * dy;
      sxy += mesh.area[c]! * dx * dy;
    }
    const mean = (sxx + syy) / 2;
    const half = (sxx - syy) / 2;
    const spread = Math.sqrt(half * half + sxy * sxy);
    out.push(Math.sqrt((mean + spread) / Math.max(1e-9, mean - spread)));
  }
  return out.sort((p, q) => p - q);
}

function median(sorted: number[]): number {
  const m = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[m]! : (sorted[m - 1]! + sorted[m]!) / 2;
}

describe("elevation", () => {
  for (const seed of ["a", "b", "c"]) {
    it(`keeps land within 0.015 of landFraction of the known world (tiny, seed ${seed})`, () => {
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

  it("grows contiguous plates, plateCount of them, with the continental crust the land needs", () => {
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
      // Continental crust in the known world, in shares of its area. Until the known world was
      // shared (terrain/known-world.ts), plates.ts approximated it by a rounded rectangle and
      // landFraction counted the whole map. Now the layout of separate continents comes within
      // TOLERANCE (a quarter) of landFraction / CRUST_LAND_SHARE when it can, and elevation moves
      // the crust border (CRUST_SHIFT) to make up the rest.
      const world = knownWorld(mesh, s);
      let cont = 0;
      for (let c = 0; c < mesh.cellCount; c++) {
        if (world.inKnown[c] === 1 && plates.plates[plates.plateOf[c]!]!.continental) {
          cont += mesh.area[c]!;
        }
      }
      const target = s.landFraction / CRUST_LAND_SHARE;
      console.info(
        `known continental share seed ${seed}: ${(cont / world.area).toFixed(4)} (target ${target.toFixed(4)})`,
      );
      expect(Math.abs(cont / world.area - target)).toBeLessThanOrEqual(0.25 * target);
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
    // First version: 3030 m; second: 2429 m; v3: 2017 m; v4: 2193 m; narrow ranges and inland
    // relief: 2527 m. Threshold: 1.5 x v4.
    // On tiny this no longer separates the first version from the current one; the standard test is the strong one.
    expect(landStepP99(built("palimpsest"))).toBeLessThan(3290);
  });

  it("keeps neighbouring land cells smooth (standard)", () => {
    // Mean over standard palimpsest, a, c and e of the 99th percentile of the land step. First
    // version (palimpsest): 1417 m; second: 592 m; v3: 278 m; v4: 311 m; narrow ranges and inland
    // relief: 443 m; land from continental crust: 493 m; land over the known world in a few
    // continents from bent plates: 561 m (499, 600, 645 and 501 m). One seed moves by 20% with any
    // change in the streams; the mean has 16% headroom. Without the uplift blur (UPLIFT_BLUR_KM 0)
    // it is 855 m, with a quarter of it 688 m.
    const steps = STANDARD_SEEDS.map((seed) => landStepP99(built(seed, "standard")));
    console.info(
      `land step p99 (${STANDARD_SEEDS.join(", ")}): ${steps.map((v) => v.toFixed(0)).join(" ")}`,
    );
    expect(mean(steps)).toBeLessThan(650);
  });

  for (const seed of ["palimpsest", "a"]) {
    it(`keeps coasts off the map frame (standard, seed ${seed})`, () => {
      // Longest stretch of a map side along which the land closest to it stays within a 100 km
      // strip. Before the open-ocean frame (coasts cut along the edge falloff): 1800 and 1710 km;
      // with it: 420 and 600 km; with a broad frame noise and no pockets: 390 and 780 km; land from
      // continental crust: 600 and 750 km; land over the known world in a few continents from bent
      // plates: 600 and 450 km. The bound is 1.3 x the largest of the last two.
      const strip = frameStrip(built(seed, "standard"), 100);
      console.info(`frame seed ${seed}: strip ${strip.toFixed(0)} km`);
      expect(strip).toBeLessThan(780);
    });
  }

  it("raises elongated mountain ranges (standard)", () => {
    // Elongation of the mountain regions of standard palimpsest, a, c and e: the median of each
    // world, and the largest region of each. Before the crest-and-belt profile (round massifs):
    // medians 1.29, 2.31, 2.00 and 2.11 (mean 1.93), largest 1.40, 4.19, 2.00 and 2.39 (mean 2.50);
    // now: medians 2.37, 2.74, 1.80 and 2.03 (mean 2.23), largest 3.19, 3.08, 3.40 and 3.56 (mean
    // 3.31, none below 3.08). Only the largest regions separate the two states well.
    const worlds = STANDARD_SEEDS.map((seed) => rangeElongations(built(seed, "standard")));
    const medians = worlds.map((e) => median(e));
    const largest = worlds.map((e) => e[e.length - 1]!);
    console.info(
      `ranges: medians ${medians.map((v) => v.toFixed(2)).join(" ")}, largest ${largest.map((v) => v.toFixed(2)).join(" ")}`,
    );
    expect(mean(medians)).toBeGreaterThan(1.9);
    expect(mean(largest)).toBeGreaterThan(2.8);
    expect(Math.min(...largest)).toBeGreaterThan(2.2);
    for (const e of worlds) expect(e.length).toBeGreaterThanOrEqual(2);
  });

  it("keeps land on continental crust (standard)", () => {
    // Share of the land farther than 180 km from continental crust, standard palimpsest, a, c and
    // e. Before land was built from continental crust: 19.6%, 8.1%, 2.6% and 7.2% (mean 9.4%),
    // much of it noise-made archipelagos on the ocean floor; after: 0.3%, 0.2%, 0% and 0.3%; with
    // separate continents and island arcs between them: 1.24%, 2.57%, 0.63% and 0.14% (mean
    // 1.15%). The bounds are 2% for the mean and 4% for any one world.
    const shares = STANDARD_SEEDS.map((seed) => oceanicLandShare(built(seed, "standard"), 180));
    console.info(`oceanic land: ${shares.map((v) => (v * 100).toFixed(2)).join("% ")}%`);
    expect(mean(shares)).toBeLessThanOrEqual(0.02);
    expect(Math.max(...shares)).toBeLessThanOrEqual(0.04);
  });

  // The number of continents drawn for these seeds (weights 0.10, 0.35, 0.35, 0.20 for 1 to 4).
  for (const [seed, k] of [
    ["c", 3],
    ["e", 4],
    ["g", 3],
  ] as const) {
    it(`gathers continental crust into ${k} separate continents (standard, seed ${seed})`, () => {
      // Before: continental plates were picked one by one and touched each other, one continent per
      // world (seeds c, e and g: 1, 1 and 2 groups of adjacent continental plates).
      const { mesh, plates, elevation } = built(seed, "standard");
      const continents = components(mesh, (c) => plates.plates[plates.plateOf[c]!]!.continental);
      expect(continents.length).toBe(k);
      // The sea stays open between them: no landmass reaches the crust of two continents.
      const continentOf = new Int32Array(mesh.cellCount).fill(-1);
      continents.forEach((cells, i) => {
        for (const c of cells) continentOf[c] = i;
      });
      for (const land of components(mesh, (c) => elevation[c]! >= 0)) {
        const reached = new Set<number>();
        for (const c of land) if (continentOf[c]! >= 0) reached.add(continentOf[c]!);
        expect(reached.size).toBeLessThanOrEqual(1);
      }
    });
  }

  it("shapes continents with gulfs and peninsulas, not pillows (standard)", () => {
    // Solidity (area over convex-hull area) of landmasses of at least 2% of the land, standard
    // palimpsest, a, c and e: the largest landmass of each world (mean 0.655: 0.645, 0.624, 0.664
    // and 0.685) and the median of each world (mean 0.678). The bends of the plates and the
    // gulfs did not change this mean much (28cf1a0, one rounded continent per world: 0.644 for both
    // measures), so this test only guards against pillow-shaped worlds returning: with no coast
    // noise, no gulfs and no plate bend the means are 0.793 and 0.812. The bounds follow the
    // ruling: largest landmass at most 0.75, median at most 0.80, as means over four worlds.
    const worlds = STANDARD_SEEDS.map((seed) => solidities(built(seed, "standard")));
    const largest = worlds.map((sol) => sol[0]!);
    const medians = worlds.map((sol) => median([...sol].sort((p, q) => p - q)));
    console.info(
      `solidity: largest ${largest.map((v) => v.toFixed(2)).join(" ")}, medians ${medians.map((v) => v.toFixed(2)).join(" ")}`,
    );
    expect(mean(largest)).toBeLessThanOrEqual(0.75);
    expect(mean(medians)).toBeLessThanOrEqual(0.8);
  });

  it("matches the frozen digest for the tiny palimpsest world", () => {
    const b = build("palimpsest");
    const d = new Hasher().update(b.elevation).digest();
    expect(d).toBe("ad96ee2e3c7ca39f789b97e3929a9735");
  });
});
