import { generateWorld } from "@palimpsest/core";
import { describe, expect, it } from "vitest";
import { keptWorldOf, surplus, worldId, type KeptWorld } from "../src/saves/kept-world.js";
import { decodeView, encodeView } from "../src/ui/share.js";

describe("kept worlds", () => {
  it("a link leads to the very world it was copied from", () => {
    const world = generateWorld({ seed: "a/b “é” & 🌍", size: "tiny" });
    const kept = keptWorldOf(world);
    const { seed, size, years, version } = kept;
    const link = decodeView(encodeView({ seed, size, years, version, year: 12 }))!;
    expect(worldId(link)).toBe(kept.id);
    for (const other of [{ version: "0.3.0" }, { size: "deep" }, { years: 500 }, { seed: "a/b" }]) {
      expect(worldId({ ...link, ...other } as typeof link)).not.toBe(kept.id);
    }
  });

  it("lets go of all but the five opened last, and never of a saved one", () => {
    const world = (opened: number, saved = false): KeptWorld => ({
      ...{ id: `w${opened}`, name: "", seed: "", size: "tiny", years: 400, version: "" },
      ...{ picture: null, opened, saved },
    });
    const five = [30, 10, 50, 40, 20].map((t) => world(t));
    expect(surplus(five)).toEqual([]);
    expect(surplus([world(60), ...five, world(1, true), world(5)])).toEqual(["w10", "w5"]);
  });
});
