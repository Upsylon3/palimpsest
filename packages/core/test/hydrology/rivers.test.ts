import { describe, expect, it } from "vitest";
import { cellLatitudes } from "../../src/climate/latitude";
import { computePrecipitation } from "../../src/climate/precipitation";
import { computeTemperature } from "../../src/climate/temperature";
import { createFlatMesh } from "../../src/geometry/flat-mesh";
import type { FlatMesh } from "../../src/geometry/mesh";
import { computeHydrology, type Hydrology } from "../../src/hydrology/hydrology";
import { createStreams } from "../../src/rng/streams";
import { computeElevation } from "../../src/terrain/elevation";
import { erode } from "../../src/terrain/erosion";
import { assignPlates } from "../../src/terrain/plates";
import { SIZE_TABLE, resolveSettings } from "../../src/world/settings";
import { elevationFrom, tinyMesh } from "../fixtures/synthetic";

const SECONDS_PER_YEAR = 31_557_600;
const BOWL = { x: 1000, y: 500, floor: 60, bowlRadius: 200, crestRadius: 260, crest: 60 };

function seaOf(elevation: Float32Array): Uint8Array {
  const sea = new Uint8Array(elevation.length);
  for (let i = 0; i < sea.length; i++) sea[i] = elevation[i]! < 0 ? 1 : 0;
  return sea;
}

function radius(mesh: FlatMesh, c: number): number {
  return Math.hypot(mesh.x[c]! - BOWL.x, mesh.y[c]! - BOWL.y);
}

/** Sea to the west, a ramp, a 300 m plateau, and a bowl ringed by a triangular crest. */
function bowlTerrain(mesh: FlatMesh): Float32Array {
  return elevationFrom(mesh, (x, y) => {
    if (x < 100) return -50;
    const base = x < 400 ? ((x - 100) / 300) * 300 : 300;
    const r = Math.hypot(x - BOWL.x, y - BOWL.y);
    if (r < BOWL.bowlRadius) {
      return base - BOWL.floor * (1 - (r / BOWL.bowlRadius) * (r / BOWL.bowlRadius));
    }
    if (r < BOWL.crestRadius) {
      const mid = (BOWL.bowlRadius + BOWL.crestRadius) / 2;
      const half = (BOWL.crestRadius - BOWL.bowlRadius) / 2;
      return base + BOWL.crest * (1 - Math.abs(r - mid) / half);
    }
    return base;
  });
}

function uniform(mesh: FlatMesh, v: number): Float32Array {
  return new Float32Array(mesh.cellCount).fill(v);
}

/** The lowest bottleneck (smallest highest-point) of any path from `from` to a cell beyond the crest. */
function spillHeight(mesh: FlatMesh, elevation: Float32Array, from: number): number {
  const n = mesh.cellCount;
  const best = new Float64Array(n).fill(Infinity);
  const done = new Uint8Array(n);
  best[from] = elevation[from]!;
  for (;;) {
    let c = -1;
    for (let i = 0; i < n; i++) if (done[i] === 0 && (c < 0 || best[i]! < best[c]!)) c = i;
    if (c < 0) throw new Error("no escape");
    if (radius(mesh, c) > BOWL.crestRadius) return best[c]!;
    done[c] = 1;
    for (let k = mesh.neighborStart[c]!; k < mesh.neighborStart[c + 1]!; k++) {
      const nb = mesh.neighborList[k]!;
      best[nb] = Math.min(best[nb]!, Math.max(best[c]!, elevation[nb]!));
    }
  }
}

function deepestBowlCell(mesh: FlatMesh, elevation: Float32Array): number {
  let best = -1;
  for (let c = 0; c < mesh.cellCount; c++) {
    if (radius(mesh, c) < BOWL.bowlRadius && (best < 0 || elevation[c]! < elevation[best]!))
      best = c;
  }
  return best;
}

function evaporationFlow(mesh: FlatMesh, temperature: Float32Array, cells: Int32Array): number {
  let areaSum = 0;
  let tSum = 0;
  for (const c of cells) {
    areaSum += mesh.area[c]!;
    tSum += mesh.area[c]! * temperature[c]!;
  }
  const mm = Math.min(2500, Math.max(200, 400 + 60 * (tSum / areaSum)));
  return (mm * areaSum * 1000) / SECONDS_PER_YEAR;
}

