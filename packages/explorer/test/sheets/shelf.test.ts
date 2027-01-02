import { generateWorld, planAtlas, stateAt } from "@palimpsest/core";
import { afterEach, expect, it, vi } from "vitest";
import { paintFaces } from "../../src/globe/faces.js";
import { huesOf } from "../../src/map/overlay/overlay-scene.js";
import { TINTS } from "../../src/map/overlay/palette.js";
import { giveTints } from "../../src/map/overlay/tints.js";
import { createShelf } from "../../src/sheets/sheet-client.js";
import {
  createSheetHandler,
  type FromSheetWorker,
  type ToSheetWorker,
} from "../../src/sheets/sheet-worker.js";
import { workersHere } from "../worker-here.js";

afterEach(() => vi.unstubAllGlobals());

it("makes the sheet that is wanted most first, and keeps the last two", async () => {
  workersHere<ToSheetWorker, FromSheetWorker>((post) => createSheetHandler(post, setImmediate));
  const world = generateWorld({ seed: "p0", size: "tiny-planet" });
  const hues = huesOf(world, giveTints(world, TINTS.length));
  const made = { world, atlas: planAtlas(world), faces: paintFaces(world, 128) };
  const shelf = createShelf(made, hues, () => stateAt(world.society.history, 0));
  const seen: number[][] = [];
  shelf.onChange = () => seen.push(shelf.ready().map(({ plan }) => plan));
  const until = (plans: number[]): Promise<void> =>
    vi.waitFor(() => expect(seen.at(-1)).toEqual(plans), { timeout: 10_000 });

  shelf.want([3, 1, 0]);
  await until([3, 1]);
  const [three] = shelf.ready();
  expect(three!.sheet.world.provinces.provinces).toHaveLength(world.provinces.provinces.length);
  expect(three!.overlay.realmTint).toBe(hues.realmTint);
  shelf.want([3]);
  shelf.want([2, 3]);
  await until([2, 3]);
  expect(shelf.ready()[1]).toBe(three);
  expect(seen).toEqual([[3], [3, 1], [3], [2, 3]]);

  // Whoever needs a sheet itself gets it, though it is not among those that are kept.
  const zero = shelf.sheet(0);
  shelf.want([3, 2]);
  expect((await zero).plan).toBe(0);
  expect(await shelf.sheet(3)).toBe(three!.sheet);
  expect(shelf.ready().map(({ plan }) => plan)).toEqual([3, 2]);
  shelf.clear();
  expect(shelf.ready()).toEqual([]);
});
