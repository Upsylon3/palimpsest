import { cutSheet, generateWorld, meshFromData, planAtlas, type RoundMesh } from "@palimpsest/core";
import { expect, it } from "vitest";
import { globeLines } from "../../src/globe/lines.js";
import { buildAtlasScene } from "../../src/map/atlas/scene.js";
import { buildOverlayLines } from "../../src/map/overlay/overlay-scene.js";
import { cutWays } from "../../src/sheets/cut-ways.js";
import {
  createSheetHandler,
  partsOf,
  type FromSheetWorker,
} from "../../src/sheets/sheet-worker.js";

it("makes from what it is sent the map that the whole sheet gives", () => {
  const planet = generateWorld({ seed: "p0", size: "tiny-planet", historyYears: 1500 });
  const atlas = planAtlas(planet);
  const sheet = cutSheet(planet, atlas, 0);
  const mesh = meshFromData(planet.geography.mesh) as RoundMesh;
  const ways = cutWays(mesh, globeLines(planet).ways, atlas.plans[0]!, sheet);

  const told: FromSheetWorker[] = [];
  const handle = createSheetHandler((message) => told.push(message), setImmediate);
  for (const part of partsOf(sheet, ways)) handle(structuredClone({ type: "part", part }));
  handle({ type: "make", draws: false });

  const { waters, ...scene } = buildAtlasScene(sheet.world);
  const overlay = buildOverlayLines(sheet.world, { waters, ...scene }, undefined, ways);
  expect(overlay.routes.lines.filter(({ roads }) => roads.length > 0).length).toBeGreaterThan(5);
  expect(told).toEqual([{ type: "made", overlay, scene }]);
});
