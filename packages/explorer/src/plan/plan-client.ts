import type { Details, Plan, World } from "@palimpsest/core";
import type { AnyCanvas } from "../map/canvas.js";
import { workerTilesAvailable } from "../map/tile-client.js";
import { worldId, type KeptWorld } from "../saves/kept-world.js";
import type { Picture } from "./draw/sheet.js";
import { drawPicture, type FromPlanWorker, type ToPlanWorker } from "./plan-worker.js";

/** A finished picture: the worker's bitmap, or a canvas drawn here. */
export type Drawn = ImageBitmap | AnyCanvas;

/** Makes the plans of a world's settlements, keeps them and draws them, away from the page. */
export interface PlanWorker {
  open(settlement: number): Promise<Details>;
  /** Draws a part of the plan opened last. */
  draw(picture: Picture): Promise<Drawn>;
  end(): void;
}

interface Waiting<T> {
  resolve(answer: T): void;
  reject(error: Error): void;
}

/** Settles the question asked first of those still open. */
function settle<T>(waiting: Waiting<T>[], answer: T | undefined, error: string | undefined): void {
  const first = waiting.shift();
  if (answer !== undefined) first?.resolve(answer);
  else first?.reject(new Error(error ?? "no answer"));
}

/**
 * Starts the worker that plans come from. It holds a copy of the world, so it is started when the
 * first plan is opened. `kept` tells it when the world is in the store, for its settlements to
 * join it. A browser that cannot draw in a worker draws on the page.
 */
export function startPlanWorker(world: World, kept: Promise<KeptWorld | null>): PlanWorker {
  const worker = new Worker(new URL("./plan.worker.ts", import.meta.url), { type: "module" });
  const send = (message: ToPlanWorker): void => worker.postMessage(message);
  const opening: Waiting<Details>[] = [];
  const drawing: Waiting<Drawn>[] = [];
  const drawsHere = !workerTilesAvailable();
  let plan: Plan | null = null;

  worker.onmessage = ({ data }: MessageEvent<FromPlanWorker>) => {
    if (data.type === "opened") settle(opening, data.details, data.error);
    else settle(drawing, data.bitmap, data.error);
  };
  worker.onerror = (e) => {
    const error = new Error(e.message || "The plan worker could not start");
    for (const { reject } of [...opening.splice(0), ...drawing.splice(0)]) reject(error);
  };
  const { seed, size, historyYears: years } = world.settings;
  send({
    type: "world",
    world,
    id: worldId({ version: world.generatorVersion, size, years, seed }),
  });
  void kept.then((entry) => {
    if (entry !== null) send({ type: "kept" });
  });

  return {
    open: async (settlement) => {
      const details = await new Promise<Details>((resolve, reject) => {
        opening.push({ resolve, reject });
        send({ type: "open", settlement });
      });
      plan = details.plan;
      return details;
    },
    draw: (picture) => {
      if (drawsHere && plan !== null) return Promise.resolve(drawPicture(plan, picture));
      return new Promise((resolve, reject) => {
        drawing.push({ resolve, reject });
        send({ type: "draw", picture });
      });
    },
    end: () => worker.terminate(),
  };
}
