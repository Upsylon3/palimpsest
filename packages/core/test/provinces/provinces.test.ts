import { beforeAll, describe, expect, it } from "vitest";
import { Biome } from "../../src/biomes/biomes";
import { createStreams } from "../../src/rng/streams";
import { meshFromData } from "../../src/geometry/flat-mesh";
import {
  MAX_SEA_LINK_KM,
  PROVINCE_TARGET_KM2,
  computeProvinces,
  travelCost,
  type ProvinceMap,
} from "../../src/provinces/provinces";
import type { ResolvedSettings } from "../../src/world/settings";
import { generateWorld } from "../../src/world/generate";
import type { World } from "../../src/world/types";
import { worldDigest } from "../../src/world/digest";
import { landTerrain } from "../fixtures/synthetic";

function rowOf(start: Int32Array, list: Int32Array, p: number): number[] {
  return Array.from(list.subarray(start[p]!, start[p + 1]!));
}

/**
 * The area of each land cell's land component: cells joined through land only, never through
 * lake cells. Provinces are seeded and merged per component, so a small component (an island,
 * or land a lake cuts off) may keep a small province even on a large landmass.
 */
function landComponentAreas(world: World): Float64Array {
  const g = world.geography;
  const mesh = meshFromData(g.mesh);
  const out = new Float64Array(mesh.cellCount);
  const seen = new Uint8Array(mesh.cellCount);
  for (let start = 0; start < mesh.cellCount; start++) {
    if (g.isLand[start] !== 1 || seen[start] === 1) continue;
    const cells = [start];
    seen[start] = 1;
    let area = 0;
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i]!;
      area += mesh.area[c]!;
      for (let k = mesh.neighborStart[c]!; k < mesh.neighborStart[c + 1]!; k++) {
        const v = mesh.neighborList[k]!;
        if (g.isLand[v] === 1 && seen[v] === 0) {
          seen[v] = 1;
          cells.push(v);
        }
      }
    }
    for (const c of cells) out[c] = area;
  }
  return out;
}

/** Checks the structure every ProvinceMap must have, whatever the world. */
function checkStructure(world: World): void {
  const g = world.geography;
  const mesh = meshFromData(g.mesh);
  const pm = world.provinces;
  const total = pm.provinces.length;
  const seenLandmass = new Set<number>();

  for (let c = 0; c < mesh.cellCount; c++) {
    if (g.isLand[c] === 1) expect(pm.provinceOf[c]!).toBeGreaterThanOrEqual(0);
    else expect(pm.provinceOf[c]).toBe(-1);
  }
  pm.provinces.forEach((p, i) => {
    expect(p.id).toBe(i);
    expect(p.cells.length).toBeGreaterThan(0);
    expect(p.cells).toContain(p.seat);
    for (let k = 0; k < p.cells.length; k++) {
      if (k > 0) expect(p.cells[k]!).toBeGreaterThan(p.cells[k - 1]!);
      expect(pm.provinceOf[p.cells[k]!]).toBe(i);
      expect(g.landmassOf[p.cells[k]!]).toBe(p.landmass);
    }
    if (i > 0) expect(p.seat).toBeGreaterThan(pm.provinces[i - 1]!.seat);
    seenLandmass.add(p.landmass);
    // Contiguity: BFS inside the province reaches every cell.
    const seen = new Set<number>([p.seat]);
    const queue = [p.seat];
    while (queue.length > 0) {
      const c = queue.pop()!;
      for (let k = mesh.neighborStart[c]!; k < mesh.neighborStart[c + 1]!; k++) {
        const nb = mesh.neighborList[k]!;
        if (pm.provinceOf[nb] === i && !seen.has(nb)) {
          seen.add(nb);
          queue.push(nb);
        }
      }
    }
    expect(seen.size).toBe(p.cells.length);
  });
  for (const lm of g.landmasses) if (lm.cellCount > 0) expect(seenLandmass.has(lm.id)).toBe(true);

  const max = MAX_SEA_LINK_KM[world.settings.size];
  for (let p = 0; p < total; p++) {
    const adj = rowOf(pm.adjacencyStart, pm.adjacency, p);
    const sea = rowOf(pm.seaLinkStart, pm.seaLinks, p);
    for (const list of [adj, sea]) {
      expect(list).toEqual([...list].sort((a, b) => a - b));
      expect(new Set(list).size).toBe(list.length);
      expect(list).not.toContain(p);
    }
    adj.forEach((q, k) => {
      const i = pm.adjacencyStart[p]! + k;
      expect(pm.borderKm[i]!).toBeGreaterThan(0);
      const j = rowOf(pm.adjacencyStart, pm.adjacency, q).indexOf(p);
      expect(j).toBeGreaterThanOrEqual(0);
      expect(pm.borderKm[pm.adjacencyStart[q]! + j]).toBe(pm.borderKm[i]);
      expect(pm.provinces[q]!.landmass).toBe(pm.provinces[p]!.landmass);
    });
    sea.forEach((q, k) => {
      const i = pm.seaLinkStart[p]! + k;
      expect(pm.seaKm[i]!).toBeGreaterThan(0);
      expect(pm.seaKm[i]!).toBeLessThanOrEqual(max);
      expect(pm.provinces[p]!.coastal).toBe(true);
      const j = rowOf(pm.seaLinkStart, pm.seaLinks, q).indexOf(p);
      expect(j).toBeGreaterThanOrEqual(0);
      expect(pm.seaKm[pm.seaLinkStart[q]! + j]).toBe(pm.seaKm[i]);
    });
  }
}

