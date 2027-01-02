import { laterSteps } from "../worker/later.js";
import { createTileHandler, type FromTileWorker, type ToTileWorker } from "./tile-worker.js";

const handle = createTileHandler(
  (message, transfer) => self.postMessage(message, { transfer }),
  laterSteps(),
);
self.onmessage = (e: MessageEvent<ToTileWorker>) => handle(e.data);
// The page keeps the scene until this arrives: a worker that never runs leaves it there.
const ready: FromTileWorker = { type: "ready" };
self.postMessage(ready);
