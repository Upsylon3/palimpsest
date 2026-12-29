import { beforeAll, describe, expect, it } from "vitest";
import { placesStruck } from "../../src/history/places";
import { stateAt } from "../../src/history/state";
import type { History, HistoryEvent } from "../../src/history/types";
import { generateWorld } from "../../src/world/generate";

/** One standard history (1 500 years), of a world where the ground shakes too. */
let h: History;
beforeAll(() => {
  h = generateWorld({ seed: "t18", size: "standard" }).society.history;
}, 120_000);

const causeOf = (e: HistoryEvent): HistoryEvent | undefined => {
  const cause = e.causes[0]!;
  return cause.kind === "event" ? h.events.get(cause.event) : undefined;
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
    expect(small).toBeGreaterThan(3 * great);
  });
});

describe("what towns become", () => {
  it("newcomers build a quarter when something drove them out of their homes or opened the land", () => {
    let refugees = 0;
    let settlers = 0;
    for (const e of h.events) {
      const f = e.effects[0];
      if (f?.kind !== "quarter" || f.quarter !== "newcomers") continue;
      const why = causeOf(e)!;
      if (f.of < 0) {
        // Settlers of the people whose realm had taken the land.
        expect(why.type).toBe("province-conquered");
        expect(e.peoples).toEqual([h.realms[why.realms[0]!]!.people]);
        settlers++;
        continue;
      }
      const left = why.type === "settlement-abandoned" ? why.settlements : placesStruck(why);
      expect(left).toContain(f.of);
      expect(e.settlements).toEqual([f.settlement, f.of]);
      expect(e.year - why.year).toBeLessThanOrEqual(5);
      refugees++;
    }
    expect(Math.min(refugees, settlers)).toBeGreaterThan(10);
  });

  it("a younger town outgrows the oldest of its province now and then", () => {
    const now = stateAt(h, h.years);
    /** Per province, the people of its living settlements, the oldest first. */
    const places = new Map<number, number[]>();
    for (const s of h.settlements) {
      if (now.settlementAlive[s.id] !== 1) continue;
      const list = places.get(s.province) ?? [];
      places.set(s.province, [...list, now.settlementPopulation[s.id]!]);
    }
    const several = [...places.values()].filter((people) => people.length > 1);
    const outgrown = several.filter((people) => Math.max(...people) > people[0]!);
    expect(outgrown.length).toBeGreaterThan(0);
    expect(outgrown.length).toBeLessThan(several.length / 3);
  });
});