describe("travelCost", () => {
  const { g } = landTerrain({ biome: Biome.TemperateForest, elevation: () => 1000 });
  it("is km times the mean of t(from) and t(to), t = 1 + elevation / 1000", () => {
    expect(travelCost(g, 100, 101, 40)).toBeCloseTo(40 * 2, 9);
  });
  it("adds 3 in Alpine and 1 in Wetland before the river factor", () => {
    const alpine = landTerrain({ biome: Biome.Alpine, elevation: () => 500 }).g;
    expect(travelCost(alpine, 100, 101, 10)).toBeCloseTo(10 * (1.5 + 3), 9);
    const wet = landTerrain({ biome: Biome.Wetland, elevation: () => 0 }).g;
    expect(travelCost(wet, 100, 101, 10)).toBeCloseTo(10 * 2, 9);
  });
  it("multiplies the sum by 0.7 on a river cell, and treats negative elevation as 0", () => {
    const river = landTerrain({
      biome: Biome.Wetland,
      elevation: () => 1000,
      discharge: (c) => (c === 100 ? 30 : 0),
    }).g;
    // t(100) = (1 + 1 + 1) * 0.7, t(101) = 3.
    expect(travelCost(river, 100, 101, 10)).toBeCloseTo((10 * (2.1 + 3)) / 2, 9);
    const sea = landTerrain({ elevation: () => -500 }).g;
    expect(travelCost(sea, 100, 101, 10)).toBeCloseTo(10, 9);
  });
  it("is symmetric", () => {
    expect(travelCost(g, 7, 8, 33)).toBe(travelCost(g, 8, 7, 33));
  });
});

describe("computeProvinces on constructed terrain", () => {
  it("covers flat land with several provinces and leaves water at -1", () => {
    const { mesh, g } = landTerrain({ biome: Biome.TemperateGrassland });
    const n = mesh.cellCount;
    const land = {
      fertility: new Float32Array(n),
      capacity: new Float32Array(n).fill(1),
      resources: new Uint8Array(n),
      siteQuality: new Float32Array(n).fill(1),
    };
    let area = 0;
    let cells = 0;
    for (let c = 0; c < n; c++) {
      if (g.isLand[c] === 1) {
        g.landmassOf[c] = 0;
        area += mesh.area[c]!;
        cells++;
      } else {
        g.waterBodyOf[c] = 0;
      }
    }
    g.landmasses.push({ id: 0, cellCount: cells, areaKm2: area, kind: "island" });
    g.waterBodies.push({ id: 0, kind: "ocean", areaKm2: 1 });
    const s = { size: "tiny" } as ResolvedSettings;
    const pm = computeProvinces(mesh, g, land, s, createStreams("p")("provinces"));
    for (let c = 0; c < n; c++) expect(pm.provinceOf[c] === -1).toBe(g.isLand[c] !== 1);
    expect(pm.provinces.length).toBe(Math.max(1, Math.round(area / PROVINCE_TARGET_KM2.tiny)));
    expect(pm.provinces.reduce((sum, p) => sum + p.areaKm2, 0)).toBeCloseTo(area, 3);
    expect(pm.provinces.some((p) => p.coastal)).toBe(true);
  });
});