function runoffFlow(mesh: FlatMesh, c: number, p: number, t: number): number {
  const et = Math.min(1200, Math.max(0, 300 + 25 * t));
  return (Math.max(0, p - et) * mesh.area[c]! * 1000) / SECONDS_PER_YEAR;
}

/** Checks Σ q over land = flow into the sea + lake losses + discharge at dry-basin sinks. */
function expectConserved(
  mesh: FlatMesh,
  h: Hydrology,
  sea: Uint8Array,
  precipitation: Float32Array,
  temperature: Float32Array,
): void {
  let runoff = 0;
  let toSea = 0;
  for (let c = 0; c < mesh.cellCount; c++) {
    if (sea[c] === 1) continue;
    runoff += runoffFlow(mesh, c, precipitation[c]!, temperature[c]!);
    const d = h.downhill[c]!;
    if (h.lakeOf[c]! < 0 && d >= 0 && sea[d] === 1) toSea += h.discharge[c]!;
  }
  let lakeLoss = 0;
  for (const lake of h.lakes) {
    lakeLoss += lake.inflow - lake.outflow;
    if (lake.outlet >= 0 && sea[lake.outlet] === 1) toSea += lake.outflow;
  }
  let basins = 0;
  for (const b of h.dryBasins) basins += h.discharge[b]!;
  expect(Math.abs(toSea + lakeLoss + basins - runoff) / runoff).toBeLessThan(1e-6);
}

interface World {
  mesh: FlatMesh;
  elevation: Float32Array;
  precipitation: Float32Array;
  temperature: Float32Array;
  sea: Uint8Array;
  h: Hydrology;
}

function realWorld(seed: string): World {
  const s = resolveSettings({ seed, size: "tiny" });
  const streams = createStreams(seed);
  const mesh = createFlatMesh(SIZE_TABLE.tiny, streams("mesh"));
  const plates = assignPlates(mesh, s, streams("plates"));
  const elevation = erode(mesh, computeElevation(mesh, plates, s, streams("elevation")), s);
  const latitude = cellLatitudes(mesh, s);
  const temperature = computeTemperature(mesh, elevation, latitude);
  const precipitation = computePrecipitation(
    mesh,
    elevation,
    latitude,
    temperature,
    streams("climate"),
  );
  const sea = seaOf(elevation);
  const h = computeHydrology(mesh, elevation, precipitation, temperature, sea);
  return { mesh, elevation, precipitation, temperature, sea, h };
}

const WORLDS = new Map<string, World>();
function world(seed: string): World {
  let w = WORLDS.get(seed);
  if (w === undefined) {
    w = realWorld(seed);
    WORLDS.set(seed, w);
  }
  return w;
}

function expectRiverStructure(w: World): void {
  const { h, sea } = w;
  const covered = new Uint8Array(w.mesh.cellCount);
  for (const river of h.rivers) {
    expect(river.id).toBe(h.rivers.indexOf(river));
    const cells = river.cells;
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i]!;
      expect(sea[c]).toBe(0);
      expect(h.lakeOf[c]).toBe(-1);
      if (i + 1 < cells.length) expect(cells[i + 1]).toBe(h.downhill[c]);
      if (i + 1 < cells.length)
        expect(h.discharge[cells[i + 1]!]!).toBeGreaterThanOrEqual(h.discharge[c]!);
      if (i + 1 < cells.length || river.endsIn !== "river") covered[c] = covered[c]! + 1;
    }
    const last = cells[cells.length - 1]!;
    if (river.endsIn === "sea") {
      expect(sea[h.downhill[last]!]).toBe(1);
      expect(river.joins).toBe(-1);
      expect(river.dischargeAtEnd).toBe(h.discharge[last]);
    } else if (river.endsIn === "lake") {
      expect(h.lakeOf[h.downhill[last]!]!).toBeGreaterThanOrEqual(0);
      expect(river.joins).toBe(-1);
      expect(river.dischargeAtEnd).toBe(h.discharge[last]);
    } else if (river.endsIn === "basin") {
      expect(h.dryBasins).toContain(last);
      expect(river.joins).toBe(-1);
      expect(river.dischargeAtEnd).toBe(h.discharge[last]);
    } else {
      expect(river.joins).toBeGreaterThanOrEqual(0);
      expect(river.joins).not.toBe(river.id);
      const stem = h.rivers[river.joins]!;
      expect(Array.from(stem.cells)).toContain(last);
      expect(stem.cells[0]).not.toBe(last);
      expect(river.dischargeAtEnd).toBe(h.discharge[cells[cells.length - 2]!]);
    }
  }
  // Rivers cover exactly the river cells (discharge >= 30, land, not lake), each exactly once.
  for (let c = 0; c < w.mesh.cellCount; c++) {
    const isRiver = sea[c] === 0 && h.lakeOf[c] === -1 && h.discharge[c]! >= 30;
    expect(covered[c]).toBe(isRiver ? 1 : 0);
  }
}

