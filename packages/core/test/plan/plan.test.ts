import { beforeAll, describe, expect, it } from "vitest";
import type { World } from "../../src";
import { generateWorld } from "../../src";
import { GOODS } from "../../src/history/goods";
import { meets, middleOf, overlap, type Point } from "../../src/plan/geometry";
import { housesFor } from "../../src/plan/life";
import { createPlan, farmedIn, streetsIn, type Plan } from "../../src/plan/plan";
import { recordOf, type Act } from "../../src/plan/record";
import { createDetails } from "../../src/plan/details";
import { plainText } from "../../src/text/parts";
import { cropAt, placesOn, plotAt } from "../../src/text/plan";

let world: World;
/** A dozen settlements of all sizes, the largest that ever was among them. */
let plans: Plan[];

beforeAll(() => {
  world = generateWorld({ seed: "a", size: "tiny" });
  const byPeak = world.society.history.settlements
    .map(({ id }) => ({ id, most: Math.max(...recordOf(world, id).people) }))
    .sort((a, b) => b.most - a.most || a.id - b.id);
  const step = Math.max(1, Math.floor(byPeak.length / 11));
  plans = byPeak.filter((_, i) => i % step === 0).map(({ id }) => createPlan(world, id));
}, 60_000);

const standing = (plan: Plan, year: number): number[] =>
  [...plan.houseLot.keys()].filter((i) => plan.houseFrom[i]! <= year && plan.houseTo[i]! > year);

function corners(plan: Plan, lot: number): Point[] {
  const [x, y, u, v, front, depth] = plan.lots.subarray(lot * 6, lot * 6 + 6) as unknown as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  const at = (a: number, b: number): Point => [x + u * a - v * b, y + v * a + u * b];
  return [at(-front / 2, 0), at(front / 2, 0), at(front / 2, depth), at(-front / 2, depth)];
}

/** The years in which a settlement still builds again what it lost. */
function mending(id: number): (year: number) => boolean {
  const losses = recordOf(world, id).acts.filter((a) => a.kind === "damage");
  return (year) => losses.some((a) => year >= a.year && year < a.year + 12);
}

