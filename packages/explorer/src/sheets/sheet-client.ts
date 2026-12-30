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
import { SLICE_MS, whenQuiet } from "../worker/quiet.js";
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
  /** A sheet is ready, or gone, or cannot be made. */
  onChange: (() => void) | null;
  /** Those that are ready, the last wanted first. */
  ready(): readonly OpenSheet[];
  /**
   * Which sheets are wanted now, the most wanted first. They are made in this order, or kept. Those
   * that were wanted before go when there is no room for them any more.
   */
  want(plans: readonly number[]): void;
  /** One that is wanted cannot be made. When it is wanted anew later, that is tried again. */
  hasFailed(plan: number): boolean;
  /** One of them as it is cut out, for the plans of its towns, whatever else is wanted meanwhile. */
  sheet(plan: number): Promise<Sheet>;
  /** Lets go of all. */
  clear(): void;
}

/** So many sheets are on the shelf: each takes some 300 MB. */
const KEPT = 2;

interface Job {
  worker: Worker;
  /** What the page has still to do for it, a few ms at a time. */
  steps: Iterator<void, void> | null;
  /** The sheet once it is cut, and whoever waits for it until then. */
  sheet: Sheet | null;
  waiting: { resolve: (sheet: Sheet) => void; reject: (error: Error) => void }[];
  open: OpenSheet | null;
  hasFailed: boolean;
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
    function* handOver(): Generator<void> {
      const sheet = yield* cutting(world, atlas, plan);
      job.sheet = sheet;
      for (const { resolve } of job.waiting.splice(0)) resolve(sheet);
      // It may have been only for somebody who waited.
      keep(wanted);
      const ways = cutWays(planet, faces.lines.ways, atlas.plans[plan]!, sheet);
      for (const part of partsOf(sheet, { ways, holder: holdersIn(now()) })) {
        yield;
        send({ type: "part", part });
      }
      send({ type: "make", draws });
    }
    const job: Job = {
      ...{ worker, steps: handOver(), sheet: null, waiting: [], open: null, hasFailed: false },
    };
    worker.onmessage = ({ data }: MessageEvent<FromSheetWorker>) => {
      if (data.type === "tile" || data.type === "one") return hear(data);
      if (data.type === "failed") return failed(data.message);
      const overlay = { ...data.overlay, ...hues };
      const terminate = (): void => worker.terminate();
      const drawn = draws ? Object.assign(tiles, { terminate }) : null;
      job.open = { plan, sheet: job.sheet!, overlay, scene: data.scene, tiles: drawn };
      shelf.onChange?.();
    };
    /** The globe goes on without it. */
    const failed = (message: string): void => {
      console.error(`Palimpsest: sheet ${plan} could not be made`, message);
      job.steps = null;
      job.hasFailed = true;
      for (const { reject } of job.waiting.splice(0)) reject(new Error(message));
      fail();
      shelf.onChange?.();
    };
    worker.onerror = (e) => failed(e.message || "(its worker could not load)");
    jobs.set(plan, job);
    return job;
  };

  /** The one to go on with: the most wanted of those that the page still has to work on. */
  const next = (): Job | undefined =>
    [...wanted.map((plan) => jobs.get(plan)!), ...jobs.values()].find(({ steps }) => steps);
  let isDue = false;
  const goOn = (): void => {
    if (isDue || next() === undefined) return;
    isDue = true;
    whenQuiet(() => {
      isDue = false;
      const job = next();
      const end = performance.now() + SLICE_MS;
      while (job?.steps && performance.now() < end)
        if (job.steps.next().done === true) job.steps = null;
      goOn();
    });
  };

  const keep = (plans: number[]): void => {
    wanted = plans;
    let hasGone = false;
    for (const [plan, job] of jobs) {
      if (wanted.includes(plan) || job.waiting.length > 0) continue;
      job.worker.terminate();
      job.steps = null;
      jobs.delete(plan);
      hasGone ||= job.open !== null;
    }
    for (const plan of wanted) if (!jobs.has(plan)) begin(plan);
    if (hasGone) shelf.onChange?.();
    goOn();
  };
  const shelf: SheetShelf = {
    onChange: null,
    ready: () => wanted.flatMap((plan) => jobs.get(plan)?.open ?? []),
    hasFailed: (plan) => jobs.get(plan)?.hasFailed === true,
    want: (plans) => keep([...new Set([...plans, ...wanted])].slice(0, KEPT)),
    sheet: (plan) =>
      new Promise((resolve, reject) => {
        const { sheet, hasFailed, waiting } = jobs.get(plan) ?? begin(plan);
        if (sheet !== null) return resolve(sheet);
        if (hasFailed) return reject(new Error(`sheet ${plan} could not be made`));
        waiting.push({ resolve, reject });
        goOn();
      }),
    clear() {
      for (const { waiting } of jobs.values()) waiting.length = 0;
      keep([]);
    },
  };
  return shelf;
}