describe("river structure", () => {
  for (const seed of ["palimpsest", "a", "b"]) {
    it(`is consistent on the tiny '${seed}' world`, () => {
      const w = world(seed);
      expectRiverStructure(w);
      expect(w.h.rivers.some((r) => r.endsIn === "sea")).toBe(true);
    });
  }
});

describe("closed basins", () => {
  it("holds an open lake that spills near the rim when cold and wet", () => {
    const mesh = tinyMesh();
    const elevation = bowlTerrain(mesh);
    const temperature = uniform(mesh, 5);
    const sea = seaOf(elevation);
    const h = computeHydrology(mesh, elevation, uniform(mesh, 1500), temperature, sea);
    const floor = deepestBowlCell(mesh, elevation);
    const lake = h.lakes[h.lakeOf[floor]!]!;
    expect(h.lakes).toHaveLength(1);
    expect(lake.endorheic).toBe(false);
    expect(lake.outlet).toBeGreaterThanOrEqual(0);
    expect(h.lakeOf[lake.outlet]).toBe(-1);
    let adjacent = false;
    for (let k = mesh.neighborStart[lake.outlet]!; k < mesh.neighborStart[lake.outlet + 1]!; k++) {
      if (h.lakeOf[mesh.neighborList[k]!] === lake.id) adjacent = true;
    }
    expect(adjacent).toBe(true);
    expect(Math.abs(lake.surface - spillHeight(mesh, elevation, floor))).toBeLessThan(1);
    const evaporation = evaporationFlow(mesh, temperature, lake.cells);
    expect(lake.outflow).toBeGreaterThan(0);
    expect(Math.abs(lake.outflow - (lake.inflow - evaporation)) / lake.outflow).toBeLessThan(1e-9);
    expectConserved(mesh, h, sea, uniform(mesh, 1500), temperature);
  });

  it("shrinks to an endorheic lake that its inflow can sustain when hot with a wet rim", () => {
    const mesh = tinyMesh();
    const elevation = bowlTerrain(mesh);
    const temperature = uniform(mesh, 25);
    const precipitation = elevationFrom(mesh, (x, y) => {
      const r = Math.hypot(x - BOWL.x, y - BOWL.y);
      return r >= 170 && r < BOWL.crestRadius ? 2500 : 150;
    });
    const sea = seaOf(elevation);
    const h = computeHydrology(mesh, elevation, precipitation, temperature, sea);
    const floor = deepestBowlCell(mesh, elevation);
    const bowlCells: number[] = [];
    for (let c = 0; c < mesh.cellCount; c++)
      if (radius(mesh, c) < BOWL.bowlRadius) bowlCells.push(c);
    expect(h.lakes).toHaveLength(1);
    const lake = h.lakes[0]!;
    expect(h.lakeOf[floor]).toBe(lake.id);
    expect(lake.endorheic).toBe(true);
    expect(lake.outlet).toBe(-1);
    expect(lake.outflow).toBe(0);
    expect(lake.inflow).toBeGreaterThan(0);
    expect(lake.cells.length).toBeLessThan(bowlCells.length);
    const oneCell = evaporationFlow(mesh, temperature, Int32Array.of(floor));
    expect(
      Math.abs(lake.inflow - evaporationFlow(mesh, temperature, lake.cells)),
    ).toBeLessThanOrEqual(oneCell * 1.5);
    expect(lake.surface).toBeLessThan(spillHeight(mesh, elevation, floor));
    for (const c of bowlCells) {
      let at = c;
      while (h.lakeOf[at] === -1 && h.downhill[at]! >= 0) at = h.downhill[at]!;
      expect(h.lakeOf[at]).toBe(lake.id);
    }
    expectConserved(mesh, h, sea, precipitation, temperature);
  });

  describe("a shallow arm", () => {
    /** The bowl plus a 3 m deep channel cut through the east crest into a walled valley. */
    function armTerrain(mesh: FlatMesh): { elevation: Float32Array; arm: number[]; floor: number } {
      const elevation = bowlTerrain(mesh);
      const floor = deepestBowlCell(mesh, elevation);
      const spill = spillHeight(mesh, elevation, floor);
      const arm: number[] = [];
      for (let c = 0; c < mesh.cellCount; c++) {
        const x = mesh.x[c]!;
        const y = mesh.y[c]!;
        const inStrip = Math.abs(y - BOWL.y) < 45 && x > BOWL.x;
        if (x >= 1260 && !(inStrip && x < 1560)) elevation[c] = 400;
        else if (inStrip && x < 1560 && radius(mesh, c) >= BOWL.bowlRadius) {
          elevation[c] = spill - 3;
          arm.push(c);
        }
      }
      return { elevation, arm, floor };
    }

    it("is part of the open lake when cold and wet", () => {
      const mesh = tinyMesh();
      const { elevation, arm, floor } = armTerrain(mesh);
      const h = computeHydrology(
        mesh,
        elevation,
        uniform(mesh, 1500),
        uniform(mesh, 5),
        seaOf(elevation),
      );
      expect(h.lakes).toHaveLength(1);
      expect(h.lakes[0]!.endorheic).toBe(false);
      expect(arm.length).toBeGreaterThan(5);
      for (const c of arm) expect(h.lakeOf[c]).toBe(h.lakeOf[floor]);
    });

    it("feeds the endorheic lake when hot", () => {
      const mesh = tinyMesh();
      const { elevation, arm, floor } = armTerrain(mesh);
      const temperature = uniform(mesh, 25);
      const inArm = new Set(arm);
      const precipitation = new Float32Array(mesh.cellCount).fill(150);
      let armWater = 0;
      for (const c of inArm) {
        precipitation[c] = 2500;
        armWater += runoffFlow(mesh, c, 2500, 25);
      }
      const sea = seaOf(elevation);
      const h = computeHydrology(mesh, elevation, precipitation, temperature, sea);
      const lake = h.lakes[h.lakeOf[floor]!]!;
      expect(h.lakes).toHaveLength(1);
      expect(lake.endorheic).toBe(true);
      expect(lake.inflow).toBeGreaterThanOrEqual(armWater * (1 - 1e-9));
      const oneCell = evaporationFlow(mesh, temperature, Int32Array.of(floor));
      expect(
        Math.abs(lake.inflow - evaporationFlow(mesh, temperature, lake.cells)),
      ).toBeLessThanOrEqual(oneCell * 1.5);
      expectConserved(mesh, h, sea, precipitation, temperature);
    });
  });

  it("become one lake when one grows over the floor of the other, and share no cell", () => {
    // A river runs past a hollow with two bowls. While the hollow counts as full the river passes
    // it by, so each bowl has too little water and becomes a basin of its own. Then the river
    // turns into the deep bowl and fills it until it spills over the floor of the shallow one.
    const mesh = tinyMesh();
    const deepFloor = mesh.cellAt(800, 450);
    const shallowFloor = mesh.cellAt(800, 650);
    const elevation = elevationFrom(mesh, (x, y) => {
      if (x < 100) return -50;
      if (Math.abs(y - 300) < 45) return 100 + x / 10;
      const deep = Math.hypot(x - 800, y - 450) / 125;
      const shallow = Math.hypot(x - 800, y - 650) / 105;
      if (deep < 1) return 60 + 70 * deep * deep;
      if (shallow < 1) return 70 + 60 * shallow * shallow;
      return 600;
    });
    // With some rain the shallow bowl held a lake, which is now part of the other. Without any it
    // was a dry basin, which keeps its cell under the lake.
    for (const [rain, dryBasins] of [
      [1200, []],
      [150, [shallowFloor]],
    ] as const) {
      const precipitation = elevationFrom(mesh, (x, y) => {
        if (x > 1100 && Math.abs(y - 300) < 45) return 2500;
        return Math.hypot(x - 800, y - 650) < 105 ? rain : 150;
      });
      const h = computeHydrology(
        mesh,
        elevation,
        precipitation,
        uniform(mesh, 25),
        seaOf(elevation),
      );
      const cells = h.lakes.flatMap((lake) => Array.from(lake.cells));
      expect(new Set(cells).size, `${rain} mm`).toBe(cells.length);
      expect(h.lakes, `${rain} mm`).toHaveLength(1);
      expect(cells, `${rain} mm`).toContain(deepFloor);
      expect(cells, `${rain} mm`).toContain(shallowFloor);
      expect(Array.from(h.dryBasins), `${rain} mm`).toEqual(dryBasins);
      let water = 0;
      for (let c = 0; c < mesh.cellCount; c++) water += runoffFlow(mesh, c, precipitation[c]!, 25);
      expect(h.lakes[0]!.inflow, `${rain} mm`).toBeCloseTo(water, 6);
    }
  });

  it("leaves a dry basin and no lake in a hot desert", () => {
    const mesh = tinyMesh();
    const elevation = bowlTerrain(mesh);
    const temperature = uniform(mesh, 25);
    const precipitation = uniform(mesh, 150);
    const sea = seaOf(elevation);
    const h = computeHydrology(mesh, elevation, precipitation, temperature, sea);
    expect(h.lakes).toHaveLength(0);
    expect(h.dryBasins).toHaveLength(1);
    expect(h.dryBasins[0]).toBe(deepestBowlCell(mesh, elevation));
    expect(h.rivers).toHaveLength(0);
    expect(Array.from(h.discharge).every((v) => v === 0)).toBe(true);
  });
});

