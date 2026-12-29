import {
  createDetails,
  decodeDetails,
  encodeDetails,
  type Details,
  type FlatWorld,
  type Waters,
} from "@palimpsest/core";
import { pack, unpack } from "./pack.js";

/** What is needed of the store of kept worlds (`store.ts`). */
export type DetailsStore = Pick<typeof import("./store.js"), "readDetails" | "keepDetails">;

/** The details made when the settlement was first opened. */
async function keptDetails(
  id: string,
  settlement: number,
  store: DetailsStore,
): Promise<Details | null> {
  try {
    const packed = await store.readDetails(id, settlement);
    return packed === null ? null : decodeDetails(await unpack(packed));
  } catch (error) {
    // What cannot be read is made again. It stays in the store, for a version that can read it.
    console.warn("Palimpsest: the kept details of a settlement cannot be read", error);
    return null;
  }
}

/**
 * The details of a settlement of the world kept as `id`: those made when it was first opened, so
 * that no later version changes a place the reader knows. When they are made only now, `keep`
 * stores them, for after they are shown.
 */
export async function openDetails(
  world: FlatWorld,
  waters: Waters,
  id: string,
  settlement: number,
  store: DetailsStore,
): Promise<{ details: Details; keep: () => Promise<void> }> {
  const kept = await keptDetails(id, settlement, store);
  if (kept !== null) return { details: kept, keep: () => Promise.resolve() };
  const details = createDetails(world, settlement, waters);
  const keep = async (): Promise<void> =>
    store.keepDetails(id, { settlement, packed: await pack([encodeDetails(details)]) });
  return { details, keep };
}
