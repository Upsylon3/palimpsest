import { vi } from "vitest";

/**
 * Has `new Worker` give a worker that runs here, one message at a time, and gets and gives copies
 * as a real one does. `handler` makes what it does with a message.
 */
export function workersHere<To, From>(
  handler: (post: (message: From) => void) => (message: To) => unknown,
): void {
  class WorkerHere {
    onmessage: ((e: { data: From }) => void) | null = null;
    private isOver = false;
    private readonly handle = handler((message) => {
      if (!this.isOver) this.onmessage?.({ data: structuredClone(message) });
    });
    postMessage(message: To): void {
      const copy = structuredClone(message);
      setImmediate(() => !this.isOver && this.handle(copy));
    }
    terminate(): void {
      this.isOver = true;
    }
  }
  vi.stubGlobal("Worker", WorkerHere);
  vi.stubGlobal("window", { location: { search: "" } });
}
