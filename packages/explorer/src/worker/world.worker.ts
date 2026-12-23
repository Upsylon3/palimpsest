import * as store from "../saves/store.js";
import { createHandler } from "./handler.js";
import type { ToWorker } from "./protocol.js";

const handle = createHandler((message, transfer) => self.postMessage(message, { transfer }), store);
self.onmessage = (e: MessageEvent<ToWorker>) => void handle(e.data);