describe("the plan of a settlement", () => {
  it("is the same whenever it is drawn", () => {
    const plan = plans[3]!;
    expect(createPlan(world, plan.settlement)).toEqual(plan);
  });

  it("has the coast and the rivers of its place, and roads that lead out of it", () => {
    const { geography } = world;
    let coasts = 0;
    for (const plan of plans) {
      const { cell } = world.society.history.settlements[plan.settlement]!;
      const river = geography.hydrology.rivers.some((r) => r.cells.includes(cell));
      if (river)
        expect(plan.ground.rivers.length, `rivers of ${plan.settlement}`).toBeGreaterThan(0);
      if (plan.ground.shore) coasts++;
      for (const road of plan.roads) {
        const [x, y] = road.line.at(-1)!;
        expect(Math.max(Math.abs(x), Math.abs(y))).toBeGreaterThan(plan.half * 0.95);
      }
    }
    expect(coasts).toBeGreaterThan(0);
  });

  it("puts no house in the water, and none on another", () => {
    for (const plan of plans) {
      const { cells, sea, shore } = plan.ground;
      const step = (2 * plan.half) / cells;
      const now = standing(plan, Math.min(plan.end - 1, world.society.history.years));
      const lots = now.map((i) => corners(plan, plan.houseLot[i]!));
      const wet = lots.filter(([a, , c]) => {
        const x = (a![0] + c![0]) / 2;
        const y = (a![1] + c![1]) / 2;
        const at =
          Math.round((y + plan.half) / step) * (cells + 1) + Math.round((x + plan.half) / step);
        return shore && sea[at]! / 4 > step;
      });
      expect(wet, `houses of ${plan.settlement} in the water`).toEqual([]);
      const row = lots
        .map((l) => ({
          l,
          x: Math.min(...l.map((p) => p[0])),
          to: Math.max(...l.map((p) => p[0])),
        }))
        .sort((a, b) => a.x - b.x);
      let crossing = 0;
      row.forEach((a, i) => {
        for (let j = i + 1; j < row.length && row[j]!.x < a.to; j++)
          if (overlap(a.l, row[j]!.l, 0.6)) crossing++;
      });
      expect(crossing, `houses of ${plan.settlement} on others`).toBe(0);
    }
  });

  it("leads its walls round its buildings, not through them", () => {
    let walls = 0;
    for (const plan of plans)
      for (const { polygon, phases, until } of plan.walls) {
        walls++;
        const cut = plan.works.filter(({ from, to, at: [x, y], dir: [u, v], long, wide }) => {
          const at = (a: number, b: number): Point => [
            x + (u * a * long - v * b * wide) / 2,
            y + (v * a * long + u * b * wide) / 2,
          ];
          const box = [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)];
          return from < until && to > phases[0]!.year && meets(polygon, box, 0);
        });
        expect(
          cut.map((w) => w.kind),
          `buildings of ${plan.settlement} in its walls`,
        ).toEqual([]);
      }
    expect(walls).toBeGreaterThan(0);
  });

  it("has as many houses as its people need, in every year", () => {
    const { years } = world.society.history;
    for (const plan of plans) {
      const mends = mending(plan.settlement);
      for (let year = plan.founded; year < Math.min(plan.end, years); year += 9) {
        if (mends(year)) continue;
        const need = housesFor(plan.people[year - plan.founded]!);
        const houses = standing(plan, year).length;
        // On a small island a town may run out of plots.
        if (houses < need && houses === plan.lots.length / 6) continue;
        const off = Math.abs(houses - need);
        expect(off, `${plan.settlement} in ${year}, ${need} houses`).toBeLessThanOrEqual(
          1 + need * 0.05,
        );
      }
    }
  });

  it("loses the houses a disaster took, and has none before its founding", () => {
    const worst = world.society.history.settlements
      .flatMap(({ id }) =>
        recordOf(world, id)
          .acts.filter((a): a is Act & { kind: "damage" } => a.kind === "damage")
          .map((act) => ({ id, act })),
      )
      .sort((a, b) => b.act.share - a.act.share)[0]!;
    const plan = createPlan(world, worst.id);
    const { act } = worst;
    const before = standing(plan, act.year - 1);
    const lost = before.filter(
      (i) => plan.houseTo[i] === act.year && plan.houseEnd[i] === act.event,
    );
    expect(lost.length / before.length).toBeGreaterThan(act.share * 0.8);
    // Most of them stand again a generation later, or the people have gone.
    const later = standing(plan, Math.min(plan.end - 1, act.year + 15));
    expect(later.filter((i) => plan.houseFrom[i]! >= act.year).length).toBeGreaterThan(0);
    expect(standing(plan, plan.founded - 1)).toEqual([]);
    expect(Math.max(...streetsIn(plan, plan.founded - 1))).toBe(0);
  });

  it("shows how its people lives: tents of herders, towers on a height of hill people", () => {
    const steppe = generateWorld({ seed: "look-39", size: "tiny" });
    const { peoples, history } = steppe.society;
    const homes = { herding: new Set<string>(), hills: new Set<string>() };
    const rise: number[] = [];
    for (const { id, people } of history.settlements) {
      const { subsistence: way } = peoples[people]!.culture;
      if (way !== "herding" && way !== "hills") continue;
      const plan = createPlan(steppe, id);
      const year = Math.min(plan.end - 1, history.years);
      for (const i of standing(plan, year)) {
        const [a, , c] = corners(plan, plan.houseLot[i]!);
        homes[way].add(plotAt(plan, (a![0] + c![0]) / 2, (a![1] + c![1]) / 2, year)!.label);
      }
      if (way !== "hills") continue;
      const { cells, high } = plan.ground;
      const at = (x: number, y: number): number => {
        const [i, j] = [x, y].map((v) => Math.round(((v + plan.half) / plan.half / 2) * cells));
        return high[j! * (cells + 1) + i!]! / 4;
      };
      const [x, y] = plan.core;
      const round = [-450, 0, 450].flatMap((u) => [-450, 0, 450].map((v) => at(x + u, y + v)));
      rise.push(at(x, y) - round.reduce((sum, h) => sum + h, 0) / 9);
    }
    expect(homes.herding).toContain("Tents");
    expect(homes.hills).toContain("Tower house");
    expect(rise.filter((m) => m > 10).length / rise.length).toBeGreaterThan(0.8);
  });

  it("grows what its land and its weavers sell, and shows where they work", () => {
    const trading = generateWorld({ seed: "d", size: "tiny" });
    const weavers = trading.society.history.crafts.find((c) => c.good === "cloth")!;
    const details = createDetails(trading, weavers.settlement);
    const { plan } = details;
    // Vines and olives are as old as the place, flax comes with the weavers.
    const since = Object.fromEntries(plan.crops.map((c) => [c.kind, c.from]));
    expect(since).toMatchObject({
      vines: plan.founded,
      olives: plan.founded,
      flax: weavers.since,
    });
    const sold = plan.fieldCrop.filter((c) => c > 0).length / plan.fields.length;
    expect(sold).toBeGreaterThan(0.2);
    expect(sold).toBeLessThan(0.7);
    // A click on a field with flax tells so once the weavers are there, and not before.
    const flax = plan.crops.findIndex((c) => c.kind === "flax") + 1;
    const [x, y] = middleOf(
      plan.fields.find(
        (f, i) =>
          plan.fieldCrop[i] === flax &&
          plan.fieldUntil[i]! >= plan.end &&
          f.reach <= farmedIn(plan, weavers.since),
      )!.corners,
    );
    expect(cropAt(plan, x, y, weavers.since)?.label).toBe("Flax field");
    expect(cropAt(plan, x, y, weavers.since - 1)).toBeNull();
    const hall = plan.works.find((w) => w.kind === "workshop" && GOODS[w.of] === "cloth")!;
    expect([hall.from, hall.to]).toEqual([weavers.since, plan.end]);
    const said = placesOn(trading, details).find((p) => p.label === "Cloth hall")!;
    expect(plainText(said.note)).toBe(`Weavers have worked here since ${weavers.since}.`);
  });
});
