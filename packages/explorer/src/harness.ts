// The end-to-end tests' page: it generates a world in a worker and returns the world's digest, so
// the browsers' digests can be compared with Node's, and hands out the store of kept worlds. Not
// part of the production build.
import * as store from "./saves/store.js";

declare global {
  interface Window {
    harnessDigest(seed: string, size: string, historyYears?: number): Promise<string>;
    harnessStore: typeof store;
  }
}

window.harnessStore = store;

let nextId = 1;

window.harnessDigest = (seed, size, historyYears) =>
  new Promise<string>((resolve, reject) => {
    const id = nextId++;
    const worker = new Worker(new URL("./harness.worker.ts", import.meta.url), { type: "module" });
    const end = (settle: () => void): void => {
      worker.terminate();
      settle();
    };
    worker.onmessage = (e: MessageEvent<{ id: number; digest?: string; error?: string }>) => {
      if (e.data.id !== id) return;
      if (e.data.digest !== undefined) {
        const digest = e.data.digest;
        end(() => resolve(digest));
      } else {
        end(() => reject(new Error(e.data.error)));
      }
    };
    worker.onerror = (e) => end(() => reject(new Error(e.message || "The harness worker failed")));
    worker.postMessage({ id, seed, size, historyYears });
  });
