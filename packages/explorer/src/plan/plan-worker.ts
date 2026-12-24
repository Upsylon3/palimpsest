import type { Details, Plan, World } from "@palimpsest/core";
import { context2d, makeCanvas, type AnyCanvas } from "../map/canvas.js";
import { openDetails, type DetailsStore } from "../saves/details.js";
import { drawPlan } from "./draw/draw-plan.js";
import type { Picture } from "./draw/sheet.js";

/**
 * To the plan worker: the world and its id among the kept worlds (once, first), that it is kept by
 * now, a settlement to open, or a picture to draw of the one opened last.
 */
export type ToPlanWorker =
  | { type: "world"; world: World; id: string }
  | { type: "kept" }
  | { type: "open"; settlement: number }
  | { type: "draw"; picture: Picture };

/** From it, one answer to each question, in their order, and an `error` where there is none. */
export type FromPlanWorker =
  | { type: "opened"; details?: Details; error?: string }
  | { type: "drawn"; bitmap?: ImageBitmap; error?: string };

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
  let id = "";
  let plan: Plan;
  let sayKept = (): void => {};
  const kept = new Promise<void>((resolve) => (sayKept = resolve));

  return async (message) => {
    switch (message.type) {
      case "world":
        ({ world, id } = message);
        return;
      case "kept":
        sayKept();
        return;
      case "open":
        try {
          const { details, keep } = await openDetails(world, id, message.settlement, store);
          plan = details.plan;
          post({ type: "opened", details }, []);
          // They belong to a kept world, which may still be on its way into the store.
          await kept;
          await keep().catch((error: unknown) =>
            console.warn("Palimpsest: this settlement is not kept", error),
          );
        } catch (error) {
          post({ type: "opened", error: String(error) }, []);
        }
        return;
      case "draw":
        try {
          const canvas = drawPicture(plan, message.picture) as OffscreenCanvas;
          const bitmap = canvas.transferToImageBitmap();
          post({ type: "drawn", bitmap }, [bitmap]);
        } catch (error) {
          post({ type: "drawn", error: String(error) }, []);
        }
    }
  };
}
