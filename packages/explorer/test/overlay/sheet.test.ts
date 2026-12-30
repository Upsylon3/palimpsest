import { cutSheet, generateWorld, planAtlas, stateAt } from "@palimpsest/core";
import { expect, test } from "vitest";
import { buildAtlasScene } from "../../src/map/atlas/scene.js";
import { labelCandidates } from "../../src/map/labels/candidates.js";
import { buildOverlayScene } from "../../src/map/overlay/overlay-scene.js";
import { TINTS } from "../../src/map/overlay/palette.js";
import { giveTints } from "../../src/map/overlay/tints.js";

const YEARS = 1500;
/** The cells of a sheet go on past its frame by two of them, km. */
const BEYOND = 90;

test("no river, road or name leaves the sheet of a land", () => {
  const planet = generateWorld({ seed: "p0", size: "tiny-planet", historyYears: YEARS });
  const atlas = planAtlas(planet);
  const tints = giveTints(planet, TINTS.length);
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
    const overlay = buildOverlayScene(world, scene, undefined, tints);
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
