import { beforeAll, describe, expect, it } from "vitest";
import type { History, HistoryEvent } from "../../src/history/types";
import { generateWorld } from "../../src/world/generate";

/** One standard history (seed `a`, 1 500 years). */
let h: History;
beforeAll(() => {
  h = generateWorld({ seed: "a", size: "standard" }).society.history;
}, 120_000);

const causeOf = (e: HistoryEvent): HistoryEvent | undefined => {
  const cause = e.causes[0]!;
  return cause.kind === "event" ? h.events[cause.event] : undefined;
};

describe("what befalls single settlements", () => {
  it("sieges and sacks come of a battle the army won there that year, before any peace", () => {
    let sieges = 0;
    let sacks = 0;
    for (const e of h.events) {
      if (e.type !== "siege" && e.type !== "settlement-sacked") continue;
      let battle = causeOf(e)!;
      if (battle.type === "siege") {
        // A place that held out is never sacked for it.
        expect(battle.effects[0]).toMatchObject({ kind: "siege", held: false });
        battle = causeOf(battle)!;
      }
      expect(battle).toMatchObject({ type: "battle", year: e.year, province: e.province });
      expect(e.realms).toEqual(battle.realms);
      if (e.type === "siege") sieges++;
      else sacks++;
    }
    expect(Math.min(sieges, sacks)).toBeGreaterThan(20);
  });

  it("what befalls a small place names no realm, so that it never crowds a realm's page", () => {
    const kinds = new Set<string>();
    let small = 0;
    let great = 0;
    for (const e of h.events) {
      if (e.type !== "fire" && e.type !== "flood" && e.type !== "earthquake") continue;
      kinds.add(e.type);
      if (e.notable) great++;
      else {
        small++;
        expect(e.realms).toEqual([]);
      }
      expect(e.settlements.length).toBeLessThanOrEqual(3);
    }
    expect(kinds.size).toBe(3);
    expect(great).toBeGreaterThan(10);
    expect(small).toBeGreaterThan(10 * great);
  });
});
