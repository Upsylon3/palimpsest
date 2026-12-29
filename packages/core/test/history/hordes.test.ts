import { beforeAll, describe, expect, it } from "vitest";
import { checkHistoryInvariants } from "../../src/history/invariants";
import { GOVERNMENT, type HistoryEvent } from "../../src/history/types";
import type { World } from "../../src/world/types";
import { worldsWith } from "../world-with";

/** Small worlds with grassland, where hordes gather and meet most of their fates. */
const STEPPES = ["steppe-30", "steppe-84", "steppe-142", "steppe-207"];

const FATES = ["clan left", "clan sworn", "gathered", "scattered", "settled", "shared: clans-part"];

/** What befell the hordes of some worlds. */
function fatesIn(all: readonly World[]): Set<string> {
  const seen = new Set<string>();
  for (const w of all) {
    const hordes = new Set<number>();
    for (const e of w.society.history.events) {
      const why = e.causes.map((c) => (c.kind === "condition" ? c.code : "event"));
      const after = hordes.has(e.realms[1]!);
      if (e.type === "realm-partitioned" && after) seen.add(`shared: ${why[0]}`);
      if (e.type === "vassal-sworn" && after) seen.add("clan sworn");
      if (e.type === "vassal-freed" && after) seen.add("clan left");
      for (const f of e.effects) {
        if (f.kind !== "government") continue;
        if (f.form === GOVERNMENT.horde) {
          hordes.add(f.realm);
          seen.add("gathered");
        } else if (hordes.delete(f.realm)) {
          seen.add(f.form === GOVERNMENT.chiefdom ? "scattered" : "settled");
        }
      }
    }
  }
  return seen;
}

let worlds: World[];
beforeAll(() => {
  const steppe = {
    size: "tiny",
    historyYears: 1200,
    landFraction: 0.65,
    latitudeCenter: 50,
    latitudeSpan: 10,
  } as const;
  worlds = worldsWith(steppe, STEPPES, (all) => {
    const seen = fatesIn(all);
    return all.length >= STEPPES.length && FATES.every((f) => seen.has(f));
  });
}, 120_000);

const causedBy = (w: World, e: HistoryEvent, type: HistoryEvent["type"]): HistoryEvent[] =>
  e.causes.flatMap((c) => {
    const earlier = c.kind === "event" ? w.society.history.events.get(c.event)! : undefined;
    return earlier?.type === type ? [earlier] : [];
  });

describe("hordes", () => {
  it("gather under a leader, are divided when he dies, and end as a chiefdom or a kingdom", () => {
    expect([...fatesIn(worlds)]).toEqual(expect.arrayContaining(FATES));
    for (const w of worlds) {
      for (const e of w.society.history.events) {
        if (!e.effects.some((f) => f.kind === "government" && f.form === GOVERNMENT.horde))
          continue;
        // Hunger drives them together too, but never without a leader.
        const why = e.causes.flatMap((c) => (c.kind === "condition" ? [c.code] : []));
        expect(why).toEqual(["clan-leader", "ruler-trait"]);
      }
    }
  });

  it("never leave a realm without a ruler or a capital, however they end", () => {
    for (const w of worlds) expect(checkHistoryInvariants(w)).toEqual([]);
  });
});

describe("raids", () => {
  it("strike the land of others, and tribute to raiders goes to who raided", () => {
    let raids = 0;
    let bought = 0;
    for (const w of worlds) {
      const { events } = w.society.history;
      for (const e of events) {
        if (e.type === "raid") {
          raids++;
          expect(e.realms[0]).not.toBe(e.realms[1]);
          expect(e.effects.some((f) => f.kind === "loot" && f.realm === e.realms[0])).toBe(true);
        }
        if (e.type !== "treaty-signed") continue;
        for (const raid of causedBy(w, e, "raid")) {
          bought++;
          expect(e.realms).toEqual([raid.realms[1], raid.realms[0]]);
        }
      }
    }
    expect(raids).toBeGreaterThan(100);
    expect(bought).toBeGreaterThan(10);
  });
});
