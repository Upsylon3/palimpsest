import { decodeDetails, encodeDetails, generateWorld, watersOf } from "@palimpsest/core";
import { describe, expect, it } from "vitest";
import { openDetails, type DetailsStore } from "../src/saves/details.js";
import { pack, unpack } from "../src/saves/pack.js";

describe("the details of a settlement", () => {
  const kept = new Map<number, ArrayBuffer>();
  const store: DetailsStore = {
    readDetails: async (_id, settlement) => kept.get(settlement) ?? null,
    keepDetails: async (_id, { settlement, packed }) => void kept.set(settlement, packed),
  };
  const world = generateWorld({ seed: "details", size: "tiny" });
  const waters = watersOf(world.geography);
  const open = (settlement: number) => openDetails(world, waters, "a world", settlement, store);
  /** Keeps what is there of a settlement as if another version had drawn only one street of it. */
  const drawnElse = async (settlement: number, at?: [number, number]): Promise<void> => {
    const other = decodeDetails(await unpack(kept.get(settlement)!));
    other.plan.streets.length = 1;
    other.plan.at = at ?? other.plan.at;
    kept.set(settlement, await pack(encodeDetails(other)));
  };

  it("stay as they were when it was first opened, whatever would be made of it today", async () => {
    const first = await open(3);
    expect(first.details.plan.settlement).toBe(3);
    await first.keep();
    expect((await open(3)).details).toEqual(first.details);

    await drawnElse(3);
    expect((await open(3)).details.plan.streets).toHaveLength(1);

    // What cannot be read is made again, rather than the place never opening any more.
    kept.set(3, new ArrayBuffer(12));
    expect((await open(3)).details).toEqual(first.details);
  }, 60_000);

  it("are made anew once for a place by the water whose plan had a shore of its own", async () => {
    // Settlement 3 stands on a shore, 11 far from any water of the map.
    const [byWater, inland] = [await open(3), await open(11)];
    for (const { details, keep } of [byWater, inland]) {
      await keep();
      await drawnElse(details.plan.settlement, [-1, -1]);
    }
    expect((await open(3)).details).toEqual(byWater.details);
    const { streets, at } = (await open(11)).details.plan;
    expect(streets).toHaveLength(1);
    expect(
      Math.hypot(at[0] - inland.details.plan.at[0], at[1] - inland.details.plan.at[1]),
    ).toBeLessThan(0.1);
  }, 60_000);
});
