import { beforeAll, describe, expect, it } from "vitest";
import { CRAFTS, craftLand } from "../../src/history/crafts";
import { CONTACT, INNOVATION, INNOVATIONS } from "../../src/history/innovations";
import type { ConditionCode, HistoryEvent } from "../../src/history/types";
import type { World } from "../../src/world/types";
import { countEvents, worldsWith } from "../world-with";

const says = (e: HistoryEvent, ...codes: ConditionCode[]): boolean =>
  e.causes.some((c) => c.kind === "condition" && codes.includes(c.code));

/** Small worlds of 2 500 years where towns were sacked for their masters and secrets got out. */
describe("what towns make", () => {
  let worlds: World[];
  beforeAll(() => {
    worlds = worldsWith(
      { size: "tiny", historyYears: 2500 },
      ["isle-35", "isle-68", "isle-46"],
      (all) =>
        all.length > 2 && countEvents(all, (e) => says(e, "craftsmen-taken", "craftsmen-fled")) > 3,
    );
  }, 120_000);

  it("comes of land that has what it takes, in a realm that knows how", () => {
    for (const world of worlds) {
      const { crafts, events, settlements } = world.society.history;
      const known = new Map<number, number>();
      for (const e of events) {
        for (const f of e.effects)
          if (f.kind === "innovation")
            known.set(f.realm, (known.get(f.realm) ?? 0) | (1 << f.innovation));
        const f = e.effects[0];
        if (e.type !== "craft-begun" || f?.kind !== "craft") continue;
        const craft = crafts[f.craft]!;
        const def = CRAFTS.find((c) => c.good === craft.good)!;
        expect(craftLand(world, def, settlements[craft.settlement]!.province)).toBe(true);
        if (def.takes === null || !says(e, "craftsmen-came", "craftsmen-called")) continue;
        expect((known.get(e.realms[0]!)! >>> INNOVATION[def.takes]) & 1, `event ${e.id}`).toBe(1);
      }
    }
  });

  it("moves on with its masters when a town is sacked", () => {
    let moved = 0;
    for (const world of worlds) {
      const { crafts, events } = world.society.history;
      for (const e of events) {
        if (e.type !== "craft-begun" || !says(e, "craftsmen-taken", "craftsmen-fled")) continue;
        const f = e.effects[0]!;
        const craft = crafts[f.kind === "craft" ? f.craft : -1]!;
        const before = crafts[craft.from]!;
        expect([before.good, before.until]).toEqual([craft.good, craft.since]);
        const sack = e.causes.find((c) => c.kind === "event")!;
        expect(events.get(sack.kind === "event" ? sack.event : -1)!.settlements[0]).toBe(
          before.settlement,
        );
        moved++;
      }
    }
    expect(moved).toBeGreaterThan(3);
  });

  it("stays a secret that no neighbour learns by looking on, until it is out", () => {
    let kept = 0;
    for (const { society } of worlds) {
      const { events, innovations } = society.history;
      for (const e of events) {
        if (e.type !== "innovation-adopted") continue;
        for (const f of e.effects) {
          if (f.kind !== "innovation" || INNOVATIONS[f.innovation]!.secret !== true) continue;
          const { out } = innovations[f.innovation]!;
          if (out >= 0 && e.year > out) continue;
          const seen = e.causes.some(
            (c) => c.kind === "condition" && c.code === "contact" && c.value !== CONTACT.land,
          );
          // In the very year it is out, the first may look on.
          if (e.year !== out) expect(seen, `event ${e.id}`).toBe(false);
          kept++;
        }
      }
    }
    expect(kept).toBeGreaterThan(3);
  });
});
