import { beforeAll, describe, expect, it } from "vitest";
import { Biome } from "../../src/biomes/biomes";
import { createDemographySystem, createExpansionSystem } from "../../src/history/demography";
import { setCapital, setOwner, setRealmAlive } from "../../src/history/owned";
import { createRealmsSystem, endRealm, ownedProvinces } from "../../src/history/realms";
import { createSettlementIndex, createSettlementsSystem } from "../../src/history/settlements";
import { simulateHistory, type HistorySystem, type SimContext } from "../../src/history/simulate";
import { createSplitsSystem } from "../../src/history/splits";
import { stateAt } from "../../src/history/state";
import { createUnrestSystem } from "../../src/history/unrest";
import {
  YOUNG_REALM_YEARS,
  battleOdds,
  createWarSystem,
  terrainFactor,
} from "../../src/history/war";
import { TRAITS } from "../../src/history/traits";
import type { HistoryEvent, Trait, War } from "../../src/history/types";
import { foundPeoples } from "../../src/peoples/peoples";
import { createStreams } from "../../src/rng/streams";
import type { World } from "../../src/world/types";
import { contextFor, sixProvinces } from "./helpers";
import { generateWorld } from "../../src/world/generate";

const SEEDS = ["palimpsest-golden", "inv-0", "det-0", "a", "history-5"];
const YEARS = 700;
/** Wars are rare at the calibrated chance on a tiny world, so the tests raise it. */
const BOOST = 0.3;

let bases: World[];
beforeAll(() => {
  bases = SEEDS.map((seed) => generateWorld({ seed, size: "tiny", historyYears: 100 }));
}, 120_000);

/**
 * A tiny world's whole history run by hand, with the war chance set to `declareChance` (and
 * `before` run each year just before the wars).
 */
function run(
  base: World,
  years: number,
  declareChance: number,
  before: HistorySystem[] = [],
): SimContext {
  const ctx = contextFor(base, years);
  foundPeoples(ctx, createStreams(base.settings.seed)("peoples"));
  const index = createSettlementIndex();
  const systems: HistorySystem[] = [
    createDemographySystem(),
    createExpansionSystem(index),
    createSettlementsSystem(index),
    createSplitsSystem(),
    createRealmsSystem(),
    createUnrestSystem(),
    ...before,
    createWarSystem({ declareChance }),
  ];
  ctx.society.history = simulateHistory(ctx, systems);
  return ctx;
}

const eventsOf = (ctx: SimContext, ...types: string[]): HistoryEvent[] =>
  ctx.society.history.events.filter((e) => types.includes(e.type));

describe("a battle", () => {
  it("battleOdds follow the strengths to the power 1.2, with the ground on the defender's side", () => {
    const a = 2 ** 1.2;
    for (const [attacker, defender, ground, odds] of [
      [40_000, 40_000, 1, 0.5],
      [2, 1, 1, a / (a + 1)],
      [2, 1, 1.5, a / (a + 1.5)],
      // A side of no strength.
      [0, 0, 1, 0.5],
      [0, 5, 1, 0],
      [5, 0, 1, 1],
    ] as const) {
      expect(battleOdds(attacker, defender, ground)).toBeCloseTo(odds, 6);
    }
  });

  it("terrainFactor is 1.5 in mountains, 1.2 in hills, 1.1 in forest, and 1.2 times that on a river", () => {
    const { TemperateGrassland, Alpine, TemperateForest, Taiga } = Biome;
    for (const [elevation, biome, discharge, factor] of [
      [1501, TemperateGrassland, 0, 1.5],
      [100, Alpine, 0, 1.5],
      [1500, TemperateGrassland, 0, 1.2],
      [801, TemperateGrassland, 0, 1.2],
      [800, TemperateGrassland, 0, 1],
      [100, TemperateForest, 0, 1.1],
      [100, Taiga, 0, 1.1],
      [900, TemperateForest, 0, 1.2],
      [100, TemperateGrassland, 100, 1.2],
      [100, TemperateGrassland, 99, 1],
      [1600, TemperateGrassland, 500, 1.8],
    ] as const) {
      const geography = {
        elevation: Float32Array.of(elevation),
        biome: Uint8Array.of(biome),
        hydrology: { discharge: Float32Array.of(discharge) },
      } as unknown as World["geography"];
      expect(terrainFactor({ geography }, 0)).toBeCloseTo(factor, 12);
    }
  });
});

