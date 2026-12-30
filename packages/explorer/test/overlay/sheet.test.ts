import { cutSheet, generateWorld, isElsewhere, planAtlas, stateAt } from "@palimpsest/core";
import { expect, test } from "vitest";
import { buildAtlasScene } from "../../src/map/atlas/scene.js";
import { labelCandidates } from "../../src/map/labels/candidates.js";
import { buildOverlayScene } from "../../src/map/overlay/overlay-scene.js";
import { TINTS } from "../../src/map/overlay/palette.js";
import { giveTints } from "../../src/map/overlay/tints.js";

const YEARS = 1500;
/** The cells of a sheet go on past its frame by two of them, km. */
const BEYOND = 90;

const planet = generateWorld({ seed: "p8", size: "tiny-planet", historyYears: YEARS });
const atlas = planAtlas(planet);

test("goods go by ship where the simulation says so, and a way to elsewhere runs out of sight", () => {
  const tints = giveTints(planet, TINTS.length);
  const realms = [...tints.realms];
  const wrong = new Set<string>();
  const { adjacency, adjacencyStart } = planet.provinces;
  const isBeside = (p: number, q: number): boolean =>
    adjacency.subarray(adjacencyStart[p], adjacencyStart[p + 1]).includes(q);
  let [voyages, crossings, leaving] = [0, 0, 0];
  atlas.plans.forEach((_, i) => {
    const { world } = cutSheet(planet, atlas, i);
    const { mesh } = world.geography;
    const { routes, realmTint } = buildOverlayScene(
      world,
      buildAtlasScene(world),
      undefined,
      tints,
    );
    // Every sheet has the colours of the planet, though each scene is sent to the page for good.
    expect([...realmTint]).toEqual(realms);
    structuredClone(realmTint, { transfer: [realmTint.buffer] });

    const { settlements, routes: all } = world.society.history;
    const isThere = (cell: number): boolean => !isElsewhere(mesh, cell);
    for (const { id, mode, from, to, provinces } of all) {
      const { roads, ships } = routes.lines[id]!;
      const ends = [settlements[from]!.cell, settlements[to]!.cell];
      if (mode === "sea") {
        if (!ends.every(isThere)) continue;
        if (roads.length > 0 || ships.length === 0) wrong.add(`voyage ${id} on sheet ${i}`);
        voyages++;
        continue;
      }
      const homes = [settlements[from]!.province, settlements[to]!.province];
      const between = provinces.filter((p) => !homes.includes(p));
      const stops = [...ends, ...between.map((p) => world.provinces.provinces[p]!.seat)];
      if (
        stops.every(isThere) &&
        provinces.some((q, k) => k > 0 && !isBeside(provinces[k - 1]!, q))
      ) {
        if (ships.length === 0) wrong.add(`crossing ${id} on sheet ${i}`);
        crossings++;
      }
      if (!stops.some(isThere) || stops.every(isThere)) continue;
      // With cells this large the rim of a sheet can hide all of a province.
      if (provinces.some((p) => world.provinces.provinces[p]!.cells.length === 0)) continue;
      const isOut = (x: number, y: number): boolean =>
        x < 0 || x > mesh.width || y < 0 || y > mesh.height;
      const goesOut = [...roads, ...ships].some(
        (line) => isOut(line[0]!, line[1]!) || isOut(line.at(-2)!, line.at(-1)!),
      );
      if (!goesOut) wrong.add(`way ${id} on sheet ${i}`);
      leaving++;
    }
  });
  expect([...wrong]).toEqual([]);
  expect(Math.min(voyages, crossings, leaving)).toBeGreaterThan(10);
});

test("no river, road or name leaves the sheet of a land", () => {
  const outside = new Set<string>();
  let [rivers, roads, names] = [0, 0, 0];
  atlas.plans.forEach((_, i) => {
    const { world } = cutSheet(planet, atlas, i);
    const { width, height } = world.geography.mesh;
    const check = (what: string, points: ArrayLike<number>, beyond: number): void => {
      for (let k = 0; k < points.length; k += 2) {
        const [x, y] = [points[k]!, points[k + 1]!];
        const isIn = x >= -beyond && x <= width + beyond && y >= -beyond && y <= height + beyond;
        if (!isIn) outside.add(`${what} of sheet ${i}`);
      }
    };
    const scene = buildAtlasScene(world);
    const overlay = buildOverlayScene(world, scene);
    expect(scene.waters.coastlines.every((line) => line.closed)).toBe(true);
    for (const { points } of scene.waters.rivers) {
      check("a river", points, BEYOND);
      rivers++;
    }
    for (const line of overlay.routes.lines) {
      for (const points of [...line.roads, ...line.ships]) {
        check("a road", points, BEYOND);
        roads++;
      }
    }
    const state = stateAt(world.society.history, YEARS);
    for (let level = 0; level < 7; level++) {
      for (const { kind, x, y } of labelCandidates(world, overlay, state, level, 1)) {
        check(`the name of a ${kind}`, [x, y], 0);
        names++;
      }
    }
  });
  expect([...outside]).toEqual([]);
  expect(Math.min(rivers, roads, names)).toBeGreaterThan(100);
});
