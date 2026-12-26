import type { Details, Plan, Waters, World } from "@palimpsest/core";
import { givePaper, type Paper } from "../map/atlas/paper.js";
import { context2d, makeCanvas, type AnyCanvas } from "../map/canvas.js";
import { openDetails, type DetailsStore } from "../saves/details.js";
import { drawPlan, forgetLand } from "./draw/draw-plan.js";
import type { Picture } from "./draw/sheet.js";
import { LastUsed } from "./last-used.js";

/**
 * To the plan worker: the world with the map's shores and rivers, its id among the kept worlds and
 * the paper's texture if it is made by now (once, first), that it is kept by now, that no plan is
 * open any more, or a numbered question: a settlement to open, or a picture to draw of one.
 */
export type ToPlanWorker =
  | { type: "world"; world: World; waters: Waters; id: string; paper: Paper | null }
  | { type: "kept" }
  | { type: "closed" }
  | { type: "open"; question: number; settlement: number }
  | { type: "draw"; question: number; settlement: number; picture: Picture };

/** From it, the answer to a question, or an `error` where there is none. */
export interface FromPlanWorker {
  question: number;
  answer?: Details | ImageBitmap;
  error?: string;
}

/** Draws a picture on a canvas of its own. */
export function drawPicture(plan: Plan, picture: Picture): AnyCanvas {
  const { width, height, dpr } = picture;
  const canvas = makeCanvas(Math.round(width * dpr), Math.round(height * dpr));
  const c = context2d(canvas);
  if (c === null) throw new Error("no 2D context for the plan");
  drawPlan(c, plan, picture);
  return canvas;
}

/** What the plan worker does with a message, apart from the worker itself. */
export function createPlanHandler(
  post: (message: FromPlanWorker, transfer: Transferable[]) => void,
  store: DetailsStore,
): (message: ToPlanWorker) => Promise<void> {
  let world: World;
  let waters: Waters;
  let id = "";
  let sayKept = (): void => {};
  const kept = new Promise<void>((resolve) => (sayKept = resolve));

  const make = async (settlement: number): Promise<Details> => {
    const { details, keep } = await openDetails(world, waters, id, settlement, store);
    // They belong to a kept world, which may still be on its way into the store.
    void kept
      .then(keep)
      .catch((error: unknown) => console.warn("Palimpsest: this settlement is not kept", error));
    return details;
  };
  const opened = new LastUsed(make);

  return async (message) => {
    if (message.type === "world") {
      ({ world, waters, id } = message);
      if (message.paper) givePaper(message.paper);
    } else if (message.type === "kept") sayKept();
    else if (message.type === "closed") forgetLand();
    else {
      const { question, settlement } = message;
      try {
        const details = await opened.get(settlement);
        if (message.type === "open") return post({ question, answer: details }, []);
        const canvas = drawPicture(details.plan, message.picture) as OffscreenCanvas;
        const answer = canvas.transferToImageBitmap();
        post({ question, answer }, [answer]);
      } catch (error) {
        post({ question, error: String(error) }, []);
      }
    }
  };
}
