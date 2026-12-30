import { generateWorld, meshFromData, placeOf, seaPorts, type Place } from "@palimpsest/core";
import { expect, it } from "vitest";
import { globeLines, POINT_NUMBERS } from "../../src/globe/lines.js";

/** On planets with cells of 40 km a ship is off the coast from here on, km. */
const OFF_PORT = 60;

it("leads each route from market to market, and its ships round the capes", () => {
  let atSea = 0;
  let voyages = 0;
  for (const seed of ["p5", "p11"]) {
    const world = generateWorld({ seed, size: "tiny-planet" });
    const mesh = meshFromData(world.geography.mesh);
    if (mesh.kind !== "round") throw new Error("not a planet");
    const { radius } = mesh;
    const { points, riverEnds } = globeLines(world);
    const ways = new Map<number, (Place & { isShip: boolean })[]>();
    for (let at = POINT_NUMBERS * riverEnds.at(-1)!; at < points.length; at += POINT_NUMBERS) {
      const [x, y, z, , route, ship] = points.slice(at, at + POINT_NUMBERS);
      if (!ways.has(route!)) ways.set(route!, []);
      const isShip = ship === 1;
      ways.get(route!)!.push({ x: x! * radius, y: y! * radius, z: z! * radius, isShip });
    }

    const { routes, settlements } = world.society.history;
    const apart = (a: Place, cell: number): number => {
      const b = placeOf(mesh, cell);
      return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
    };
    for (const { id, from, to, provinces, mode } of routes) {
      const way = ways.get(id)!;
      expect(apart(way[0]!, settlements[from]!.cell)).toBeLessThan(0.1);
      expect(apart(way.at(-1)!, settlements[to]!.cell)).toBeLessThan(0.1);
      // Goods that go by sea stay on board from the first port to the last.
      if (mode === "sea") {
        const isShip = way.map((place) => place.isShip);
        const voyage = isShip.slice(isShip.indexOf(true), isShip.lastIndexOf(true));
        expect(voyage, `route ${id} of ${seed}`).toContain(true);
        expect(voyage, `route ${id} of ${seed}`).not.toContain(false);
        voyages++;
      }
      const towns = [settlements[from]!.cell, settlements[to]!.cell];
      const ports = [...towns, ...provinces.map((p) => seaPorts(world).port[p]!)];
      for (const place of way) {
        if (!place.isShip || ports.some((c) => c >= 0 && apart(place, c) < OFF_PORT)) continue;
        expect(world.geography.isLand[mesh.cellAt(place)], `route ${id} of ${seed}`).toBe(0);
        atSea++;
      }
    }
  }
  expect(atSea).toBeGreaterThan(20);
  expect(voyages).toBeGreaterThan(5);
});
