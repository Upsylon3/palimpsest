import { beforeAll, describe, expect, it } from "vitest";
import { Biome } from "../../src/biomes/biomes";
import { createDemographySystem, createExpansionSystem } from "../../src/history/demography";
import { createRealmsSystem, endRealm, ownedProvinces } from "../../src/history/realms";
import { createSettlementIndex, createSettlementsSystem } from "../../src/history/settlements";
import { simulateHistory, type HistorySystem, type SimContext } from "../../src/history/simulate";
import { createSplitsSystem } from "../../src/history/splits";
import { applyEffects, stateAt, type YearState } from "../../src/history/state";
import { createUnrestSystem } from "../../src/history/unrest";
import {
  DECLARE_CHANCE,
  TERRAIN,
  WAR_RULES,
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

describe("constants and battleOdds", () => {
  it("has the system of the brief and the declaration chance 0.01", () => {
    const system = createWarSystem();
    expect([system.name, system.every]).toEqual(["war", 1]);
    expect(DECLARE_CHANCE).toBe(0.01);
    expect(TERRAIN).toEqual({
      mountain: 1.5,
      hills: 1.2,
      forest: 1.1,
      river: 1.2,
      mountainMetres: 1500,
      hillsMetres: 800,
      riverDischarge: 100,
    });
  });

  it("is a half at equal strength on flat ground", () => {
    expect(battleOdds(40_000, 40_000, 1)).toBeCloseTo(0.5, 12);
  });
  it("raises the strengths to 1.2 and puts the terrain factor on the defender", () => {
    const a = 2 ** 1.2;
    expect(battleOdds(2, 1, 1)).toBeCloseTo(a / (a + 1), 6);
    expect(battleOdds(2, 1, 1.5)).toBeCloseTo(a / (a + 1.5), 6);
  });
  it("is monotone in the strength ratio", () => {
    let last = -1;
    for (const ratio of [0.1, 0.25, 0.5, 1, 1.5, 2, 4, 10, 100]) {
      const p = battleOdds(ratio * 30_000, 30_000, 1);
      expect(p).toBeGreaterThan(last);
      expect(p).toBeGreaterThan(0);
      expect(p).toBeLessThan(1);
      last = p;
    }
    last = 2;
    for (const d of [10_000, 20_000, 40_000, 80_000]) {
      const p = battleOdds(30_000, d, 1);
      expect(p).toBeLessThan(last);
      last = p;
    }
  });
  it("is lower in mountains, hills and forest than on a plain", () => {
    const flat = battleOdds(50_000, 30_000, 1);
    expect(battleOdds(50_000, 30_000, 1.5)).toBeLessThan(battleOdds(50_000, 30_000, 1.2));
    expect(battleOdds(50_000, 30_000, 1.2)).toBeLessThan(battleOdds(50_000, 30_000, 1.1));
    expect(battleOdds(50_000, 30_000, 1.1)).toBeLessThan(flat);
  });
  it("copes with a side of no strength", () => {
    expect(battleOdds(0, 0, 1)).toBe(0.5);
    expect(battleOdds(0, 5, 1)).toBe(0);
    expect(battleOdds(5, 0, 1)).toBe(1);
  });
});

describe("terrainFactor", () => {
  const cell = (elevation: number, biome: number, discharge: number) =>
    terrainFactor(
      {
        geography: {
          elevation: Float32Array.of(elevation),
          biome: Uint8Array.of(biome),
          hydrology: { discharge: Float32Array.of(discharge) },
        },
      } as unknown as Pick<World, "geography">,
      0,
    );

  it("is 1.5 above 1,500 m or in the Alpine biome, 1.2 above 800 m, 1.1 in forest", () => {
    expect(cell(1501, Biome.TemperateGrassland, 0)).toBe(1.5);
    expect(cell(100, Biome.Alpine, 0)).toBe(1.5);
    expect(cell(1500, Biome.TemperateGrassland, 0)).toBe(1.2);
    expect(cell(801, Biome.TemperateGrassland, 0)).toBe(1.2);
    expect(cell(800, Biome.TemperateGrassland, 0)).toBe(1);
    expect(cell(100, Biome.TemperateForest, 0)).toBe(1.1);
    expect(cell(100, Biome.Taiga, 0)).toBe(1.1);
    expect(cell(900, Biome.TemperateForest, 0)).toBe(1.2);
    expect(cell(100, Biome.TemperateGrassland, 0)).toBe(1);
  });
  it("is 1.2 times as much where a river of at least 100 m³/s runs", () => {
    expect(cell(100, Biome.TemperateGrassland, 100)).toBeCloseTo(1.2, 12);
    expect(cell(100, Biome.TemperateGrassland, 99)).toBe(1);
    expect(cell(1600, Biome.TemperateGrassland, 500)).toBeCloseTo(1.8, 12);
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

  it("has wars, battles, peaces and conquests to check", () => {
    expect(runs.flatMap((c) => wars(c)).length).toBeGreaterThan(0);
    expect(runs.flatMap((c) => eventsOf(c, "battle")).length).toBeGreaterThan(0);
    expect(runs.flatMap((c) => eventsOf(c, "peace")).length).toBeGreaterThan(0);
    expect(runs.flatMap((c) => eventsOf(c, "province-conquered")).length).toBeGreaterThan(0);
  });

  it("gives every war exactly one declaration and at most one peace, and is ongoing only at the present", () => {
    for (const ctx of runs) {
      const last = ctx.society.history.snapshots.at(-1)!;
      for (const war of wars(ctx)) {
        const d = declared(ctx, war);
        const p = peaces(ctx, war);
        expect(d.length).toBe(1);
        expect(p.length).toBeLessThanOrEqual(1);
        expect(d[0]!.year).toBe(war.started);
        expect(d[0]!.realms).toEqual([war.attacker, war.defender]);
        expect(d[0]!.effects).toEqual([{ kind: "war-active", war: war.id, active: true }]);
        if (p.length === 1) {
          expect(war.ended).toBe(p[0]!.year);
          expect(war.ended).toBeGreaterThanOrEqual(war.started);
          expect(p[0]!.id).toBeGreaterThan(d[0]!.id);
          expect(["attacker", "defender", "white-peace"]).toContain(war.outcome);
          expect(p[0]!.effects).toEqual([{ kind: "war-active", war: war.id, active: false }]);
          expect(last.warActive[war.id]).toBe(0);
        } else {
          expect(war.outcome).toBe("ongoing");
          expect(war.ended).toBe(-1);
          expect(last.warActive[war.id]).toBe(1);
        }
        expect(war.goal.length).toBeGreaterThan(0);
        expect(war.attacker).not.toBe(war.defender);
      }
    }
  });

  it("ends a war after at most 15 years and never has a realm in two wars at once", () => {
    for (const ctx of runs) {
      const busy = new Map<number, number>();
      for (const e of ctx.society.history.events) {
        if (e.type === "war-declared") {
          for (const r of e.realms) {
            expect(busy.has(r)).toBe(false);
            busy.set(r, e.wars[0]!);
          }
        } else if (e.type === "peace") {
          const war = wars(ctx)[e.wars[0]!]!;
          expect(war.ended - war.started).toBeLessThanOrEqual(15);
          for (const r of [war.attacker, war.defender]) {
            if (busy.get(r) === war.id) busy.delete(r);
          }
        }
      }
    }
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

  it("claim goals list at most three provinces", () => {
    let claims = 0;
    for (const ctx of runs) {
      for (const war of wars(ctx)) {
        expect(war.goal.length, `war ${war.id}`).toBeLessThanOrEqual(WAR_RULES.goalProvinces);
        if (war.goalKind === "claim") claims++;
      }
    }
    expect(claims).toBeGreaterThan(0);
  });

  it("waits 20 years after a peace with the same realm", () => {
    for (const ctx of runs) {
      const lastPeace = new Map<string, number>();
      for (const e of ctx.society.history.events) {
        const war = e.wars.length > 0 ? wars(ctx)[e.wars[0]!]! : undefined;
        if (war === undefined) continue;
        const key = [war.attacker, war.defender].sort().join(":");
        if (e.type === "war-declared") {
          const before = lastPeace.get(key);
          if (before !== undefined) expect(e.year - before).toBeGreaterThanOrEqual(20);
        } else if (e.type === "peace") lastPeace.set(key, e.year);
      }
    }
  });

  it("changes an owner only through province-conquered, province-joined and realm-founded", () => {
    let conquests = 0;
    for (const ctx of runs) {
      for (const e of ctx.society.history.events) {
        const owners = e.effects.filter((f) => f.kind === "owner");
        if (owners.length > 0) {
          expect(["province-conquered", "province-joined", "realm-founded"]).toContain(e.type);
        }
        if (e.type === "realm-founded") {
          const cause = e.causes[0]!;
          if (cause.kind === "event") {
            expect(ctx.society.history.events[cause.event]!.type).toBe("revolt");
          }
        }
        if (e.type === "province-conquered") conquests++;
      }
    }
    expect(conquests).toBeGreaterThan(0);
  });

  /** The discrete state after replaying every event up to the end of `year`, from the first snapshot. */
  const replayed = (ctx: SimContext, year: number): YearState => {
    const first = ctx.society.history.snapshots[0]!;
    const state: YearState = {
      year,
      provincePopulation: first.provincePopulation.slice(),
      provincePeople: first.provincePeople.slice(),
      provinceOwner: first.provinceOwner.slice(),
      settlementPopulation: first.settlementPopulation.slice(),
      settlementAlive: first.settlementAlive.slice(),
      settlementRole: first.settlementRole.slice(),
      realmAlive: first.realmAlive.slice(),
      realmCapital: first.realmCapital.slice(),
      realmGovernment: first.realmGovernment.slice(),
      warActive: first.warActive.slice(),
      peopleAlive: first.peopleAlive.slice(),
      realmRuler: first.realmRuler.slice(),
      realmRegent: first.realmRegent.slice(),
      realmLaw: first.realmLaw.slice(),
      realmWealth: first.realmWealth.slice(),
      routeActive: first.routeActive.slice(),
      realmOverlord: first.realmOverlord.slice(),
      treatyActive: first.treatyActive.slice(),
      provinceReligion: first.provinceReligion.slice(),
      realmReligion: first.realmReligion.slice(),
      epidemicActive: first.epidemicActive.slice(),
      peopleCulture: first.peopleCulture.slice(),
      settlementName: first.settlementName.slice(),
      realmInnovations: first.realmInnovations.slice(),
      landmarkState: first.landmarkState.slice(),
    };
    for (const e of ctx.society.history.events) {
      if (e.year > year) break;
      applyEffects(state, e.effects);
    }
    return state;
  };

  it("reproduces every snapshot's owners, realms, capitals, governments and wars by replay", () => {
    for (const ctx of runs) {
      for (const s of ctx.society.history.snapshots) {
        const r = replayed(ctx, s.year);
        expect(Array.from(r.provinceOwner)).toEqual(Array.from(s.provinceOwner));
        expect(Array.from(r.realmAlive)).toEqual(Array.from(s.realmAlive));
        expect(Array.from(r.realmCapital)).toEqual(Array.from(s.realmCapital));
        expect(Array.from(r.realmGovernment)).toEqual(Array.from(s.realmGovernment));
        expect(Array.from(r.warActive)).toEqual(Array.from(s.warActive));
      }
      // The run's own working state ends where the replay does, so no change went unrecorded.
      const end = replayed(ctx, ctx.society.history.years);
      expect(Array.from(end.provinceOwner)).toEqual(Array.from(ctx.state.provinceOwner));
      expect(Array.from(end.realmAlive)).toEqual(ctx.state.realmAlive);
      expect(Array.from(end.realmCapital)).toEqual(ctx.state.realmCapital);
      expect(Array.from(end.realmGovernment)).toEqual(ctx.state.realmGovernment);
      expect(Array.from(end.warActive)).toEqual(ctx.state.warActive);
    }
  });

  it("lets no dead realm take part in an event after the one that ended it", () => {
    for (const ctx of runs) {
      const { events, realms } = ctx.society.history;
      const fell = new Map<number, number>();
      for (const e of events) if (e.type === "realm-fell") fell.set(e.realms[0]!, e.id);
      for (const e of events) {
        for (const r of e.realms) {
          expect(e.id).toBeGreaterThanOrEqual(realms[r]!.foundingEvent);
          const end = fell.get(r);
          // A vassal is freed just after its overlord's fall, which it names second.
          const freed =
            e.type === "vassal-freed" &&
            e.realms[1] === r &&
            e.causes.some((c) => c.kind === "event" && c.event === end);
          if (end !== undefined && !freed) expect(e.id).toBeLessThanOrEqual(end);
        }
      }
    }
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

  it("moves a capital taken in a conquest with an event that cites the conquest", () => {
    let moved = 0;
    for (const ctx of runs) {
      const { events, settlements } = ctx.society.history;
      for (const e of eventsOf(ctx, "capital-moved")) {
        for (const c of e.causes) {
          if (c.kind !== "event") continue;
          const cause = events[c.event]!;
          if (cause.type !== "province-conquered") continue;
          moved++;
          expect(cause.realms).toContain(e.realms[0]);
          expect(cause.year).toBe(e.year);
        }
      }
      // An alive realm's capital is a living settlement inside a province it owns, at every snapshot.
      for (const s of ctx.society.history.snapshots) {
        for (let r = 0; r < s.realmAlive.length; r++) {
          if (s.realmAlive[r] !== 1) continue;
          const cap = s.realmCapital[r]!;
          expect(s.settlementAlive[cap]).toBe(1);
          expect(s.provinceOwner[settlements[cap]!.province]).toBe(r);
        }
      }
    }
    expect(moved).toBeGreaterThan(0);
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

  it("cites the conquest for a government change it causes", () => {
    for (const ctx of runs) {
      const { events } = ctx.society.history;
      for (const e of eventsOf(ctx, "government-changed")) {
        const cause = e.causes[0]!;
        if (cause.kind !== "event") continue;
        const by = events[cause.event]!;
        expect(["revolt", "province-conquered"]).toContain(by.type);
        expect(by.year).toBe(e.year);
      }
    }
  });

  it("keeps ownership in step: every owner is alive, every alive realm owns a province", () => {
    for (const ctx of runs) {
      for (const s of ctx.society.history.snapshots) {
        for (const owner of s.provinceOwner) if (owner >= 0) expect(s.realmAlive[owner]).toBe(1);
        const owns = new Set(s.provinceOwner);
        for (let r = 0; r < s.realmAlive.length; r++) {
          if (s.realmAlive[r] === 1) expect(owns.has(r)).toBe(true);
        }
      }
    }
  });

  it("lifts every occupation but those of the wars still on at the present", () => {
    for (const ctx of runs) {
      const ongoing = wars(ctx).filter((w) => w.outcome === "ongoing");
      const parties = new Set(ongoing.flatMap((w) => [w.attacker, w.defender]));
      for (const occupier of ctx.state.occupiedBy) {
        if (occupier >= 0) expect(parties.has(occupier)).toBe(true);
      }
    }
  });

  it("is deterministic", () => {
    const again = run(bases[0]!, YEARS, BOOST);
    expect(JSON.stringify(again.society.history.events)).toBe(
      JSON.stringify(runs[0]!.society.history.events),
    );
    expect(JSON.stringify(again.society.history.wars)).toBe(
      JSON.stringify(runs[0]!.society.history.wars),
    );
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
        for (const p of taken) ctx.state.provinceOwner[p] = -1;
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
        if (skipFall) ctx.state.realmAlive[gone] = 0;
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
      s.realmAlive.push(1);
      s.realmCapital.push(-1);
      s.realmGovernment.push(0);
      s.provinceOwner[id] = id;
      s.provincePeople[id] = 0;
      s.provincePopulation[id] = 30_000;
    }
    return ctx;
  }

  it("has the 30-year rule", () => {
    expect(YOUNG_REALM_YEARS).toBe(30);
  });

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

  it("an ambitious ruler declares more often", () => {
    const [b, m] = [declarations(bold).length, declarations(meek).length];
    expect(m).toBeGreaterThan(0);
    expect(b / m).toBeGreaterThan(1.3);
  });

  it("war-declared cites the ruler's trait", () => {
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
