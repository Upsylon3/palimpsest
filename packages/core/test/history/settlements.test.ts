import { beforeAll, describe, expect, it } from "vitest";
import {
  ROLE_HYSTERESIS,
  ROLE_THRESHOLDS,
  createSettlementIndex,
  createSettlementsSystem,
  siteTraits,
} from "../../src/history/settlements";
import { simulateHistory, type SimContext } from "../../src/history/simulate";
import { RIVER_MIN_DISCHARGE } from "../../src/hydrology/rivers";
import { foldName } from "../../src/language/names";
import { generateWorld } from "../../src/world/generate";
import type { World } from "../../src/world/types";
import type { HistoryEvent } from "../../src/history/types";
import { HISTORY_SEEDS, sixProvinces } from "./helpers";

let worlds: World[];
beforeAll(() => {
  worlds = HISTORY_SEEDS.map((seed) => generateWorld({ seed, size: "tiny", historyYears: 400 }));
}, 120_000);

const eventsOf = (world: World, type: string): HistoryEvent[] =>
  world.society.history.events.filter((e) => e.type === type);

describe("founding", () => {
  it("founds the first settlement of each cradle at year 5 with the cause growth", () => {
    for (const world of worlds) {
      const founded = eventsOf(world, "settlement-founded");
      for (const people of world.society.peoples.filter((q) => q.parent < 0)) {
        const first = founded.find((e) => e.province === people.originProvince);
        expect(first).toBeDefined();
        expect(first!.year).toBe(5);
        expect(first!.causes[0]).toMatchObject({ kind: "condition", code: "growth" });
      }
    }
  });

  it("gives every settlement-founded a cause chain reaching province-settled or growth", () => {
    for (const world of worlds) {
      const events = world.society.history.events;
      for (const e of eventsOf(world, "settlement-founded")) {
        const ok = e.causes.some((c) => {
          if (c.kind === "condition") return c.code === "growth";
          return events.get(c.event)!.type === "province-settled";
        });
        expect(ok).toBe(true);
      }
    }
  });

  it("puts every settlement in its province, one living settlement per cell", () => {
    for (const world of worlds) {
      const h = world.society.history;
      const alive = new Map<number, number>();
      for (const e of h.events) {
        for (const eff of e.effects) {
          if (eff.kind !== "settlement-alive") continue;
          const s = h.settlements[eff.settlement]!;
          expect(world.provinces.provinceOf[s.cell]).toBe(s.province);
          if (eff.alive) {
            expect(alive.has(s.cell)).toBe(false);
            alive.set(s.cell, s.id);
          } else alive.delete(s.cell);
        }
      }
      expect(h.settlements.length).toBeGreaterThan(0);
    }
  });

  it("names every settlement uniquely, and refounded cells get a new id and name", () => {
    for (const world of worlds) {
      const h = world.society.history;
      const texts = h.settlements.map((s) => foldName(world.society.names[s.nameId]!.text));
      expect(new Set(texts).size).toBe(texts.length);
      const byCell = new Map<number, number[]>();
      for (const s of h.settlements) byCell.set(s.cell, [...(byCell.get(s.cell) ?? []), s.id]);
      for (const ids of byCell.values()) {
        for (let i = 1; i < ids.length; i++) {
          const before = h.settlements[ids[i - 1]!]!;
          const after = h.settlements[ids[i]!]!;
          expect(after.nameId).not.toBe(before.nameId);
          expect(before.abandoned).toBeGreaterThanOrEqual(0);
          expect(after.founded - before.abandoned).toBeGreaterThanOrEqual(100);
        }
      }
    }
  });
});

describe("seats and spacing", () => {
  it("gives every settled province a seat, and every later site quality 0.08 and no living neighbour", () => {
    for (const world of worlds) {
      const h = world.society.history;
      const last = h.snapshots.at(-1)!;
      const seated = new Set<number>();
      for (const s of h.settlements) if (last.settlementAlive[s.id] === 1) seated.add(s.province);
      for (let p = 0; p < last.provincePeople.length; p++) {
        if (last.provincePeople[p]! >= 0) expect(seated.has(p)).toBe(true);
      }
      const mesh = world.geography.mesh;
      const living = new Map<number, number>();
      const firstOf = new Set<number>();
      for (const e of h.events) {
        if (e.type === "settlement-founded") {
          const s = h.settlements[e.settlements[0]!]!;
          const count = [...living.values()].filter((p) => p === s.province).length;
          if (count > 0) {
            expect(world.land.siteQuality[s.cell]!).toBeGreaterThanOrEqual(0.08);
            expect(firstOf.has(s.province)).toBe(true);
          }
          firstOf.add(s.province);
          for (let i = mesh.neighborStart[s.cell]!; i < mesh.neighborStart[s.cell + 1]!; i++) {
            const nb = h.settlements.find(
              (o) => living.has(o.id) && o.cell === mesh.neighborList[i],
            );
            if (count > 0) expect(nb).toBeUndefined();
          }
          living.set(s.id, s.province);
        }
        for (const eff of e.effects) {
          if (eff.kind === "settlement-alive" && !eff.alive) living.delete(eff.settlement);
        }
      }
    }
  });
});

