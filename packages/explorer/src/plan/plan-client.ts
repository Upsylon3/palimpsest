import { homeBiomes, type Atlas, type Details, type Sheet, type World } from "@palimpsest/core";
import type { AnyCanvas } from "../map/canvas.js";
import { workerTilesAvailable } from "../map/tile-client.js";
import type { TownGround } from "../saves/details.js";
import { recipeOf, worldId } from "../saves/kept-world.js";
import type { Kept } from "../worker/client.js";
import { inParts } from "../worker/parts.js";
import { quietly } from "../worker/quiet.js";
import { forgetLand } from "./draw/draw-plan.js";
import type { Picture } from "./draw/sheet.js";
import { LastUsed } from "./last-used.js";
import {
  drawPicture,
  type FromPlanWorker,
  type PlanetParts,
  type ToPlanWorker,
} from "./plan-worker.js";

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

/** A planet, whose towns are drawn up on the sheets of their lands: `sheet` cuts one, or has it. */
export interface PlanetGround {
  world: World;
  atlas: Atlas;
  sheet: (plan: number) => Promise<Sheet>;
}

interface Waiting {
  resolve(answer: never): void;
  reject(error: Error): void;
}

/** A question without its number. */
type Question<M = ToPlanWorker> = M extends { question: number } ? Omit<M, "question"> : never;

/**
 * Starts the worker that plans come from. It holds a copy of the world and of the map's shores and
 * rivers, so it is started with the first page or plan of a settlement; of a planet it holds one
 * sheet. `kept` tells it when the world is in the store, for its settlements to join it. A browser
 * that cannot draw in a worker draws on the page.
 */
export function startPlanWorker(
  from: TownGround | PlanetGround,
  kept: Promise<Kept | null>,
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

  const bring = "atlas" in from ? bringer(from, send) : null;
  worker.onmessage = ({ data }: MessageEvent<FromPlanWorker>) => {
    if (data.type === "needs") return bring?.(data.settlement);
    const who = waiting.get(data.question);
    waiting.delete(data.question);
    if (data.type === "answer") who?.resolve(data.answer as never);
    else who?.reject(new Error(data.error));
  };
  worker.onerror = (e) => {
    const error = new Error(e.message || "The plan worker could not start");
    for (const { reject } of waiting.values()) reject(error);
    waiting.clear();
  };
  const ground = "atlas" in from ? null : from;
  send({ type: "world", id: worldId(recipeOf(from.world)), ground });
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

/** Brings the worker the ground of one settlement after another, with the record of the planet first. */
function bringer(
  { world, atlas, sheet }: PlanetGround,
  send: (message: ToPlanWorker) => void,
): (settlement: number) => void {
  /** The sheet whose ground the worker has. */
  let there: number | null = null;
  function* handOver({ world: { society, ...land } }: Sheet): Generator<void> {
    const planet: PlanetParts["planet"] = { society: world.society, homes: homeBiomes(world) };
    const cells = Int32Array.from(society.history.settlements, ({ cell }) => cell);
    const given: Partial<PlanetParts> = {
      ...(there === null ? { planet } : {}),
      sheet: { ...land, cells },
    };
    for (const [name, value] of Object.entries(given))
      for (const part of inParts(value, [name])) {
        send({ type: "part", part });
        yield;
      }
  }
  let last = Promise.resolve();
  return (settlement) => {
    const plan = atlas.sheetOf[world.society.history.settlements[settlement]!.cell]!;
    const one = async (): Promise<void> => {
      const isNew = plan !== there;
      if (isNew) await quietly(handOver(await sheet(plan)));
      there = plan;
      send({ type: "ground", settlement, isNew });
    };
    last = last
      .then(one)
      .catch((error: unknown) => send({ type: "no-ground", settlement, error: String(error) }));
  };
}
