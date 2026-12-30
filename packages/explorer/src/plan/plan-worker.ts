import {
  watersOf,
  withLists,
  type Details,
  type FlatWorld,
  type Plan,
  type World,
} from "@palimpsest/core";
import { context2d, makeCanvas, type AnyCanvas } from "../map/canvas.js";
import { openDetails, type DetailsStore, type TownGround } from "../saves/details.js";
import { putPart, type Part } from "../worker/parts.js";
import { drawPlan, forgetLand } from "./draw/draw-plan.js";
import type { Picture } from "./draw/sheet.js";
import { LastUsed } from "./last-used.js";

/** What the plans of a planet are made from: its record, and the ground of one of its sheets. */
export interface PlanetParts {
  planet: { society: World["society"]; homes: Uint8Array };
  sheet: Omit<FlatWorld, "society"> & {
    /** The cell of each settlement of the planet. */
    cells: Int32Array;
  };
}

/**
 * To the plan worker: the id of the world among the kept ones, with what the towns of a flat one are
 * drawn up from (once, first), that it is kept by now, that no plan is open any more, or a numbered
 * question: a settlement to open, or a picture to draw of one. For a planet also what the worker
 * said it needs: parts of `PlanetParts`, and that a settlement has its ground now, which `isNew`
 * when it came with these parts, or cannot have it.
 */
export type ToPlanWorker =
  | { type: "world"; id: string; ground: TownGround | null }
  | { type: "part"; part: Part }
  | { type: "ground"; settlement: number; isNew: boolean }
  | { type: "no-ground"; settlement: number; error: string }
  | { type: "kept" }
  | { type: "closed" }
  | { type: "open"; question: number; settlement: number }
  | { type: "draw"; question: number; settlement: number; picture: Picture };

/**
 * From it, the answer to a question, or the error where there is none. On a planet it also tells
 * which settlement it needs the ground for, since one that was kept needs none.
 */
export type FromPlanWorker =
  | { type: "answer"; question: number; answer: Details | ImageBitmap }
  | { type: "failed"; question: number; error: string }
  | { type: "needs"; settlement: number };

/** Draws a picture on a canvas of its own. */
export function drawPicture(plan: Plan, picture: Picture): AnyCanvas {
  const { width, height, dpr } = picture;
  const canvas = makeCanvas(Math.round(width * dpr), Math.round(height * dpr));
  const c = context2d(canvas);
  if (c === null) throw new Error("no 2D context for the plan");
  drawPlan(c, plan, picture);
  return canvas;
}

/** The ground of a planet's sheet, with all that happened on the planet. */
function groundFrom({ planet: { society, homes }, sheet }: PlanetParts): TownGround {
  const { cells, ...land } = sheet;
  const { history } = society;
  const settlements = history.settlements.map((s, id) => ({ ...s, cell: cells[id]! }));
  const world = { ...land, society: { ...society, history: { ...history, settlements } } };
  return { world: withLists(world), waters: watersOf(world.geography), homes };
}

/** What the plan worker does with a message, apart from the worker itself. */
export function createPlanHandler(
  post: (message: FromPlanWorker, transfer: Transferable[]) => void,
  store: DetailsStore,
): (message: ToPlanWorker) => Promise<void> {
  let id = "";
  let sayKept = (): void => {};
  const kept = new Promise<void>((resolve) => (sayKept = resolve));

  /** That of a flat world, or of the sheet of a planet that was needed last. */
  let ground: TownGround | null = null;
  let isPlanet = false;
  const parts = {} as PlanetParts;
  const waiting = new Map<number, (ground: TownGround | Error) => void>();
  const groundOf = async (settlement: number): Promise<TownGround> => {
    if (!isPlanet) return ground!;
    const given = new Promise<TownGround | Error>((resolve) => waiting.set(settlement, resolve));
    post({ type: "needs", settlement }, []);
    const it = await given;
    if (it instanceof Error) throw it;
    return it;
  };

  const make = async (settlement: number): Promise<Details> => {
    const { details, keep } = await openDetails(groundOf, id, settlement, store);
    // They belong to a kept world, which may still be on its way into the store.
    void kept
      .then(keep)
      .catch((error: unknown) => console.warn("Palimpsest: this settlement is not kept", error));
    return details;
  };
  const opened = new LastUsed(make);

  return async (message) => {
    if (message.type === "world") {
      ({ id, ground } = message);
      isPlanet = ground === null;
      if (ground !== null) ground = { ...ground, world: withLists(ground.world) };
    } else if (message.type === "part") putPart(parts, message.part);
    else if (message.type === "ground") {
      if (message.isNew) ground = groundFrom(parts);
      waiting.get(message.settlement)?.(ground!);
    } else if (message.type === "no-ground")
      waiting.get(message.settlement)?.(new Error(message.error));
    else if (message.type === "kept") sayKept();
    else if (message.type === "closed") forgetLand();
    else {
      const { question, settlement } = message;
      try {
        const details = await opened.get(settlement);
        if (message.type === "open") return post({ type: "answer", question, answer: details }, []);
        const canvas = drawPicture(details.plan, message.picture) as OffscreenCanvas;
        const answer = canvas.transferToImageBitmap();
        post({ type: "answer", question, answer }, [answer]);
      } catch (error) {
        post({ type: "failed", question, error: String(error) }, []);
      }
    }
  };
}
