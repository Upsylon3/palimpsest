import { generateWorld, worldDigest, type WorldSize } from "@palimpsest/core";

self.onmessage = (
  e: MessageEvent<{ id: number; seed: string; size: string; historyYears?: number }>,
) => {
  const { id, seed, size, historyYears } = e.data;
  try {
    const world = generateWorld({
      seed,
      size: size as WorldSize,
      ...(historyYears === undefined ? {} : { historyYears }),
    });
    self.postMessage({ id, digest: worldDigest(world) });
  } catch (error) {
    self.postMessage({ id, error: error instanceof Error ? error.message : String(error) });
  }
};
