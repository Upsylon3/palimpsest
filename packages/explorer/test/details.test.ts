import { decodeDetails, encodeDetails, generateWorld } from "@palimpsest/core";
import { describe, expect, it } from "vitest";
import { openDetails, type DetailsStore } from "../src/saves/details.js";
import { pack, unpack } from "../src/saves/pack.js";

describe("the details of a settlement", () => {
  it("stay as they were when it was first opened, whatever would be made of it today", async () => {
    const kept = new Map<number, ArrayBuffer>();
    const store: DetailsStore = {
      readDetails: async (_id, settlement) => kept.get(settlement) ?? null,
      keepDetails: async (_id, { settlement, packed }) => void kept.set(settlement, packed),
    };
    const world = generateWorld({ seed: "details", size: "tiny" });
    const first = await openDetails(world, "a world", 3, store);
    expect(first.details.plan.settlement).toBe(3);
    await first.keep();
    expect((await openDetails(world, "a world", 3, store)).details).toEqual(first.details);

    // As if a later version drew this place in another way: the reader still gets the first one.
    const older = decodeDetails(await unpack(kept.get(3)!));
    older.plan.streets.length = 1;
    kept.set(3, await pack(encodeDetails(older)));
    expect((await openDetails(world, "a world", 3, store)).details.plan.streets).toHaveLength(1);

    // What cannot be read is made again, rather than the place never opening any more.
    kept.set(3, new ArrayBuffer(12));
    expect((await openDetails(world, "a world", 3, store)).details).toEqual(first.details);
  }, 60_000);
});
