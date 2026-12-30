import { beforeAll, describe, expect, it } from "vitest";
import type { RoundMeshData } from "../../src/geometry/mesh";
import { kmBetween, placeOf } from "../../src/geometry/place";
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

  it("keeps every distance from the middle, and the rules of a flat map", () => {
    expect(atlas.plans.some(({ middle }) => Math.abs(middle.z) > 0.96 * mesh.radius)).toBe(true);
    for (const { plan, world, cellOf } of sheets) {
      const { middle, width, height } = atlas.plans[plan]!;
      const { x, y } = world.geography.mesh;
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
