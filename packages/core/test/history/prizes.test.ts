import { beforeAll, describe, expect, it } from "vitest";
import { GOODS, craftOpen, sourceOpen } from "../../src/history/goods";
import { landGives } from "../../src/history/prizes";
import { stateAt } from "../../src/history/state";
import type { War } from "../../src/history/types";
import type { World } from "../../src/world/types";
import { worldsWith } from "../world-with";

const forGoods = (world: World): War[] => world.society.history.wars.filter((w) => w.good >= 0);

describe("wars for goods", () => {
  let worlds: World[];
  beforeAll(() => {
    worlds = worldsWith(
      { size: "standard" },
      ["with-0", "with-1"],
      (all) => all.reduce((n, w) => n + forGoods(w).length, 0) >= 20,
      8,
    );
  }, 60_000);

  it("are over what the land has and the attacker has not", () => {
    for (const world of worlds) {
      const h = world.society.history;
      for (const w of forGoods(world)) {
        const good = GOODS[w.good]!;
        const years = [w.started - 1, w.started];
        expect(w.goalKind).toBe("goods");
        for (const p of w.goal)
          expect(years.some((year) => landGives(world, w.good, p, year))).toBe(true);
        // Whatever gave the good before and after the declaration was not the attacker's.
        const lands = [
          ...h.sources
            .filter((s) => s.good === good && years.every((year) => sourceOpen(s, year)))
            .flatMap((s) => s.provinces),
          ...h.crafts
            .filter((c) => c.good === good && years.every((year) => craftOpen(c, year)))
            .map((c) => h.settlements[c.settlement]!.province),
        ];
        const owners = years.map((year) => stateAt(h, year).provinceOwner);
        for (const p of lands) expect(owners.every((o) => o[p] === w.attacker)).toBe(false);
      }
    }
  });

  it("are not settled with an oath", () => {
    for (const world of worlds) {
      const { events } = world.society.history;
      for (const w of forGoods(world)) {
        const peace = events.find((e) => e.type === "peace" && e.wars[0] === w.id);
        const sworn = events.filter(
          (e) =>
            e.causes.some((c) => c.kind === "event" && c.event === peace?.id) &&
            e.effects.some((x) => x.kind === "overlord" && x.overlord === w.attacker),
        );
        expect(sworn).toEqual([]);
      }
    }
  });
});
