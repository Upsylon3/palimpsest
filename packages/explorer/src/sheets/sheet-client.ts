import {
  cutting,
  meshFromData,
  type RoundMesh,
  type Sheet,
  type YearState,
} from "@palimpsest/core";
import type { TileScene } from "../map/atlas/scene.js";
import { holdersIn } from "../map/labels/sites.js";
import type { Hues, OverlayScene } from "../map/overlay/overlay-scene.js";
import { tilesFrom, workerTilesAvailable, type WorkerTiles } from "../map/tile-client.js";
import type { MadePlanet } from "../worker/protocol.js";
import { cutWays } from "./cut-ways.js";
import { partsOf, type FromSheetWorker, type ToSheetWorker } from "./sheet-worker.js";

/** A sheet with all that its map is drawn from. */
export interface OpenSheet {
  /** Its number in `Atlas.plans`. */
  plan: number;
  sheet: Sheet;
  overlay: OverlayScene;
  /** What the page draws the tiles from; null when the worker does. */
  scene: TileScene | null;
  tiles: WorkerTiles | null;
}

/** The sheets of a planet that are at hand. */
export interface SheetShelf {
  /** A sheet is ready, or gone. */
  onChange: (() => void) | null;
  /** Those that are ready, the last wanted first. */
  ready(): readonly OpenSheet[];
  /**
   * Which sheets are wanted now, the most wanted first. They are made in this order, or kept. Those
   * that were wanted before go when there is no room for them any more.
   */
  want(plans: readonly number[]): void;
  /** Lets go of all. */
  clear(): void;
}

/** So many sheets are on the shelf: each takes some 300 MB. */
const KEPT = 2;
/** So long the page works on a sheet before it draws again, ms, and waits for a quiet moment at most. */
const SLICE_MS = 8;
const PATIENCE_MS = 50;

interface Job {
  worker: Worker;
  /** What the page has still to do for it, a few ms at a time. */
  steps: Iterator<void, void> | null;
  open: OpenSheet | null;
}

/**
 * The sheets of a planet, each cut on the page, which has the planet, and made into a map by a
 * worker of its own, which goes on to draw its tiles. All have the hues of the planet. `now` is the
 * year that is shown.
 */
export function createShelf(
  { world, atlas, faces }: Pick<MadePlanet, "world" | "atlas" | "faces">,
  hues: Hues,
  now: () => YearState,
): SheetShelf {
  const planet = meshFromData(world.geography.mesh) as RoundMesh;
  const draws = workerTilesAvailable();
  const jobs = new Map<number, Job>();
  let wanted: number[] = [];

  const begin = (plan: number): Job => {
    const worker = new Worker(new URL("./sheet.worker.ts", import.meta.url), { type: "module" });
    const send = (message: ToSheetWorker): void => worker.postMessage(message);
    const { tiles, hear, fail } = tilesFrom(send);
    let sheet: Sheet;
    function* handOver(): Generator<void> {
      sheet = yield* cutting(world, atlas, plan);
      const ways = cutWays(planet, faces.lines.ways, atlas.plans[plan]!, sheet);
      for (const part of partsOf(sheet, { ways, holder: holdersIn(now()) })) {
        yield;
        send({ type: "part", part });
      }
      send({ type: "make", draws });
    }
    const job: Job = { worker, steps: handOver(), open: null };
    worker.onmessage = ({ data }: MessageEvent<FromSheetWorker>) => {
      if (data.type === "tile" || data.type === "one") return hear(data);
      if (data.type === "failed") return failed(data.message);
      const overlay = { ...data.overlay, ...hues };
      const terminate = (): void => worker.terminate();
      const drawn = draws ? Object.assign(tiles, { terminate }) : null;
      job.open = { plan, sheet, overlay, scene: data.scene, tiles: drawn };
      shelf.onChange?.();
    };
    /** The globe goes on without it. */
    const failed = (message: string): void => {
      console.error(`Palimpsest: sheet ${plan} could not be made`, message);
      job.steps = null;
      fail();
    };
    worker.onerror = (e) => failed(e.message || "(its worker could not load)");
    return job;
  };

  let isDue = false;
  const goOn = (): void => {
    if (isDue || !wanted.some((plan) => jobs.get(plan)?.steps)) return;
    isDue = true;
    whenQuiet(() => {
      isDue = false;
      const job = wanted.map((plan) => jobs.get(plan)!).find(({ steps }) => steps !== null);
      const end = performance.now() + SLICE_MS;
      while (job?.steps && performance.now() < end)
        if (job.steps.next().done === true) job.steps = null;
      goOn();
    });
  };

  const keep = (plans: number[]): void => {
    wanted = plans;
    let hasGone = false;
    for (const [plan, { worker, open }] of jobs) {
      if (wanted.includes(plan)) continue;
      worker.terminate();
      jobs.delete(plan);
      hasGone ||= open !== null;
    }
    for (const plan of wanted) if (!jobs.has(plan)) jobs.set(plan, begin(plan));
    if (hasGone) shelf.onChange?.();
    goOn();
  };
  const shelf: SheetShelf = {
    onChange: null,
    ready: () => wanted.flatMap((plan) => jobs.get(plan)?.open ?? []),
    want: (plans) => keep([...new Set([...plans, ...wanted])].slice(0, KEPT)),
    clear: () => keep([]),
  };
  return shelf;
}

/** Runs something when the page has nothing to draw, or soon in any case. */
function whenQuiet(work: () => void): void {
  if (typeof requestIdleCallback === "function") {
    requestIdleCallback(work, { timeout: PATIENCE_MS });
  } else setTimeout(work);
}