describe("wars on five tiny seeds with a raised chance", () => {
  let runs: SimContext[];
  beforeAll(() => {
    runs = bases.map((b) => run(b, YEARS, BOOST));
  }, 300_000);

  const wars = (ctx: SimContext): War[] => ctx.society.history.wars;
  const declared = (ctx: SimContext, war: War): HistoryEvent[] =>
    eventsOf(ctx, "war-declared").filter((e) => e.wars.includes(war.id));
  const peaces = (ctx: SimContext, war: War): HistoryEvent[] =>
    eventsOf(ctx, "peace").filter((e) => e.wars.includes(war.id));

  it("ends a war within 15 years, lifts its occupations, and waits 20 years for the next one", () => {
    let peaces = 0;
    for (const ctx of runs) {
      // A realm fights one war at a time.
      const busy = new Map<number, number>();
      const lastPeace = new Map<string, number>();
      for (const e of eventsOf(ctx, "war-declared", "peace")) {
        const war = wars(ctx)[e.wars[0]!]!;
        const pair = [war.attacker, war.defender].sort().join(":");
        if (e.type === "war-declared") {
          for (const r of e.realms) {
            expect(busy.has(r)).toBe(false);
            busy.set(r, war.id);
          }
          expect(e.year - (lastPeace.get(pair) ?? -Infinity)).toBeGreaterThanOrEqual(20);
        } else {
          peaces++;
          expect(war.ended - war.started).toBeLessThanOrEqual(15);
          for (const r of [war.attacker, war.defender]) {
            if (busy.get(r) === war.id) busy.delete(r);
          }
          lastPeace.set(pair, e.year);
        }
      }
      for (const occupier of ctx.state.occupiedBy) {
        if (occupier >= 0) expect(busy.has(occupier)).toBe(true);
      }
    }
    expect(peaces).toBeGreaterThan(0);
  });

  it("fights battles between declaration and peace, in a province of the war, in a cell of it", () => {
    let battles = 0;
    for (const ctx of runs) {
      const { events, years } = ctx.society.history;
      const pm = ctx.world.provinces;
      for (const e of eventsOf(ctx, "battle")) {
        battles++;
        const war = wars(ctx)[e.wars[0]!]!;
        const d = declared(ctx, war)[0]!;
        expect(e.id).toBeGreaterThan(d.id);
        expect(e.year).toBeGreaterThanOrEqual(war.started);
        expect(e.year).toBeLessThanOrEqual(war.ended >= 0 ? war.ended : years);
        const peace = peaces(ctx, war)[0];
        if (peace !== undefined) expect(e.id).toBeLessThan(peace.id);
        expect(e.causes).toContainEqual({ kind: "event", event: d.id });
        expect(e.realms.length).toBe(2);
        expect([war.attacker, war.defender].sort()).toEqual([...e.realms].sort());
        expect(e.provinces).toEqual([e.province]);
        expect(pm.provinces[e.province]!.cells).toContain(e.cell);
        // The battle province is a goal, or one of the attacker's the defender occupies.
        const owner = stateAt(ctx.society.history, e.year).provinceOwner[e.province];
        expect(war.goal.includes(e.province) || owner === war.attacker).toBe(true);
        expect(events[e.id]).toBe(e);
        expect(e.effects).toEqual([]);
      }
    }
    expect(battles).toBeGreaterThan(0);
  });

  it("gives each declaration its motives, true when it was made", () => {
    const codes = [
      "claim-on-kin",
      "grievance",
      "strength-advantage",
      "border-dispute",
      "ruler-trait",
      "succession-claim",
      "alliance",
      "good-wanted",
    ];
    let checked = 0;
    for (const ctx of runs) {
      const { events, realms } = ctx.society.history;
      for (const e of eventsOf(ctx, "war-declared")) {
        checked++;
        const war = wars(ctx)[e.wars[0]!]!;
        const state = stateAt(ctx.society.history, e.year);
        const motives = e.causes.filter((c) => c.kind === "condition");
        expect(motives.length).toBeGreaterThan(0);
        for (const c of motives) {
          if (c.kind !== "condition") continue;
          expect(codes).toContain(c.code);
          if (c.code === "claim-on-kin") {
            for (const p of war.goal) {
              expect(state.provincePeople[p]).toBe(realms[war.attacker]!.people);
            }
          }
          if (c.code === "strength-advantage") expect(c.value).toBeGreaterThanOrEqual(1.5);
        }
        for (const c of e.causes) {
          if (c.kind !== "event") continue;
          // A revolt war cites the revolt its target was born of.
          const peace = events[c.event]!;
          if (peace.type === "revolt") {
            expect(war.goalKind).toBe("revolt");
            continue;
          }
          // A grievance cites the peace the attacker lost, within 100 years.
          expect(peace.type).toBe("peace");
          const lost = wars(ctx)[peace.wars[0]!]!;
          expect(e.year - peace.year).toBeLessThanOrEqual(100);
          expect(
            (lost.attacker === war.attacker && lost.outcome === "defender") ||
              (lost.defender === war.attacker && lost.outcome === "attacker"),
          ).toBe(true);
        }
        // The goal is the target's.
        for (const p of war.goal) expect(state.provinceOwner[p]).toBe(war.defender);
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it("transfers provinces only in province-conquered events that cite the peace and the battles", () => {
    for (const ctx of runs) {
      const { events } = ctx.society.history;
      for (const e of eventsOf(ctx, "province-conquered")) {
        const war = wars(ctx)[e.wars[0]!]!;
        const peace = peaces(ctx, war)[0]!;
        expect(war.outcome).toBe("attacker");
        expect(e.year).toBe(war.ended);
        expect(e.realms).toEqual([war.attacker, war.defender]);
        expect(e.provinces.length).toBe(1);
        expect(war.goal).toContain(e.provinces[0]);
        expect(e.effects).toEqual([
          { kind: "owner", province: e.provinces[0]!, realm: war.attacker },
        ]);
        const cited = e.causes.filter((c) => c.kind === "event").map((c) => c.event);
        expect(cited).toContain(peace.id);
        const battles = cited.filter((id) => events[id]!.type === "battle");
        expect(battles.length).toBeGreaterThan(0);
        for (const id of battles) {
          expect(events[id]!.provinces).toEqual(e.provinces);
          expect(events[id]!.wars).toEqual(e.wars);
        }
      }
    }
  });

  it("ends a realm left with nothing by a conquest with a realm-fell caused by the last conquest", () => {
    for (const ctx of runs) {
      const { events } = ctx.society.history;
      for (const e of eventsOf(ctx, "realm-fell")) {
        const cause = e.causes[0]!;
        if (cause.kind !== "event") continue;
        const by = events[cause.event]!;
        if (by.type !== "province-conquered") continue;
        expect(by.realms[1]).toBe(e.realms[0]);
        expect(by.year).toBe(e.year);
        // Nothing of the realm's was taken after that conquest.
        const later = events.filter(
          (x) => x.type === "province-conquered" && x.id > by.id && x.realms[1] === e.realms[0],
        );
        expect(later).toEqual([]);
      }
    }
  });
});

describe("a realm that dies mid-war", () => {
  /** Runs a world in which, in the first year after `from` with a war on, the defender is wiped out. */
  function runWithDeath(
    base: World,
    skipFall = false,
  ): { ctx: SimContext; killed: { war: number; year: number } } {
    const killed = { war: -1, year: -1 };
    const assassin: HistorySystem = {
      name: "assassin",
      every: 1,
      step(ctx, year) {
        if (killed.war >= 0 || year < 60) return;
        const war = ctx.society.history.wars.find((w) => w.outcome === "ongoing");
        if (war === undefined) return;
        const gone = war.defender;
        const taken = ownedProvinces(ctx, gone);
        for (const p of taken) setOwner(ctx.state, p, -1);
        const event = ctx.log.add({
          year,
          type: "revolt",
          province: taken[0] ?? -1,
          cell: -1,
          realms: [gone],
          peoples: [],
          settlements: [],
          wars: [],
          provinces: taken,
          causes: [
            {
              kind: "condition",
              code: "grievance",
              province: -1,
              realm: gone,
              people: -1,
              value: 1,
            },
          ],
          effects: taken.map((province) => ({ kind: "owner" as const, province, realm: -1 })),
          notable: true,
        });
        // `skipFall` kills the realm without its realm-fell event, which the war system must refuse.
        if (skipFall) setRealmAlive(ctx.state, gone, false);
        else endRealm(ctx, gone, year, event);
        killed.war = war.id;
        killed.year = year;
      },
    };
    const ctx = contextFor(base, 300);
    foundPeoples(ctx, createStreams(base.settings.seed)("peoples"));
    const index = createSettlementIndex();
    ctx.society.history = simulateHistory(ctx, [
      createDemographySystem(),
      createExpansionSystem(index),
      createSettlementsSystem(index),
      createSplitsSystem(),
      createRealmsSystem(),
      createUnrestSystem(),
      assassin,
      createWarSystem({ declareChance: BOOST }),
    ]);
    return { ctx, killed };
  }

  it("ends its war that year with a white peace caused by its fall", () => {
    let tried = 0;
    for (const base of bases) {
      const { ctx, killed } = runWithDeath(base);
      if (killed.war < 0) continue;
      tried++;
      const { events, wars } = ctx.society.history;
      const war = wars[killed.war]!;
      const fell = events.find((e) => e.type === "realm-fell" && e.realms[0] === war.defender)!;
      const peace = events.find((e) => e.type === "peace" && e.wars.includes(war.id))!;
      expect(war.outcome).toBe("white-peace");
      expect(war.ended).toBe(killed.year);
      expect(peace.year).toBe(killed.year);
      expect(peace.causes).toEqual([{ kind: "event", event: fell.id }]);
      expect(peace.realms).toEqual([war.attacker]);
      expect(peace.effects).toEqual([{ kind: "war-active", war: war.id, active: false }]);
      expect(ctx.state.warActive[war.id]).toBe(0);
      // The dead realm takes part in nothing after its fall, and nothing stays occupied by it.
      for (const e of events) if (e.id > fell.id) expect(e.realms).not.toContain(war.defender);
      expect(ctx.state.occupiedBy.includes(war.defender)).toBe(false);
      // No province of the war is still occupied for it.
      const stillAtWar = wars
        .filter((w) => w.outcome === "ongoing")
        .flatMap((w) => [w.attacker, w.defender]);
      for (const occupier of ctx.state.occupiedBy) {
        if (occupier >= 0) expect(stillAtWar).toContain(occupier);
      }
    }
    expect(tried).toBeGreaterThan(0);
  });

  it("makes the war system throw a clear error instead of citing a bad cause", () => {
    let thrown = 0;
    for (const base of bases) {
      try {
        runWithDeath(base, true);
      } catch (e) {
        expect((e as Error).message).toMatch(/is dead but has no realm-fell event/);
        thrown++;
      }
    }
    expect(thrown).toBeGreaterThan(0);
  });
});

describe("young realms", () => {
  /** Realm 0 (founded year 0) and realm 1 (founded `youngFounded`) own the two bordering provinces 0 and 1. */
  function twoRealms(youngFounded: number) {
    const { ctx } = sixProvinces(bases[0]!, 0.5);
    const s = ctx.state;
    for (const [id, founded] of [
      [0, 0],
      [1, youngFounded],
    ] as const) {
      ctx.society.history.realms.push({
        id,
        nameId: -1,
        founded,
        ended: -1,
        people: 0,
        foundingEvent: -1,
        law: "elective",
      });
      setRealmAlive(s, id, true);
      setCapital(s, id, -1);
      s.realmGovernment.push(0);
      setOwner(s, id, id);
      s.provincePeople[id] = 0;
      s.provincePopulation[id] = 30_000;
    }
    return ctx;
  }

  it("is never declared on before it is 30 years old, then may be", () => {
    // A chance far above 1 makes every allowed declaration certain.
    const target = (year: number, founded: number): number[] => {
      const ctx = twoRealms(founded);
      createWarSystem({ declareChance: 1000 }).step(ctx, year);
      return ctx.society.history.wars.map((w) => w.defender);
    };
    expect(target(100, 100 - YOUNG_REALM_YEARS + 1)).not.toContain(1);
    expect(target(100, 100)).not.toContain(1);
    expect(target(100, 100 - YOUNG_REALM_YEARS)).toContain(1);
    // The young realm itself may declare on the old one.
    expect(target(100, 90)).toEqual([0]);
  });
});

describe("a restless world", () => {
  it("has many times the wars of a calm one", () => {
    for (const seed of ["a", "look-1"]) {
      const [calm, wild] = [0.05, 0.95].map((turbulence) => {
        const settings = { seed, size: "tiny", historyYears: 1500, turbulence } as const;
        return generateWorld(settings).society.history.wars.length;
      });
      expect(wild, seed).toBeGreaterThan(4 * calm!);
    }
  });
});

describe("the ruler's temper in war", () => {
  /** A chance low enough that the declarations do not saturate. */
  const MILD = 0.02;
  /** Every year before the wars, gives each ruler and regent the one trait `trait`. */
  const temper = (trait: Trait): HistorySystem => ({
    name: "temper",
    every: 1,
    step(ctx) {
      const chars = ctx.society.history.characters;
      for (const ids of [ctx.state.realmRuler, ctx.state.realmRegent]) {
        for (const id of ids) if (id >= 0) chars[id]!.traits = [trait];
      }
    },
  });
  let bold: SimContext[];
  let meek: SimContext[];
  beforeAll(() => {
    bold = bases.map((b) => run(b, YEARS, MILD, [temper("ambitious")]));
    meek = bases.map((b) => run(b, YEARS, MILD, [temper("content")]));
  }, 300_000);
  const declarations = (list: SimContext[]): HistoryEvent[] =>
    list.flatMap((ctx) => eventsOf(ctx, "war-declared"));

  it("an ambitious ruler declares more often, and the declaration cites the trait", () => {
    const [b, m] = [declarations(bold).length, declarations(meek).length];
    expect(m).toBeGreaterThan(0);
    expect(b / m).toBeGreaterThan(1.3);
    let cited = 0;
    for (const e of declarations(bold)) {
      if ((e.actor ?? -1) < 0) continue;
      expect(e.causes, `event ${e.id}`).toContainEqual(
        expect.objectContaining({
          kind: "condition",
          code: "ruler-trait",
          realm: e.realms[0],
          value: TRAITS.indexOf("ambitious"),
        }),
      );
      cited++;
    }
    expect(cited).toBeGreaterThan(0);
  });
});
