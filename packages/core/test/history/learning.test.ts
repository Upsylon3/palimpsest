import { describe, expect, it } from "vitest";
import { checkHistoryInvariants } from "../../src/history/invariants";
import { stateAt } from "../../src/history/state";
import { generateWorld } from "../../src/world/generate";

describe("schools", () => {
  it("go up in the largest city of a rich realm without one, and help it to new crafts", () => {
    const w = generateWorld({ seed: "isle-10", size: "tiny", historyYears: 2500 });
    expect(checkHistoryInvariants(w)).toEqual([]);
    const h = w.society.history;
    const begun = h.events.filter(
      (e) =>
        e.type === "landmark-begun" &&
        e.causes.some((c) => c.kind === "condition" && c.code === "rich-city"),
    );
    expect(begun.length).toBeGreaterThan(1);
    for (const e of begun) {
      const s = stateAt(h, e.year);
      const [realm, city] = [e.realms[0]!, e.settlements[0]!];
      expect(s.settlementRole[city]).toBe(2);
      const others = h.settlements.filter(
        (x) => s.settlementAlive[x.id] === 1 && s.provinceOwner[x.province] === realm,
      );
      const most = Math.max(...others.map((x) => s.settlementPopulation[x.id]!));
      expect(s.settlementPopulation[city]).toBeGreaterThan(0.7 * most);
    }
    const taught = h.events.flatMap((e) =>
      e.causes.flatMap((c) =>
        c.kind === "condition" && c.code === "school" ? [{ e, school: h.landmarks[c.value]! }] : [],
      ),
    );
    expect(taught.length).toBeGreaterThan(3);
    for (const { e, school } of taught) {
      expect(school.kind).toBe("school");
      expect(stateAt(h, e.year - 1).provinceOwner[school.province]).toBe(e.realms[0]);
    }
  });
});
