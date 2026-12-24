import * as store from "../saves/store.js";
import { createPlanHandler, type ToPlanWorker } from "./plan-worker.js";

const handle = createPlanHandler(
  (message, transfer) => self.postMessage(message, { transfer }),
  store,
);
self.onmessage = (e: MessageEvent<ToPlanWorker>) => void handle(e.data);
