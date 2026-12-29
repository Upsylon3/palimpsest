import { beforeAll, describe, expect, it } from "vitest";
import { checkHistoryInvariants } from "../../src/history/invariants";
import { ownersOf } from "../../src/history/owners";
import { stateAt } from "../../src/history/state";
import type { World } from "../../src/world/types";
import { worldsWith } from "../world-with";

/** Small worlds in which treasures were made, taken, given and dug up again. */
let worlds: World[];
beforeAll(() => {
  worlds = worldsWith({ size: "tiny", historyYears: 2500 }, [], (all) => {
    const types = new Set(
      all.flatMap((w) => w.society.history.events.map((e) => e.type as string)),
    );
    return ["made", "taken", "given", "found"].every((t) => types.has(`treasure-${t}`));
  });
}, 180_000);

describe("treasures", () => {
  it("lie in one place at a time and belong to whoever holds it", () => {
    let seen = 0;
    for (const w of worlds) {
      expect(checkHistoryInvariants(w)).toEqual([]);
      const h = w.society.history;
      for (const t of h.treasures) {
        t.stays.forEach((s, i) => {
          expect(h.events.get(s.event)!.year).toBe(s.from);
          expect(s.from).toBeGreaterThanOrEqual(t.stays[i - 1]?.until ?? t.made);
        });
        for (const o of ownersOf(h, t)) {
          const until = o.until < 0 ? h.years : o.until - 1;
          if (o.religion >= 0 || until < o.from) continue;
          seen++;
          const { province } = h.settlements[o.settlement]!;
          expect(stateAt(h, until).provinceOwner[province], `treasure ${t.id}`).toBe(o.realm);
        }
      }
    }
    expect(seen).toBeGreaterThan(5);
  });

  it("tell of every change of hands in an event that names them", () => {
    for (const w of worlds) {
      const h = w.society.history;
      for (const e of h.events) {
        if (!e.type.startsWith("treasure-")) continue;
        const t = h.treasures[e.subjects[0]!.id]!;
        expect(e.subjects[0]!.kind).toBe("treasure");
        if (e.type === "treasure-stolen" || e.type === "treasure-lost") {
          const last = t.stays.find((s) => s.until === e.year);
          expect(last?.settlement, `event ${e.id}`).toBe(e.settlements[0]);
        } else expect(t.stays.map((s) => s.event)).toContain(e.id);
      }
    }
  });
});
