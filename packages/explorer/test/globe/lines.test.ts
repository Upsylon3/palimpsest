import { generateWorld, meshFromData, placeOf, type Place } from "@palimpsest/core";
import { expect, it } from "vitest";
import { globeLines, POINT_NUMBERS } from "../../src/globe/lines.js";

/** On planets with cells of 40 km a ship is off the coast from here on, km. */
const OFF_PORT = 60;

const apart = (a: Place, b: Place): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

it("leads each route from market to market, its ships round the capes and its roads round the water", () => {
  let voyages = 0;
  const seen = { ships: 0, roads: 0 };
  for (const seed of ["p9", "p11"]) {
    const world = generateWorld({ seed, size: "tiny-planet" });
    const mesh = meshFromData(world.geography.mesh);
    if (mesh.kind !== "round") throw new Error("not a planet");
    const { radius, neighborStart, neighborList } = mesh;
    const { points, riverEnds } = globeLines(world);
    const ways = new Map<number, (Place & { isShip: boolean })[]>();
    for (let at = POINT_NUMBERS * riverEnds.at(-1)!; at < points.length; at += POINT_NUMBERS) {
      const [x, y, z, , route, ship] = points.slice(at, at + POINT_NUMBERS);
      if (!ways.has(route!)) ways.set(route!, []);
      const isShip = ship === 1;
      ways.get(route!)!.push({ x: x! * radius, y: y! * radius, z: z! * radius, isShip });
    }
    /** How much nearer land is to a place than water, km. */
    const ashore = (place: Place): number => {
      const cell = mesh.cellAt(place);
      const around = neighborList.subarray(neighborStart[cell], neighborStart[cell + 1]);
      const nearest = (isLand: number): number =>
        Math.min(
          ...[cell, ...around]
            .filter((c) => world.geography.isLand[c] === isLand)
            .map((c) => apart(place, placeOf(mesh, c))),
        );
      return nearest(0) - nearest(1);
    };

    const { routes, settlements } = world.society.history;
    for (const { id, from, to, mode } of routes) {
      const name = `route ${id} of ${seed}`;
      const way = ways.get(id)!;
      expect(apart(way[0]!, placeOf(mesh, settlements[from]!.cell)), name).toBeLessThan(0.1);
      expect(apart(way.at(-1)!, placeOf(mesh, settlements[to]!.cell)), name).toBeLessThan(0.1);
      const isShip = way.map((place) => place.isShip);
      // Goods that go by sea stay on board from the first port to the last.
      if (mode === "sea") {
        const voyage = isShip.slice(isShip.indexOf(true), isShip.lastIndexOf(true));
        expect(voyage, name).toContain(true);
        expect(voyage, name).not.toContain(false);
        voyages++;
      }
      const quays = way.filter((_, i) => isShip[i] && !(isShip[i - 1] && isShip[i + 1]));
      for (let i = 1; i < way.length; i++) {
        const [a, b] = [way[i - 1]!, way[i]!];
        for (const t of [0, 0.25, 0.5, 0.75]) {
          const place = {
            x: a.x + (b.x - a.x) * t,
            y: a.y + (b.y - a.y) * t,
            z: a.z + (b.z - a.z) * t,
          };
          // A round corner may lead a little over a cape, or over the edge of a lake.
          if (!a.isShip || !b.isShip) {
            expect(ashore(place), `a road of ${name}`).toBeGreaterThan(-25);
            seen.roads++;
          } else if (quays.every((quay) => apart(quay, place) > OFF_PORT)) {
            expect(ashore(place), `a ship of ${name}`).toBeLessThan(10);
            seen.ships++;
          }
        }
      }
    }
  }
  expect(voyages).toBeGreaterThan(5);
  expect(seen.ships).toBeGreaterThan(100);
  expect(seen.roads).toBeGreaterThan(1000);
});
