import type { Details, Waters, World } from "@palimpsest/core";
import { madePaper } from "../map/atlas/paper.js";
import type { AnyCanvas } from "../map/canvas.js";
import { workerTilesAvailable } from "../map/tile-client.js";
import { recipeOf, worldId, type KeptWorld } from "../saves/kept-world.js";
import { forgetLand } from "./draw/draw-plan.js";
import type { Picture } from "./draw/sheet.js";
import { LastUsed } from "./last-used.js";
import { drawPicture, type FromPlanWorker, type ToPlanWorker } from "./plan-worker.js";

/** A finished picture: the worker's bitmap, or a canvas drawn here. */
export type Drawn = ImageBitmap | AnyCanvas;

/** Makes the plans of a world's settlements, keeps them and draws them, away from the page. */
export interface PlanWorker {
  open(settlement: number): Promise<Details>;
  draw(settlement: number, picture: Picture): Promise<Drawn>;
  /** No plan is open any more: what was kept to draw it sooner can go. */
  closed(): void;
  end(): void;
}

interface Waiting {
  resolve(answer: never): void;
  reject(error: Error): void;
}

/** A question without its number. */
type Question<M = ToPlanWorker> = M extends { question: number } ? Omit<M, "question"> : never;

/**
 * Starts the worker that plans come from. It holds a copy of the world and of the map's shores and
 * rivers, so it is started when the first plan is asked for. `kept` tells it when the world is in
 * the store, for its settlements to join it. A browser that cannot draw in a worker draws on the
 * page.
 */
export function startPlanWorker(
  world: World,
  waters: Waters,
  kept: Promise<KeptWorld | null>,
): PlanWorker {
  const worker = new Worker(new URL("./plan.worker.ts", import.meta.url), { type: "module" });
  const send = (message: ToPlanWorker): void => worker.postMessage(message);
  const waiting = new Map<number, Waiting>();
  let asked = 0;
  const ask = <T>(question: Question): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      waiting.set(++asked, { resolve, reject });
      send({ ...question, question: asked });
    });
  const drawsHere = !workerTilesAvailable();

  worker.onmessage = ({ data }: MessageEvent<FromPlanWorker>) => {
    const { question, answer, error } = data;
    const who = waiting.get(question);
    waiting.delete(question);
    if (answer !== undefined) who?.resolve(answer as never);
    else who?.reject(new Error(error ?? "no answer"));
  };
  worker.onerror = (e) => {
    const error = new Error(e.message || "The plan worker could not start");
    for (const { reject } of waiting.values()) reject(error);
    waiting.clear();
  };
  send({ type: "world", world, waters, id: worldId(recipeOf(world)), paper: madePaper() });
  void kept.then((entry) => {
    if (entry !== null) send({ type: "kept" });
  });

  const opened = new LastUsed((settlement) => ask<Details>({ type: "open", settlement }));
  return {
    open: (settlement) => opened.get(settlement),
    draw: async (settlement, picture) =>
      drawsHere
        ? drawPicture((await opened.get(settlement)).plan, picture)
        : ask<ImageBitmap>({ type: "draw", settlement, picture }),
    closed: () => (drawsHere ? forgetLand() : send({ type: "closed" })),
    end: () => worker.terminate(),
  };
}