describe("computeProvinces when a lake splits a landmass", () => {
  it("gives every land cell of both land components a province", () => {
    const { mesh, g } = landTerrain({ biome: Biome.TemperateGrassland });
    const n = mesh.cellCount;
    let area = 0;
    let cells = 0;
    for (let c = 0; c < n; c++) {
      // A lake band across the whole map from x = 1500 to 1560 km.
      if (g.isLand[c] === 1 && mesh.x[c]! >= 1500 && mesh.x[c]! < 1560) {
        g.isLand[c] = 0;
        g.waterBodyOf[c] = 1;
      } else if (g.isLand[c] === 1) {
        g.landmassOf[c] = 0;
        area += mesh.area[c]!;
        cells++;
      } else {
        g.waterBodyOf[c] = 0;
      }
    }
    g.landmasses.push({ id: 0, cellCount: cells, areaKm2: area, kind: "island" });
    g.waterBodies.push({ id: 0, kind: "ocean", areaKm2: 1 });
    g.waterBodies.push({ id: 1, kind: "lake", areaKm2: 1 });
    // The small east strip is the worst site, so a per-landmass seeding would never reach it.
    const siteQuality = new Float32Array(n);
    for (let c = 0; c < n; c++) siteQuality[c] = mesh.x[c]! < 1500 ? 1 : 0.1;
    const land = {
      fertility: new Float32Array(n),
      capacity: new Float32Array(n).fill(1),
      resources: new Uint8Array(n),
      siteQuality,
    };
    const pm = computeProvinces(
      mesh,
      g,
      land,
      { size: "tiny" } as ResolvedSettings,
      createStreams("p")("provinces"),
    );
    let west = 0;
    let east = 0;
    for (let c = 0; c < n; c++) {
      expect(pm.provinceOf[c] === -1).toBe(g.isLand[c] !== 1);
      if (g.isLand[c] === 1 && mesh.x[c]! < 1500) west++;
      else if (g.isLand[c] === 1) east++;
    }
    expect(west).toBeGreaterThan(0);
    expect(east).toBeGreaterThan(0);
    const sides = new Set(pm.provinces.map((p) => mesh.x[p.seat]! < 1500));
    expect(sides.size).toBe(2);
  });
});

describe("province structure over many worlds", () => {
  it("holds for 30 tiny inv-* seeds and standard det-0 and det-2", () => {
    for (let i = 0; i < 30; i++) {
      checkStructure(generateWorld({ seed: `inv-${i}`, size: "tiny" }));
    }
    for (const seed of ["det-0", "det-2"]) {
      checkStructure(generateWorld({ seed, size: "standard" }));
    }
  }, 120_000);
});

describe("computeProvinces on tiny 'palimpsest-golden'", () => {
  let world: World;
  beforeAll(() => {
    world = generateWorld({ seed: "palimpsest-golden", size: "tiny" });
  }, 60_000);

  it("has the structure of a province map", () => checkStructure(world));

  it("is deterministic and has plain data", () => {
    const again = computeProvinces(
      meshFromData(world.geography.mesh),
      world.geography,
      world.land,
      world.settings,
      createStreams(world.settings.seed)("provinces"),
    );
    expect(again).toEqual(world.provinces);
    expect(structuredClone(world.provinces)).toEqual(world.provinces);
  });

  it("is part of the world digest", () => {
    const before = worldDigest(world);
    const changed = {
      ...world,
      provinces: { ...world.provinces, seaKm: world.provinces.seaKm.map((v) => v + 1) },
    };
    if (world.provinces.seaKm.length > 0) expect(worldDigest(changed)).not.toBe(before);
    const moved = {
      ...world,
      provinces: { ...world.provinces, provinceOf: world.provinces.provinceOf.map((v) => v) },
    };
    moved.provinces.provinceOf[world.provinces.provinces[0]!.seat] = 5;
    expect(worldDigest(moved)).not.toBe(before);
  });
});