describe("real worlds", () => {
  for (const seed of ["palimpsest", "a", "b"]) {
    it(`conserves water and keeps lakes coherent on the tiny '${seed}' world`, () => {
      const { mesh, precipitation, temperature, sea, h } = world(seed);
      expectConserved(mesh, h, sea, precipitation, temperature);
      const seen = new Int32Array(mesh.cellCount).fill(-1);
      for (const lake of h.lakes) {
        expect(lake.id).toBe(h.lakes.indexOf(lake));
        expect(lake.cells.length).toBeGreaterThan(0);
        for (const c of lake.cells) {
          expect(h.lakeOf[c]).toBe(lake.id);
          expect(sea[c]).toBe(0);
          seen[c] = lake.id;
        }
        for (let i = 1; i < lake.cells.length; i++) {
          expect(lake.cells[i]!).toBeGreaterThan(lake.cells[i - 1]!);
        }
        // Connected: flood from the first cell inside the lake.
        const reached = new Set<number>([lake.cells[0]!]);
        const stack = [lake.cells[0]!];
        while (stack.length > 0) {
          const c = stack.pop()!;
          for (let k = mesh.neighborStart[c]!; k < mesh.neighborStart[c + 1]!; k++) {
            const nb = mesh.neighborList[k]!;
            if (h.lakeOf[nb] === lake.id && !reached.has(nb)) {
              reached.add(nb);
              stack.push(nb);
            }
          }
        }
        expect(reached.size).toBe(lake.cells.length);
        if (lake.endorheic) {
          expect(lake.outlet).toBe(-1);
          expect(lake.outflow).toBe(0);
        } else {
          expect(h.lakeOf[lake.outlet]).toBe(-1);
          let adjacent = false;
          for (
            let k = mesh.neighborStart[lake.outlet]!;
            k < mesh.neighborStart[lake.outlet + 1]!;
            k++
          ) {
            if (h.lakeOf[mesh.neighborList[k]!] === lake.id) adjacent = true;
          }
          expect(adjacent).toBe(true);
        }
      }
      for (let c = 0; c < mesh.cellCount; c++) expect(h.lakeOf[c]).toBe(seen[c]);
    });
  }
});

describe("inputs", () => {
  it("rejects fields of the wrong length", () => {
    const mesh = tinyMesh();
    const ok = uniform(mesh, 1);
    const short = new Float32Array(3);
    const sea = seaOf(elevationFrom(mesh, (x) => (x < 100 ? -1 : 10)));
    expect(() => computeHydrology(mesh, short, ok, ok, sea)).toThrow(RangeError);
    expect(() => computeHydrology(mesh, ok, short, ok, sea)).toThrow(RangeError);
    expect(() => computeHydrology(mesh, ok, ok, short, sea)).toThrow(RangeError);
    expect(() => computeHydrology(mesh, ok, ok, ok, new Uint8Array(3))).toThrow(RangeError);
  });
});