describe("abandoning", () => {
  it("never revives an abandoned settlement and records the year", () => {
    for (const world of worlds) {
      const h = world.society.history;
      const dead = new Set<number>();
      for (const e of h.events) {
        for (const eff of e.effects) {
          if (eff.kind !== "settlement-alive") continue;
          if (eff.alive) expect(dead.has(eff.settlement)).toBe(false);
          else {
            dead.add(eff.settlement);
            expect(h.settlements[eff.settlement]!.abandoned).toBe(e.year);
          }
        }
        if (e.type === "settlement-abandoned") {
          expect(e.causes[0]).toBeDefined();
        }
      }
      const last = h.snapshots[h.snapshots.length - 1]!;
      for (const id of dead) expect(last.settlementAlive[id]).toBe(0);
    }
  });
});

describe("abandoning and refounding (constructed)", () => {
  // Province 0 holds 100 000 people until year 99, 15 000 from year 100 to 199 and 100 000 again after.
  const run = (famine: boolean) => {
    const { ctx } = sixProvinces(worlds[0]!, 0);
    ctx.world.settings.historyYears = 400;
    ctx.state.provincePopulation[0] = 100_000;
    const driver = {
      name: "driver",
      every: 1,
      step(c: typeof ctx, year: number) {
        c.state.provincePopulation[0] = year >= 100 && year < 200 ? 15_000 : 100_000;
        if (famine && year === 100) {
          c.log.add({
            year,
            type: "famine",
            province: 0,
            cell: c.world.provinces.provinces[0]!.seat,
            realms: [],
            peoples: [0],
            settlements: [],
            wars: [],
            provinces: [0],
            causes: [
              {
                kind: "condition",
                code: "bad-harvest",
                province: 0,
                realm: -1,
                people: 0,
                value: 1,
              },
            ],
            effects: [],
            notable: false,
          });
        }
      },
    };
    return {
      ctx,
      history: simulateHistory(ctx, [driver, createSettlementsSystem(createSettlementIndex())]),
    };
  };

  it("founds up to the wanted count, drops the smallest but never the seat, and refounds after 100 years", () => {
    const { history } = run(false);
    const abandoned = history.events.filter((e) => e.type === "settlement-abandoned");
    expect(abandoned.length).toBeGreaterThan(0);
    const seat = history.settlements.find((s) => s.province === 0)!;
    for (const e of abandoned) {
      expect(e.settlements[0]).not.toBe(seat.id);
      expect(e.year).toBeGreaterThanOrEqual(100);
      expect(e.causes[0]).toMatchObject({ kind: "condition", code: "decline" });
    }
    expect(seat.abandoned).toBe(-1);
    const refounded = history.settlements.filter((s) =>
      history.settlements.some((o) => o.cell === s.cell && o.id < s.id),
    );
    expect(refounded.length).toBeGreaterThan(0);
    for (const s of refounded) {
      const earlier = history.settlements.filter((o) => o.cell === s.cell && o.id < s.id);
      const last = earlier[earlier.length - 1]!;
      expect(s.founded - last.abandoned).toBeGreaterThanOrEqual(100);
      expect(s.nameId).not.toBe(last.nameId);
    }
  });

  it("settles poorer ground once the good sites are taken, but never bare rock", () => {
    const { ctx } = sixProvinces(worlds[0]!, 0);
    const { mesh } = ctx.world.geography;
    // In province 0 one good site, two poor ones and one of bare rock, none next to another.
    const siteQuality = new Float32Array(mesh.cellCount);
    const sites: number[] = [];
    for (const c of ctx.world.provinces.provinces[0]!.cells) {
      const beside = mesh.neighborList.subarray(mesh.neighborStart[c]!, mesh.neighborStart[c + 1]!);
      if (sites.some((s) => beside.includes(s))) continue;
      siteQuality[c] = [0.6, 0.12, 0.09, 0.05][sites.length] ?? 0;
      sites.push(c);
    }
    ctx.world.land = { ...ctx.world.land, siteQuality };
    // So many people want six settlements.
    ctx.state.provincePopulation[0] = 100_000;
    const history = simulateHistory(ctx, [createSettlementsSystem(createSettlementIndex())]);
    expect(history.settlements.map((s) => sites.indexOf(s.cell))).toEqual([0, 1, 2]);
  });

  it("names a famine of the last 20 years as the cause", () => {
    const { history } = run(true);
    const first = history.events.find((e) => e.type === "settlement-abandoned")!;
    const cause = first.causes[0]!;
    expect(cause.kind).toBe("event");
    if (cause.kind === "event") expect(history.events.get(cause.event)!.type).toBe("famine");
  });
});

