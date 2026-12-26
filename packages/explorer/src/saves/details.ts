import {
  createDetails,
  decodeDetails,
  encodeDetails,
  type Details,
  type Waters,
  type World,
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

/** The narrowest river that the map shows, metres: what is less is a brook of the plan's own. */
const RIVER = 7;

/**
 * The details of a settlement of the world kept as `id`: those made when it was first opened, so
 * that no later version changes a place the reader knows. When they are made only now, `keep`
 * stores them, for after they are shown. One kind of place is made anew, once: what lies by the
 * water and was opened before 1.4.0, when plans made up shores and rivers that the map has not.
 */
export async function openDetails(
  world: World,
  waters: Waters,
  id: string,
  settlement: number,
  store: DetailsStore,
): Promise<{ details: Details; keep: () => Promise<void> }> {
  const kept = await keptDetails(id, settlement, store);
  if (kept !== null) {
    const { at, ground } = kept.plan;
    const isPlaced = at[0] >= 0;
    if (isPlaced || !(ground.shore || ground.rivers.some((r) => r.width >= RIVER))) {
      // Inland the middle of the plan has always been the middle of the settlement's cell.
      const { mesh } = world.geography;
      const { cell } = world.society.history.settlements[settlement]!;
      if (!isPlaced) kept.plan.at = [mesh.x[cell]! * 1000, mesh.y[cell]! * 1000];
      return { details: kept, keep: () => Promise.resolve() };
    }
  }
  const details = createDetails(world, settlement, waters);
  const keep = async (): Promise<void> =>
    store.keepDetails(id, { settlement, packed: await pack(encodeDetails(details)) });
  return { details, keep };
}
