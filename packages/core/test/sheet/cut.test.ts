import { beforeAll, describe, expect, it } from "vitest";
import type { RoundMeshData } from "../../src/geometry/mesh";
import { isElsewhere, kmBetween, placeOf } from "../../src/geometry/place";
import { findRanges } from "../../src/history/features";
import { planAtlas, type Atlas } from "../../src/sheet/atlas";
import { cutSheet, type Sheet } from "../../src/sheet/cut";
import { offSheet } from "../../src/sheet/frame";
import { generateWorld } from "../../src/world/generate";
import { checkGeographyInvariants } from "../../src/world/invariants";
import type { World } from "../../src/world/types";

/** This small planet has a land round one of its poles. */
describe("the lands of a planet as flat worlds", () => {
  let planet: World;
  let mesh: RoundMeshData;
  let atlas: Atlas;
  let sheets: Sheet[];
  beforeAll(() => {
    planet = generateWorld({ seed: "p0", size: "tiny-planet", historyYears: 1500 });
    mesh = planet.geography.mesh as RoundMeshData;
    atlas = planAtlas(planet);
    sheets = atlas.plans.map((_, i) => cutSheet(planet, atlas, i));
  });

  it("puts every province on exactly one sheet, whole", () => {
    const { provinces } = planet.provinces;
    const all = atlas.plans.flatMap((plan) => [...plan.provinces]).sort((a, b) => a - b);
    expect(all).toEqual(provinces.map((p) => p.id));
    for (const { plan, world } of sheets)
      for (const id of atlas.plans[plan]!.provinces)
        expect(world.provinces.provinces[id]!.cells).toHaveLength(provinces[id]!.cells.length);
  });

  it("has every town, work, event, river and mountain where the planet has it, by its name", () => {
    const { features, history } = planet.society;
    const seen = { place: 0, event: 0, river: 0, range: 0, volcano: 0 };
    for (const { world, cellOf, planetIds } of sheets) {
      const { mesh, hydrology, volcanoes } = world.geography;
      const own = world.society;
      /** Where the planet has what lies in a cell of the sheet. */
      const isAt = (cell: number, there: number): boolean => {
        if (isElsewhere(mesh, cell))
          return !cellOf.includes(there) || mesh.isMapEdge[cellOf.indexOf(there)] === 1;
        return cellOf[cell] === there;
      };
      const sameAt = (a: { cell: number }[], b: { cell: number }[]): void => {
        expect(a).toHaveLength(b.length);
        expect(a.findIndex(({ cell }, i) => !isAt(cell, b[i]!.cell))).toBe(-1);
        seen.place += a.filter(({ cell }) => !isElsewhere(mesh, cell)).length;
      };
      sameAt(own.history.settlements, history.settlements);
      sameAt(own.history.landmarks, history.landmarks);
      for (let id = 0; id < history.events.length; id += 50) {
        const [a, b] = [own.history.events.get(id)!, history.events.get(id)!];
        expect({ ...a, cell: b.cell }).toEqual(b);
        if (b.cell < 0 || isElsewhere(mesh, a.cell)) continue;
        expect(cellOf[a.cell]).toBe(b.cell);
        seen.event++;
      }
      for (const { id, cells } of hydrology.rivers) {
        const river = planet.geography.hydrology.rivers[planetIds.river[id]!]!;
        expect(cells.every((c) => river.cells.includes(cellOf[c]!))).toBe(true);
        expect(own.features.river[id]).toBe(features.river[river.id]);
        seen.river++;
      }
      volcanoes.forEach((cell, id) => {
        expect(cellOf[cell]).toBe(planet.geography.volcanoes[planetIds.volcano[id]!]);
        expect(own.features.volcano[id]).toBe(features.volcano[planetIds.volcano[id]!]);
        seen.volcano++;
      });
      const { start, cells } = findRanges(world);
      const { rangeOf } = findRanges(planet);
      for (let id = 0; id + 1 < start.length; id++) {
        expect(rangeOf[cellOf[cells[start[id]!]!]!]).toBe(planetIds.range[id]);
        expect(own.features.range[id]).toBe(features.range[planetIds.range[id]!]);
        seen.range++;
      }
    }
    expect(Math.min(...Object.values(seen))).toBeGreaterThan(0);
  });

  it("has north up and east to the right, every distance from the middle, and the rules of a flat map", () => {
    expect(atlas.plans.some(({ middle }) => Math.abs(middle.z) > 0.96 * mesh.radius)).toBe(true);
    for (const { plan, world, cellOf } of sheets) {
      const { middle, width, height } = atlas.plans[plan]!;
      const { x, y } = world.geography.mesh;
      const up = offSheet(atlas.plans[plan]!, mesh.radius, { x: width / 2, y: height / 2 - 1 });
      const right = offSheet(atlas.plans[plan]!, mesh.radius, { x: width / 2 + 1, y: height / 2 });
      expect(up.z).toBeGreaterThan(middle.z);
      expect(middle.x * right.y - middle.y * right.x).toBeGreaterThan(0);
      let [farthestOff, farthestBack] = [0, 0];
      // The last cell stands for all that is elsewhere.
      for (let c = 0; c < cellOf.length - 1; c++) {
        const there = placeOf(mesh, cellOf[c]!);
        const km = Math.hypot(x[c]! - width / 2, y[c]! - height / 2);
        farthestOff = Math.max(farthestOff, Math.abs(km - kmBetween(mesh, middle, there)));
        const back = offSheet(atlas.plans[plan]!, mesh.radius, { x: x[c]!, y: y[c]! });
        farthestBack = Math.max(farthestBack, kmBetween(mesh, back, there));
      }
      expect(farthestOff).toBeLessThan(1e-3);
      expect(farthestBack).toBeLessThan(1e-3);
      expect(checkGeographyInvariants(world)).toEqual([]);
    }
  });
});
