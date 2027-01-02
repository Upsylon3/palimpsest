import {
  cutSheet,
  generateWorld,
  meshFromData,
  onSheet,
  planAtlas,
  stateAt,
  type RoundMesh,
} from "@palimpsest/core";
import { expect, test } from "vitest";
import { globeLines, POINT_NUMBERS } from "../../src/globe/lines.js";
import { buildAtlasScene } from "../../src/map/atlas/scene.js";
import { labelCandidates } from "../../src/map/labels/candidates.js";
import { holdersIn } from "../../src/map/labels/sites.js";
import { buildOverlayLines, huesOf } from "../../src/map/overlay/overlay-scene.js";
import { TINTS } from "../../src/map/overlay/palette.js";
import { giveTints } from "../../src/map/overlay/tints.js";
import { cutWays } from "../../src/sheets/cut-ways.js";

const YEARS = 1500;
/** The cells of a sheet go on past its frame by three of them, km. */
const BEYOND = 130;

/** A cell, km, and how near a way on the globe lies to the one on a sheet, which goes round every bay. */
const CELL = 40;
const NEAR = 55;

const planet = generateWorld({ seed: "p8", size: "tiny-planet", historyYears: YEARS });
const mesh = meshFromData(planet.geography.mesh) as RoundMesh;
const atlas = planAtlas(planet);
const lines = globeLines(planet);
const hues = huesOf(planet, giveTints(planet, TINTS.length));
const holder = holdersIn(stateAt(planet.society.history, YEARS));

const sheets = new Map<number, ReturnType<typeof makeSheet>>();
function makeSheet(i: number) {
  const sheet = cutSheet(planet, atlas, i);
  const scene = buildAtlasScene(sheet.world);
  const ways = cutWays(mesh, lines.ways, atlas.plans[i]!, sheet);
  const made = buildOverlayLines(sheet.world, scene, undefined, { ways, holder });
  const overlay = { ...made, ...hues };
  return { world: sheet.world, scene, overlay };
}
function sheetOf(i: number): ReturnType<typeof makeSheet> {
  if (!sheets.has(i)) sheets.set(i, makeSheet(i));
  return sheets.get(i)!;
}

/** How far a point lies from a line, km. */
function kmFrom(line: Float32Array, x: number, y: number): number {
  let least = Infinity;
  for (let i = 0; i + 3 < line.length; i += 2) {
    const [ax, ay] = [line[i]!, line[i + 1]!];
    const [dx, dy] = [line[i + 2]! - ax, line[i + 3]! - ay];
    const t = ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1);
    const k = Math.max(0, Math.min(1, t));
    least = Math.min(least, Math.hypot(ax + k * dx - x, ay + k * dy - y));
  }
  return least;
}

test("the ways of trade on a sheet are those of the globe, by road and by ship, and leave it out of sight", () => {
  const { radius } = mesh;
  let [there, leaving] = [0, 0];
  atlas.plans.forEach((frame, i) => {
    const { world, overlay } = sheetOf(i);
    const { routes } = world.society.history;
    const isIn = (x: number, y: number, room = 0): boolean =>
      Math.min(x, y, frame.width - x, frame.height - y) >= room;
    for (const { id, from, to } of routes) {
      const name = `route ${id} on sheet ${i}`;
      /** The points of its way on the globe, by road (0) and by ship (1), laid on the sheet. */
      const globe: [number[], number[]] = [[], []];
      const at = POINT_NUMBERS * lines.riverEnds.at(-1)!;
      for (let k = at; k < lines.points.length; k += POINT_NUMBERS) {
        const [x, y, z, , route, ship] = lines.points.subarray(k, k + POINT_NUMBERS);
        if (route !== id) continue;
        const place = { x: x! * radius, y: y! * radius, z: z! * radius };
        const p = onSheet(frame, radius, place);
        globe[ship!]!.push(p.x, p.y);
      }
      const { roads, ships } = overlay.routes.lines[id]!;
      const drawn = [...roads, ...ships];
      for (const [points, pieces] of [
        [globe[0], drawn],
        [globe[1], ships],
      ] as const) {
        for (let k = 0; k < points.length; k += 2) {
          if (!isIn(points[k]!, points[k + 1]!, CELL)) continue;
          const far = Math.min(...pieces.map((line) => kmFrom(line, points[k]!, points[k + 1]!)));
          expect(far, name).toBeLessThan(NEAR);
          there++;
        }
      }
      // It ends at its markets, where road and ship meet, or beyond the frame.
      const homes = [from, to].map((s) => overlay.settlementXY.slice(2 * s, 2 * s + 2));
      const ends = drawn.flatMap((line) => [line.slice(0, 2), line.slice(-2)]);
      ends.forEach(([x, y], k) => {
        const isEnd = ([u, v]: Float32Array): boolean => Math.hypot(u! - x!, v! - y!) < 1;
        if (!isIn(x!, y!)) leaving++;
        else
          expect(homes.some(isEnd) || ends.some((end, j) => j !== k && isEnd(end)), name).toBe(
            true,
          );
      });
    }
  });
  expect(Math.min(there, leaving)).toBeGreaterThan(50);
});

test("no river, road or name leaves the sheet of a land", () => {
  const outside = new Set<string>();
  let [rivers, roads, names] = [0, 0, 0];
  atlas.plans.forEach((_, i) => {
    const { world, scene, overlay } = sheetOf(i);
    const { width, height } = world.geography.mesh;
    const check = (what: string, points: ArrayLike<number>, beyond: number): void => {
      for (let k = 0; k < points.length; k += 2) {
        const [x, y] = [points[k]!, points[k + 1]!];
        const isIn = x >= -beyond && x <= width + beyond && y >= -beyond && y <= height + beyond;
        if (!isIn) outside.add(`${what} of sheet ${i}`);
      }
    };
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
