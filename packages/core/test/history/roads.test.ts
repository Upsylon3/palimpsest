import { beforeAll, describe, expect, it } from "vitest";
import { GOODS, sourceOpen } from "../../src/history/goods";
import { bestWay, legsIn, ROAD_RULES, roadCourse } from "../../src/history/roads";
import { stateAt } from "../../src/history/state";
import { chronicleOf } from "../../src/stories/chronicle";
import { DETECTORS } from "../../src/stories/detectors";
import { describePlain } from "../../src/text/describe";
import { roadName } from "../../src/text/roads";
import type { World } from "../../src/world/types";
import { worldWith } from "../world-with";

describe("bestWay", () => {
  const leg = (route: number, a: number, b: number, km: number, weight = 1) => ({
    route,
    a,
    b,
    km,
    weight,
  });

  it("takes the way over which the good counts for the most, and none that is short", () => {
    const main = [leg(0, 1, 2, 600), leg(1, 2, 3, 700), leg(2, 3, 4, 500)];
    // A longer way from 3, on which the good is only a small part of what the routes carry.
    const side = [leg(3, 3, 5, 900, 0.25), leg(4, 5, 6, 900, 0.25)];
    expect(bestWay([...main, ...side])).toMatchObject({ stops: [1, 2, 3, 4], routes: [0, 1, 2] });
    expect(bestWay(main.slice(0, 2))).toBeUndefined();
    expect(bestWay(main.map((l) => ({ ...l, km: 300 })))).toBeUndefined();
  });
});

const soleOwners = (world: World) =>
  DETECTORS.find((d) => d.id === "good.only")!.find(chronicleOf(world));

describe("great roads", () => {
  let world: World;
  beforeAll(() => {
    world = worldWith(
      (w) => w.society.history.roads.length > 3 && soleOwners(w).length > 0,
      ["with-8"],
    );
  }, 180_000);

  it("rise on open routes that carry their good, one of a good at a time", () => {
    const h = world.society.history;
    expect(h.roads.length).toBeGreaterThan(3);
    for (const r of h.roads) {
      const legs = legsIn(h, r.courses[0]!.stops, r.begun);
      expect(legs.length).toBeGreaterThanOrEqual(ROAD_RULES.legs);
      for (const l of legs) {
        expect(l.closed < 0 || l.closed > r.begun, `route ${l.id} of road ${r.id}`).toBe(true);
        const carried = l.cargo.filter((c) => c.year <= r.begun).at(-1)!.goods;
        expect(carried, `route ${l.id} of road ${r.id}`).toContain(r.good);
      }
      const others = h.roads.filter((o) => o.good === r.good && o.id > r.id);
      for (const o of others) expect(r.ended >= 0 && r.ended <= o.begun).toBe(true);
    }
  });

  it("have names of their own, which the chronicle uses", () => {
    const h = world.society.history;
    const names = h.roads.map((r) => roadName(world, r.id));
    expect(new Set(names).size).toBe(names.length);
    for (const e of h.events.filter((x) => x.type === "road-rose")) {
      const road = e.effects[0]!.kind === "road" ? h.roads[e.effects[0]!.road]! : undefined;
      expect(describePlain(world, e)).toContain(roadName(world, road!.id));
      expect(e.settlements).toEqual([
        roadCourse(road!, e.year).stops[0],
        roadCourse(road!, e.year).stops.at(-1),
      ]);
    }
  });

  it("share the map with realms that had all of a good, as their stories say", () => {
    const h = world.society.history;
    for (const { subject, others, from, to } of soleOwners(world)) {
      const good = GOODS[others[0]!.id]!;
      for (let year = from; year < to; year += 20) {
        const { provinceOwner } = stateAt(h, year);
        const open = h.sources.filter((s) => s.good === good && sourceOpen(s, year));
        const lords = open.flatMap((s) => s.provinces.map((p) => provinceOwner[p]));
        expect(new Set(lords), `${good} in ${year}`).toEqual(new Set([subject.id]));
      }
    }
  });
});
