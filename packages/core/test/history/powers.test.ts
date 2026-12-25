import { beforeAll, describe, expect, it } from "vitest";
import { checkHistoryInvariants } from "../../src/history/invariants";
import { stateAt } from "../../src/history/state";
import { GOVERNMENT, type HistoryEvent } from "../../src/history/types";
import { governmentAt } from "../../src/text/entity";
import { generateWorld } from "../../src/world/generate";
import type { World } from "../../src/world/types";

let worlds: World[] = [];
beforeAll(() => {
  worlds = ["isle-10", "isle-106", "isle-281"].map((seed) =>
    generateWorld({ seed, size: "tiny", historyYears: 2500 }),
  );
}, 60_000);

const ofType = (w: World, type: HistoryEvent["type"]): HistoryEvent[] =>
  w.society.history.events.filter((e) => e.type === type);

describe("leagues of cities", () => {
  it("are sworn by cities that were free or rid themselves of a realm, never by its capital", () => {
    let leagues = 0;
    let left = 0;
    for (const w of worlds) {
      expect(checkHistoryInvariants(w)).toEqual([]);
      const h = w.society.history;
      for (const e of ofType(w, "league-formed")) {
        leagues++;
        left += e.realms.length - 1;
        const [league] = e.realms as [number];
        const before = stateAt(h, e.year - 1);
        const after = stateAt(h, e.year);
        expect(after.realmGovernment[league]).toBe(GOVERNMENT.league);
        expect(e.settlements.length).toBeGreaterThanOrEqual(3);
        for (const city of e.settlements) {
          const { province } = h.settlements[city]!;
          const owner = before.provinceOwner[province]!;
          const free = before.realmGovernment[owner] === GOVERNMENT.cityState;
          expect(free || before.realmCapital[owner] !== city).toBe(true);
          if (!free) expect(e.realms).toContain(owner);
        }
      }
    }
    expect(leagues).toBeGreaterThan(5);
    expect(left).toBeGreaterThan(0);
  });

  it("choose a head of no house, who makes way after nine years or dies in office", () => {
    let terms = 0;
    for (const w of worlds) {
      const h = w.society.history;
      for (const r of h.reigns) {
        if (r.dynasty >= 0 || governmentAt(h, r.realm, r.start) !== GOVERNMENT.league) continue;
        expect(h.characters[r.ruler]!.dynasty).toBe(-1);
        const years = (r.end < 0 ? h.years : r.end) - r.start;
        expect(years).toBeLessThanOrEqual(9);
        if (years === 9 && h.characters[r.ruler]!.died !== r.end) terms++;
      }
    }
    expect(terms).toBeGreaterThan(20);
  });
});

describe("temple states", () => {
  it("keep the holy city of a faith and hold to it for as long as the priests rule", () => {
    let temples = 0;
    for (const w of worlds) {
      const h = w.society.history;
      for (const e of h.events) {
        const made = e.effects.find((f) => f.kind === "government" && f.form === GOVERNMENT.temple);
        if (made === undefined) continue;
        temples++;
        const realm = e.realms[0]!;
        const s = stateAt(h, e.year);
        const faith = s.realmReligion[realm]!;
        expect(h.religions[faith]!.holySites[0]).toBe(s.realmCapital[realm]);
        for (let y = e.year; y <= h.years; y += 40) {
          const then = stateAt(h, y);
          if (then.realmAlive[realm] !== 1 || then.realmGovernment[realm] !== GOVERNMENT.temple)
            break;
          expect(then.realmReligion[realm]).toBe(faith);
        }
      }
    }
    expect(temples).toBeGreaterThan(2);
  });
});
