import { beforeAll, describe, expect, it } from "vitest";
import { checkHistoryInvariants } from "../../src/history/invariants";
import { GOVERNMENT, type HistoryEvent } from "../../src/history/types";
import { generateWorld } from "../../src/world/generate";
import type { World } from "../../src/world/types";

/** Small worlds with grassland, where hordes gather; the first has all that can become of one. */
const STEPPES = [
  { seed: "steppe-57", latitudeCenter: 50 },
  { seed: "steppe-63", latitudeCenter: 27 },
  { seed: "steppe-32", latitudeCenter: 27 },
];

let worlds: World[];
beforeAll(() => {
  worlds = STEPPES.map((at) =>
    generateWorld({
      ...at,
      size: "tiny",
      historyYears: 1200,
      landFraction: 0.65,
      latitudeSpan: 10,
    }),
  );
}, 120_000);

const causedBy = (w: World, e: HistoryEvent, type: HistoryEvent["type"]): HistoryEvent[] =>
  e.causes.flatMap((c) => {
    const earlier = c.kind === "event" ? w.society.history.events[c.event]! : undefined;
    return earlier?.type === type ? [earlier] : [];
  });

describe("hordes", () => {
  it("gather under a leader, are divided when he dies, and end as a chiefdom or a kingdom", () => {
    const { events } = worlds[0]!.society.history;
    const hordes = new Set<number>();
    const seen = new Set<string>();
    for (const e of events) {
      const why = e.causes.map((c) => (c.kind === "condition" ? c.code : "event"));
      if (e.type === "realm-partitioned" && hordes.has(e.realms[1]!)) seen.add(`shared: ${why[0]}`);
      if (e.type === "vassal-sworn" && hordes.has(e.realms[1]!)) seen.add("clan sworn");
      if (e.type === "vassal-freed" && hordes.has(e.realms[1]!)) seen.add("clan left");
      for (const f of e.effects) {
        if (f.kind !== "government") continue;
        if (f.form === GOVERNMENT.horde) {
          expect(why).toEqual(["clan-leader", "ruler-trait"]);
          hordes.add(f.realm);
          seen.add("gathered");
        } else if (hordes.delete(f.realm)) {
          seen.add(f.form === GOVERNMENT.chiefdom ? "scattered" : "settled");
        }
      }
    }
    expect([...seen].sort()).toEqual([
      "clan left",
      "clan sworn",
      "gathered",
      "scattered",
      "settled",
      "shared: clans-part",
      "shared: partible-law",
    ]);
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
