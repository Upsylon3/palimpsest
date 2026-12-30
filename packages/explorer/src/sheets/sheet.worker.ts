import { laterSteps } from "../worker/later.js";
import { createSheetHandler, type ToSheetWorker } from "./sheet-worker.js";

const handle = createSheetHandler(
  (message, transfer) => self.postMessage(message, { transfer }),
  laterSteps(),
);
self.onmessage = (e: MessageEvent<ToSheetWorker>) => handle(e.data);
