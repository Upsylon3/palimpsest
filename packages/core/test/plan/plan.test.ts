import { beforeAll, describe, expect, it } from "vitest";
import type { FlatWorld } from "../../src";
import { generateWorld } from "../../src";
import { asksAt } from "../../src/history/asks";
import { GOODS } from "../../src/history/goods";
import { stateAt } from "../../src/history/state";
import { watersOf, type Waters } from "../../src/lines/waters";
import { cropsOf } from "../../src/plan/crops";
import { inside, meets, middleOf, overlap, toStretch, type Point } from "../../src/plan/geometry";
import { housesFor } from "../../src/plan/life";
import { createPlan, farmedIn, streetsIn, type Plan } from "../../src/plan/plan";
import { recordOf, type Act } from "../../src/plan/record";
import { createDetails } from "../../src/plan/details";
import { plainText } from "../../src/text/parts";
import { worldsWith } from "../world-with";
import { cropAt, placesOn, plotAt } from "../../src/text/plan";

let world: FlatWorld;
let waters: Waters;
/** A dozen settlements of all sizes, the largest that ever was among them. */
let plans: Plan[];

beforeAll(() => {
  world = generateWorld({ seed: "a", size: "tiny" });
  waters = watersOf(world.geography);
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

/** How far out in the sea or a lake a point of a plan lies, metres, 300 at most; negative on land. */
function seaAt({ half, ground }: Plan, at: Point): number {
  const [i, j] = at.map((v) => Math.round(((v + half) / half / 2) * ground.cells)) as Point;
  return ground.sea[j * (ground.cells + 1) + i]! / 4;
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

  it("lies on the shores and the rivers of the map, and its roads lead out of it", () => {
    const { rivers } = world.geography.hydrology;
    const shores = [...waters.coastlines, ...waters.lakeShores].map((l) => l.points);
    let [onShore, joining] = [0, 0];
    for (const plan of plans) {
      const { settlement: id, half, ground } = plan;
      const isOn = ([x, y]: Point, share: number): boolean =>
        Math.max(Math.abs(x), Math.abs(y)) < share * half;
      // The plan's shore follows the map's, but for the coves that the map has no room for.
      for (const points of shores)
        for (let i = 0; i < points.length; i += 2) {
          const at: Point = [points[i]! * 1000 - plan.at[0], points[i + 1]! * 1000 - plan.at[1]];
          if (!isOn(at, 0.95)) continue;
          onShore++;
          expect(Math.abs(seaAt(plan, at)), `the shore of ${id}`).toBeLessThan(280);
        }
      const { cell } = world.society.history.settlements[id]!;
      if (rivers.some((r) => r.cells.includes(cell)))
        expect(ground.rivers.length, `rivers of ${id}`).toBeGreaterThan(0);
      // A river ends in the sea or in another one, or it leaves the plan.
      for (const river of ground.rivers) {
        const end = river.line.at(-1)!;
        if (!isOn(end, 1) || seaAt(plan, end) > 0) continue;
        joining++;
        const others = ground.rivers.filter((r) => r !== river).map((r) => r.line);
        const off = others.flatMap((l) => l.slice(1).map((b, i) => toStretch(...end, l[i]!, b)));
        expect(Math.min(...off), `a river of ${id} that joins another`).toBeLessThan(1);
      }
      for (const { line } of plan.roads) expect(isOn(line.at(-1)!, 0.95)).toBe(false);
    }
    expect(Math.min(onShore, joining)).toBeGreaterThan(0);
  });

  it("shows a small island whole and at its true size", () => {
    // The smallest land with a village in this world: 10 km by 12.
    const { landmasses, landmassOf } = world.geography;
    const km2 = (cell: number): number => landmasses[landmassOf[cell]!]!.areaKm2;
    const { id } = world.society.history.settlements.reduce((a, b) =>
      km2(b.cell) < km2(a.cell) ? b : a,
    );
    const plan = createPlan(world, id, waters);
    const { cells, sea } = plan.ground;
    const row = cells + 1;
    const edge = Array.from({ length: row }, (_, i) => [
      i,
      i * row,
      i * row + cells,
      cells * row + i,
    ]);
    expect(edge.flat().every((k) => sea[k]! > 0)).toBe(true);
    const land = sea.filter((v) => v < 0).length * ((2 * plan.half) / cells / 1000) ** 2;
    const areas = waters.coastlines
      .filter(({ points }) =>
        points.every((v, i) => Math.abs(v * 1000 - plan.at[i % 2]!) < plan.half),
      )
      .map(({ points: p }) => {
        let twice = 0;
        for (let i = 0; i < p.length; i += 2) {
          const j = (i + 2) % p.length;
          twice += p[i]! * p[j + 1]! - p[j]! * p[i + 1]!;
        }
        return Math.abs(twice) / 2;
      });
    expect(areas).toHaveLength(1);
    expect(Math.abs(land / areas[0]! - 1)).toBeLessThan(0.05);
  });

  it("has a landing wherever it lies by the sea, and a quay once it is a town", () => {
    let [landings, towns] = [0, 0];
    for (const plan of plans) {
      const { ground, core, quays, people, founded, settlement: id } = plan;
      if (!ground.shore || seaAt(plan, core) < -290) continue;
      landings++;
      expect(
        quays.some((q) => q.from === founded && q.piers.length > 0),
        `${id}`,
      ).toBe(true);
      if (Math.max(...people) < 3000) continue;
      towns++;
      expect(
        quays.some((q) => q.line.length > 3 && q.piers.length > 1),
        `${id}`,
      ).toBe(true);
    }
    expect(Math.min(landings, towns)).toBeGreaterThan(0);
  });

  it("leads two roads that go the same way over one, and not side by side", () => {
    for (const { roads, half, settlement: id } of plans)
      roads.forEach(({ line }, i) => {
        for (const other of roads.slice(0, i)) {
          let beside = 0;
          line.slice(1).forEach(([x, y], k) => {
            const off = Math.min(
              ...other.line.slice(1).map((b, n) => toStretch(x, y, other.line[n]!, b)),
            );
            const isBeside = off > 4 && off < 12 && Math.max(Math.abs(x), Math.abs(y)) < half;
            beside = isBeside ? beside + Math.hypot(x - line[k]![0], y - line[k]![1]) : 0;
            expect(beside, `a road of ${id}`).toBeLessThan(60);
          });
        }
      });
  });

  it("takes its roads straight over a river, however flat the angle they come at", () => {
    let bridges = 0;
    for (const { ground, roads, settlement: id } of plans)
      for (const { line } of roads)
        for (const river of ground.rivers) {
          const wide = Math.max(river.width, river.head);
          const off = ([x, y]: Point): number =>
            Math.min(
              ...river.line.slice(1).map((b, i) => toStretch(x, y, river.line[i]!, b) - wide / 2),
            );
          let wet = 0;
          line.slice(1).forEach((b, i) => {
            const a = line[i]!;
            const isWet = wide > 9 && off([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]) < 0;
            if (isWet && wet === 0) bridges++;
            wet = isWet ? wet + Math.hypot(b[0] - a[0], b[1] - a[1]) : 0;
            expect(wet, `a bridge of ${id}`).toBeLessThan(1.7 * wide + 14);
          });
        }
    expect(bridges).toBeGreaterThan(0);
  });

  it("works no field that a house stands on or a wall runs through", () => {
    let worked = 0;
    for (const plan of plans) {
      const year = Math.min(plan.end - 1, world.society.history.years);
      const built = standing(plan, year).map((i) => middleOf(corners(plan, plan.houseLot[i]!)));
      const walls = plan.walls.filter((w) => w.phases[0]!.year <= year);
      plan.fields.forEach((field, i) => {
        if (plan.fieldUntil[i]! <= year) return;
        worked++;
        const on = built.filter(([x, y]) => inside(field.corners, x, y));
        expect(on, `houses of ${plan.settlement} on a field`).toEqual([]);
        for (const { polygon } of walls) expect(meets(polygon, field.corners, -8)).toBe(false);
      });
    }
    expect(worked).toBeGreaterThan(0);
  });

  it("lays its fields beside one another, in rows and in rings", () => {
    const lying = plans.map(
      ({ fields }) =>
        fields.filter(({ corners }, i) =>
          fields.slice(i + 1).some((other) => overlap(corners, other.corners, 8)),
        ).length,
    );
    // A few may, where the rows bend sharply; in a small place they are a good part of them.
    const all = (counts: number[]): number => counts.reduce((sum, n) => sum + n, 0);
    expect(all(lying)).toBeLessThan(0.05 * all(plans.map((p) => p.fields.length)));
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

  it("has a statue on a square until the year it is pulled down", () => {
    const fallen = (w: FlatWorld) =>
      w.society.history.landmarks.find((l) => l.kind === "statue" && l.ruined >= 0);
    const has = (all: readonly FlatWorld[]): boolean => fallen(all.at(-1)!) !== undefined;
    const w = worldsWith({ size: "tiny" }, ["a"], has).at(-1)!;
    const { id, settlement, begun, ruined } = fallen(w)!;
    const plan = createPlan(w, settlement);
    const statue = plan.works.find((x) => x.kind === "statue" && x.of === id)!;
    expect([statue.from, statue.to]).toEqual([begun, ruined]);
    const squares = plan.places.filter((p) => p.from <= begun);
    if (squares.length > 0) expect(squares.some((p) => inside(p.polygon, ...statue.at))).toBe(true);
  });

  it("keeps the sea out with a dike along the shore, and brings water in over dry land", () => {
    const kinds = ["dike", "aqueduct"] as const;
    const worlds = worldsWith({ size: "tiny", historyYears: 1000 }, ["sameness-3"], (all) =>
      kinds.every((k) => all.some((w) => w.society.history.landmarks.some((l) => l.kind === k))),
    );
    const seen = { dike: 0, aqueduct: 0 };
    for (const w of worlds)
      for (const { id, kind, settlement, begun } of w.society.history.landmarks) {
        if ((kind !== "dike" && kind !== "aqueduct") || seen[kind] === 2) continue;
        const plan = createPlan(w, settlement);
        const works = plan.works.filter((x) => x.kind === kind && x.of === id);
        if (works.length === 0) continue;
        seen[kind]++;
        const named = placesOn(w, { plan, families: [], legends: [] }).filter(
          ({ ref }) => ref?.kind === "landmark" && ref.id === id,
        );
        expect(named.map(({ from, line }) => [from, line !== null])).toEqual([[begun, true]]);
        for (const { at, dir, long, wide, size, to } of works) {
          const on = (d: number, s = 0): Point => [
            at[0] + dir[0] * d - dir[1] * s,
            at[1] + dir[1] * d + dir[0] * s,
          ];
          if (kind === "aqueduct") {
            for (let d = 0; d < size; d += 40) expect(seaAt(plan, on(d))).toBeLessThan(20);
            // It comes from the edge of the plan, but for what rounding its direction takes off.
            expect(plan.half - Math.max(...on(size).map(Math.abs))).toBeLessThan(2);
            continue;
          }
          expect(Math.abs(seaAt(plan, at))).toBeLessThan(40);
          const [a, b] = [long / 2 - 1, wide / 2 - 1];
          const box = [on(-a, -b), on(a, -b), on(a, b), on(-a, b)];
          for (const i of standing(plan, to - 1))
            expect(overlap(corners(plan, plan.houseLot[i]!), box, 0.5)).toBe(false);
        }
      }
    expect(Math.min(seen.dike, seen.aqueduct)).toBeGreaterThan(0);
  });

  it("lays its dead to rest as its faith asks, and grows no wine while that is forbidden", () => {
    const grounds = { graveyard: undefined, pyres: "burned", tower: "birds", mounds: "mounds" };
    const seen = new Set<string>();
    let pulledUp = 0;
    worldsWith({ size: "tiny" }, ["with-57", "with-55"], (all) => {
      const w = all.at(-1)!;
      const h = w.society.history;
      const asked = (province: number, year: number) =>
        asksAt(h.religions[stateAt(h, year).provinceReligion[province]!]!, year);
      for (const { id, province } of h.settlements) {
        const { acts, end } = recordOf(w, id);
        for (const a of acts) {
          if (a.kind !== "burial") continue;
          const rite = asked(province, a.year).find((x) =>
            ["burned", "birds", "mounds"].includes(x),
          );
          expect(rite, `${id} in ${a.year}`).toBe(grounds[a.ground]);
          seen.add(a.ground);
        }
        for (const { kind, from, until } of cropsOf(w, id, end, "farming")) {
          if (kind !== "vines") continue;
          expect(asked(province, from)).not.toContain("no-wine");
          if (until >= end) continue;
          expect(asked(province, until)).toContain("no-wine");
          pulledUp++;
        }
      }
      return seen.size >= 3 && pulledUp > 0;
    });
  }, 60_000);

  it("grows what its land and its weavers sell, and shows where they work", () => {
    // Weavers who work to this day, where vines or olives grow.
    const weaversIn = (w: FlatWorld) =>
      w.society.history.crafts.find((c) => {
        if (c.good !== "cloth" || c.until >= 0) return false;
        const { crops } = createPlan(w, c.settlement);
        const has = (kind: string) => crops.some((x) => x.kind === kind);
        return has("flax") && (has("vines") || has("olives"));
      });
    const trading = worldsWith(
      { size: "tiny" },
      ["d"],
      (all) => weaversIn(all.at(-1)!) !== undefined,
    ).at(-1)!;
    const weavers = weaversIn(trading)!;
    const details = createDetails(trading, weavers.settlement);
    const { plan } = details;
    // Olives are as old as the place, flax comes with the weavers.
    const since = Object.fromEntries(plan.crops.map((c) => [c.kind, c.from]));
    expect(since["flax"]).toBe(weavers.since);
    if (since["olives"] !== undefined) expect(since["olives"]).toBe(plan.founded);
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
