import { generateWorld, type WorldSize } from "@palimpsest/core";
import { describe, expect, it } from "vitest";
import { keptWorldOf, surplus, worldId, type KeptWorld } from "../src/saves/kept-world.js";
import { decodeView, encodeView } from "../src/ui/share.js";

describe("kept worlds", () => {
  it("a link leads to the very world it was copied from", () => {
    const input = { seed: "a/b “é” & 🌍", size: "tiny", historyYears: 100 } as const;
    const [plain, dry] = [{}, { landFraction: 0.6, turbulence: 0.9 }].map((chosen) =>
      keptWorldOf(generateWorld({ ...input, ...chosen })),
    ) as [KeptWorld, KeptWorld];
    for (const kept of [plain, dry]) {
      const { seed, size, years, chosen, version } = kept;
      const recipe = { seed, size, years, ...(chosen ? { chosen } : {}), version };
      const link = decodeView(encodeView({ ...recipe, year: 12 }))!;
      expect(worldId(link)).toBe(kept.id);
      const others = [{ version: "0.3.0" }, { size: "deep" }, { years: 500 }, { seed: "a/b" }];
      for (const other of [...others, { chosen: { turbulence: 0.2 } }]) {
        expect(worldId({ ...link, ...other } as typeof link)).not.toBe(kept.id);
      }
    }
    // The worlds that earlier versions kept have ids of this form.
    expect(plain.id).toBe(`${plain.version}/tiny/100/${input.seed}`);
    expect(dry.chosen).toEqual({ landFraction: 0.6, turbulence: 0.9 });
  });

  const world = (opened: number, saved = false, size: WorldSize = "tiny"): KeptWorld => ({
    ...{ id: `w${opened}`, name: "", seed: "", size, years: 400, version: "" },
    ...{ picture: null, opened, saved },
  });

  it("lets go of all but the five opened last, and never of a saved one", () => {
    const five = [30, 10, 50, 40, 20].map((t) => world(t));
    expect(surplus(five)).toEqual([]);
    expect(surplus([world(60), ...five, world(1, true), world(5)])).toEqual(["w10", "w5"]);
  });

  it("keeps the last two planets nobody saved, besides the last five other worlds", () => {
    const sixWorlds = [30, 10, 50, 40, 20, 60].map((t) => world(t));
    const threePlanets = [25, 5, 35].map((t) => world(t, false, "planet"));
    expect(surplus([...sixWorlds, ...threePlanets]).sort()).toEqual(["w10", "w5"]);
  });
});
