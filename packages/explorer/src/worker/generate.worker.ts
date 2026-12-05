import { createHandler } from "./handler.js";
import type { ToWorker } from "./protocol.js";

const handle = createHandler((message, transfer) => self.postMessage(message, { transfer }));
self.onmessage = (e: MessageEvent<ToWorker>) => handle(e.data);