describe("computeProvinces on standard 'palimpsest'", () => {
  let world: World;
  let pm: ProvinceMap;
  beforeAll(() => {
    world = generateWorld({ seed: "palimpsest", size: "standard" });
    pm = world.provinces;
  }, 120_000);

  it("has the structure of a province map", () => checkStructure(world), 60_000);

  it("has a median area of 0.5 to 1.6 times the target", () => {
    const areas = pm.provinces.map((p) => p.areaKm2).sort((a, b) => a - b);
    const median = areas[areas.length >> 1]!;
    const target = PROVINCE_TARGET_KM2.standard;
    expect(median).toBeGreaterThanOrEqual(0.5 * target);
    expect(median).toBeLessThanOrEqual(1.6 * target);
  });

  it("has no province below a quarter of the target unless its land component is", () => {
    const area = landComponentAreas(world);
    for (const p of pm.provinces) {
      if (p.areaKm2 >= 0.25 * PROVINCE_TARGET_KM2.standard) continue;
      expect(area[p.seat]!, `province ${p.id}`).toBeLessThan(0.25 * PROVINCE_TARGET_KM2.standard);
    }
  });

  it("gives every island within 200 km of open sea from another landmass a sea link", () => {
    const g = world.geography;
    const mesh = meshFromData(g.mesh);
    const isSea = (c: number) =>
      g.isLand[c] !== 1 && g.waterBodies[g.waterBodyOf[c]!]?.kind !== "lake";
    const coastal = (c: number) => {
      for (let k = mesh.neighborStart[c]!; k < mesh.neighborStart[c + 1]!; k++) {
        if (isSea(mesh.neighborList[k]!)) return true;
      }
      return false;
    };
    // Cells of each landmass that touch the sea.
    const shore = g.landmasses.map(() => [] as number[]);
    for (let c = 0; c < mesh.cellCount; c++) {
      if (g.isLand[c] === 1 && coastal(c)) shore[g.landmassOf[c]!]!.push(c);
    }
    const open = (a: number, b: number): boolean => {
      const d = mesh.distance(a, b);
      for (let t = 0.05; t < 1; t += 0.05) {
        const c = mesh.cellAt(
          mesh.x[a]! + (mesh.x[b]! - mesh.x[a]!) * t,
          mesh.y[a]! + (mesh.y[b]! - mesh.y[a]!) * t,
        );
        if (c !== a && c !== b && !isSea(c)) return false;
      }
      return d > 0;
    };
    let checked = 0;
    for (const lm of g.landmasses) {
      if (lm.kind !== "island") continue;
      let near = false;
      for (const a of shore[lm.id]!) {
        for (const other of g.landmasses) {
          if (other.id === lm.id) continue;
          for (const b of shore[other.id]!) {
            if (mesh.distance(a, b) <= 200 && open(a, b)) near = true;
          }
        }
        if (near) break;
      }
      if (!near) continue;
      checked++;
      const linked = pm.provinces.some(
        (p) => p.landmass === lm.id && pm.seaLinkStart[p.id + 1]! > pm.seaLinkStart[p.id]!,
      );
      expect(linked, `island ${lm.id}`).toBe(true);
    }
    expect(checked).toBeGreaterThan(0);
  });

  it("is deterministic", () => {
    const mesh = meshFromData(world.geography.mesh);
    const rng = () => createStreams(world.settings.seed)("provinces");
    const t0 = performance.now();
    const again = computeProvinces(mesh, world.geography, world.land, world.settings, rng());
    const ms = performance.now() - t0;
    // Timed only in the slow suite (HISTORY_SLOW=1).
    if (process.env.HISTORY_SLOW === "1") expect(ms).toBeLessThan(3000);
    expect(again).toEqual(pm);
  });
});
