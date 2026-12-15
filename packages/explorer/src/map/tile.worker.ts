import { createTileHandler, type FromTileWorker, type ToTileWorker } from "./tile-worker.js";

// Steps are chained through a message channel, which (unlike a zero timeout) is not slowed down
// when it repeats, and lets the map's messages in between two tiles.
const channel = new MessageChannel();
let next: (() => void) | null = null;
channel.port1.onmessage = () => {
  const step = next;
  next = null;
  step?.();
};

const handle = createTileHandler(
  (message, transfer) => self.postMessage(message, { transfer }),
  (step) => {
    next = step;
    channel.port2.postMessage(null);
  },
);
self.onmessage = (e: MessageEvent<ToTileWorker>) => handle(e.data);
// The page keeps the scene until this arrives: a worker that never runs leaves it there.
const ready: FromTileWorker = { type: "ready" };
self.postMessage(ready);