describe("roles", () => {
  it("only emits settlement-grew and settlement-declined that change the role", () => {
    for (const world of worlds) {
      const h = world.society.history;
      const role = new Map<number, number>();
      for (const e of h.events) {
        if (e.type !== "settlement-grew" && e.type !== "settlement-declined") continue;
        expect(e.effects).toHaveLength(1);
        const eff = e.effects[0]!;
        expect(eff.kind).toBe("settlement-role");
        if (eff.kind !== "settlement-role") continue;
        const before = role.get(eff.settlement) ?? 0;
        if (e.type === "settlement-grew") {
          expect(eff.role).toBeGreaterThan(before);
          expect(e.causes[0]).toMatchObject({ code: "growth" });
        } else {
          expect(eff.role).toBeLessThan(before);
          // What struck it within the last 20 years, or no single reason.
          const cause = e.causes[0]!;
          const blow = cause.kind === "event" ? h.events.get(cause.event)! : undefined;
          if (blow === undefined) expect(cause).toMatchObject({ code: "decline" });
          else {
            expect(blow.effects).toContainEqual(
              expect.objectContaining({ kind: "damage", settlement: eff.settlement }),
            );
            expect(e.year - blow.year).toBeLessThanOrEqual(20);
          }
        }
        role.set(eff.settlement, eff.role);
      }
    }
  });

  it("matches the roles in the last snapshot to the populations", () => {
    for (const world of worlds) {
      const last = world.society.history.snapshots.at(-1)!;
      for (let i = 0; i < last.settlementAlive.length; i++) {
        if (last.settlementAlive[i] !== 1) continue;
        const pop = last.settlementPopulation[i]!;
        const role = last.settlementRole[i]!;
        // A role is kept for a while below its threshold, and populations were last set 0 to 4 years ago.
        if (role === 2) expect(pop).toBeGreaterThan(0.95 * ROLE_HYSTERESIS * ROLE_THRESHOLDS.city);
        if (role === 0) expect(pop).toBeLessThan(1.15 * ROLE_THRESHOLDS.town);
      }
    }
  });
});

describe("a river's falls", () => {
  /** Two land-and-sea cells: cell 0 is a river cell `rise` m above the water it drains into (cell 1). */
  function mouth(rise: number, downhillElevation: number): SimContext {
    const elevation = Float64Array.of(rise, downhillElevation);
    const world = {
      geography: {
        mesh: { neighborStart: Int32Array.of(0, 1, 2), neighborList: Int32Array.of(1, 0) },
        isLand: Uint8Array.of(1, downhillElevation >= 0 ? 1 : 0),
        elevation,
        biome: Uint8Array.of(0, 0),
        hydrology: {
          lakeOf: Int32Array.of(-1, -1),
          discharge: Float64Array.of(RIVER_MIN_DISCHARGE * 10, 0),
          downhill: Int32Array.of(1, -1),
        },
      },
      land: { fertility: Float64Array.of(0, 0) },
    };
    return { world } as unknown as SimContext;
  }

  it("is not where a river meets the sea, however deep the sea is", () => {
    // A mouth 60 m above sea level draining into water 400 m deep drops 460 m from the cell, but
    // only 60 m of it is a fall: the rest is the sea floor.
    const traits = siteTraits(mouth(60, -400), 0);
    expect(traits.river).toBe(true);
    expect(traits.falls).toBe(false);
  });

  it("is where a river drops 300 m or more to land", () => {
    expect(siteTraits(mouth(500, 100), 0).falls).toBe(true);
    expect(siteTraits(mouth(300, 0), 0).falls).toBe(true);
    expect(siteTraits(mouth(299, 0), 0).falls).toBe(false);
  });
});
