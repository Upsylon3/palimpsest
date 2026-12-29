import { describe, expect, it } from "vitest";
import { generateWorld } from "../../src/world/generate";
import { checkGeographyInvariants } from "../../src/world/invariants";
import type { Geography, World } from "../../src/world/types";

/** The mean over all cells between two latitudes, degrees north. */
function mean(p: World, what: "temperature" | "precipitation", from: number, to: number): number {
  const { latitude, mesh, [what]: values } = p.geography;
  let sum = 0;
  let km2 = 0;
  for (let c = 0; c < mesh.cellCount; c++) {
    if (latitude[c]! < from || latitude[c]! > to) continue;
    sum += values[c]! * mesh.area[c]!;
    km2 += mesh.area[c]!;
  }
  return sum / km2;
}

/** Into how many pieces the cells fall that `of` gives this number, a body of water or a plate. */
function pieces({ mesh }: Geography, of: ArrayLike<number>, id: number): number {
  const seen = new Uint8Array(mesh.cellCount);
  let count = 0;
  for (let start = 0; start < mesh.cellCount; start++) {
    if (of[start] !== id || seen[start] === 1) continue;
    count++;
    seen[start] = 1;
    const cells = [start];
    for (const c of cells) {
      for (let k = mesh.neighborStart[c]!; k < mesh.neighborStart[c + 1]!; k++) {
        const nb = mesh.neighborList[k]!;
        if (of[nb] !== id || seen[nb] === 1) continue;
        seen[nb] = 1;
        cells.push(nb);
      }
    }
  }
  return count;
}

describe("a planet", () => {
  let made: World[] | undefined;
  const planets = (): World[] =>
    (made ??= ["p0", "p1", "p2"].map((seed) =>
      generateWorld({ seed, size: "tiny-planet", historyYears: 100 }),
    ));

  it("keeps every rule of the land", () => {
    for (const p of planets()) expect(checkGeographyInvariants(p)).toEqual([]);
  });

  it("is cold at both poles, wet at the equator and dry between", () => {
    for (const p of planets()) {
      expect(mean(p, "temperature", 75, 90)).toBeLessThan(-10);
      expect(mean(p, "temperature", -90, -75)).toBeLessThan(-10);
      const wet = mean(p, "precipitation", -8, 8);
      expect(wet).toBeGreaterThan(1.5 * mean(p, "precipitation", 20, 30));
      expect(wet).toBeGreaterThan(1.5 * mean(p, "precipitation", -30, -20));
    }
  });

  it("has three to six oceans, each in one piece", () => {
    for (const { geography } of planets()) {
      const oceans = geography.waterBodies.filter((w) => w.kind === "ocean");
      expect(oceans.length).toBeGreaterThanOrEqual(3);
      expect(oceans.length).toBeLessThanOrEqual(6);
      for (const o of oceans) expect(pieces(geography, geography.waterBodyOf, o.id)).toBe(1);
    }
  });

  it("has every plate in one piece", () => {
    for (const { geography } of planets()) {
      const { plateOf, plates } = geography;
      expect(plates.map((_, id) => pieces(geography, plateOf, id))).toEqual(plates.map(() => 1));
    }
  });
});
