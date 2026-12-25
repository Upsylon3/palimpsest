import { describe, expect, it } from "vitest";
import { Biome } from "../../src/biomes/biomes";
import { WAY, WAYS, feeds, landUse } from "../../src/peoples/ways";
import type { World } from "../../src/world/types";

/** One province for each cell: its biome, height, °C, mm of rain, and landmass (1 is the small island). */
function land(
  cells: [biome: number, m: number, degrees: number, rain: number, landmass?: number][],
) {
  return {
    geography: {
      mesh: { area: new Float64Array(cells.length).fill(1000) },
      biome: Uint8Array.from(cells, (c) => c[0]),
      elevation: Float64Array.from(cells, (c) => c[1]),
      temperature: Float64Array.from(cells, (c) => c[2]),
      precipitation: Float64Array.from(cells, (c) => c[3]),
      landmasses: [{ areaKm2: 2_000_000 }, { areaKm2: 20_000 }],
    },
    provinces: {
      provinces: cells.map((c, id) => ({ id, cells: [id], coastal: true, landmass: c[4] ?? 0 })),
    },
  } as unknown as Pick<World, "geography" | "provinces">;
}

describe("the land and the ways of life", () => {
  it("suits each land to the life it lets people live", () => {
    const use = landUse(
      land([
        [Biome.TemperateForest, 200, 10, 900],
        [Biome.TemperateGrassland, 200, 7, 480],
        [Biome.Shrubland, 300, 15, 350],
        [Biome.TemperateForest, 1600, 6, 900],
        [Biome.Taiga, 200, 0, 500],
        [Biome.TropicalForest, 50, 25, 2000, 1],
      ]),
    );
    expect([...use.way].map((way) => WAYS[way])).toEqual(
      ["farming", "herding", "herding", "hills", "forest", "fishing"], // prettier-ignore
    );
    // Only the steppe with rain enough can be ploughed.
    expect([...use.sod]).toEqual([0, 1, 0, 0, 0, 0]);
  });

  it("feeds nobody better than those whose land it is", () => {
    for (const land of WAYS) {
      for (const way of WAYS) {
        if (way !== land)
          expect(feeds(WAY[way], WAY[land])).toBeLessThan(feeds(WAY[land], WAY[land]));
      }
    }
  });
});
