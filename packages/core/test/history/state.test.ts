import { beforeAll, describe, expect, it } from "vitest";
import { simulateHistory } from "../../src/history/simulate";
import {
  applyEffects,
  everyYear,
  stateAt,
  statesOf,
  type YearState,
} from "../../src/history/state";
import type { History, HistoryEvent, Snapshot } from "../../src/history/types";
import { foundPeoples } from "../../src/peoples/peoples";
import { createStreams } from "../../src/rng/streams";
import { createHistorySystems, generateWorld } from "../../src/world/generate";
import type { World } from "../../src/world/types";
import { LooseEvents } from "../editable";
import { contextFor, flipper } from "./helpers";

let tiny: World;
beforeAll(() => {
  tiny = generateWorld({ seed: "palimpsest-golden", size: "tiny" });
});

const DISCRETE = [
  "provincePeople",
  "provinceOwner",
  "settlementAlive",
  "settlementRole",
  "realmAlive",
  "realmCapital",
  "realmGovernment",
  "warActive",
  "peopleAlive",
] as const;

function run(world: World, years: number): History {
  return simulateHistory(contextFor(world, years), [flipper]);
}

describe("stateAt", () => {
  it("equals the snapshot at every snapshot year (100, 125 and 3000 years)", () => {
    for (const years of [100, 125, 3000]) {
      const history = run(tiny, years);
      for (const s of history.snapshots) {
        const state = stateAt(history, s.year);
        expect(state.year).toBe(s.year);
        for (const key of [...DISCRETE, "provincePopulation", "settlementPopulation"] as const) {
          expect(state[key]).toEqual(s[key]);
        }
      }
    }
  });

  it("draws what a disaster cost a town in its own year, and everyYear draws the same", () => {
    const h = tiny.society.history;
    const at = (snapshot: Snapshot, people: number): Snapshot => ({
      ...snapshot,
      settlementPopulation: snapshot.settlementPopulation.map((v, i) => (i === 0 ? people : v)),
    });
    const [a, b] = [h.snapshots[4]!, h.snapshots[5]!];
    const year = a.year + 10;
    const sack: HistoryEvent = {
      ...h.events.get(0)!,
      year,
      effects: [{ kind: "damage", settlement: 0, share: 0.5, before: 1300, after: 700 }],
    };
    const history: History = {
      ...h,
      events: new LooseEvents([sack]),
      snapshots: [at(a, 1000), at(b, 900)],
    };
    const people = (y: number): number => stateAt(history, y).settlementPopulation[0]!;
    expect([0, 9, 10, 30, 49].map((n) => Math.round(people(a.year + n)))).toEqual([
      1000, 1270, 700, 800, 895,
    ]);
    // The others are drawn as they always were: straight from one snapshot to the next.
    const half = (a.settlementPopulation[1]! + b.settlementPopulation[1]!) / 2;
    expect(stateAt(history, a.year + 25).settlementPopulation[1]).toBeCloseTo(half, 1);
    const last = {
      ...history,
      years: b.year,
      snapshots: [{ ...at(a, 1000), year: 0 }, at(b, 900)],
    };
    for (const s of everyYear(last)) {
      expect(s.settlementPopulation).toEqual(stateAt(last, s.year).settlementPopulation);
    }
  });

  it("gives who goes through the years the same, forwards, backwards and by leaps", () => {
    const h = tiny.society.history;
    const states = statesOf(h);
    for (const year of [399, 400, 48, 49, 50, 51, 99, 100, 101, 97, 270, 210, 0, 1]) {
      expect(states(year)).toEqual(stateAt(h, year));
    }
  });

  it("returns copies that do not alias the snapshot", () => {
    const history = run(tiny, 100);
    const state = stateAt(history, 50);
    state.provinceOwner.fill(99);
    expect(history.snapshots[1]!.provinceOwner.includes(99)).toBe(false);
  });

  it("replays from each snapshot to the next and reproduces its discrete fields", () => {
    const history = run(tiny, 125);
    for (let i = 0; i + 1 < history.snapshots.length; i++) {
      const from: Snapshot = history.snapshots[i]!;
      const to: Snapshot = history.snapshots[i + 1]!;
      const state = stateAt(history, from.year);
      const effects = history.events
        .filter((e) => e.year > from.year && e.year <= to.year)
        .flatMap((e) => e.effects);
      expect(effects.length).toBeGreaterThan(0);
      applyEffects(state, effects);
      for (const key of DISCRETE) expect(state[key]).toEqual(to[key]);
      // The same, one year at a time through stateAt.
      const direct = stateAt(history, to.year - 1);
      applyEffects(
        direct,
        history.events.filter((e) => e.year === to.year).flatMap((e) => e.effects),
      );
      for (const key of DISCRETE) expect(direct[key]).toEqual(to[key]);
    }
  });

  it("interpolates populations linearly between the snapshots", () => {
    const history = run(tiny, 100);
    const [a, b] = [history.snapshots[0]!, history.snapshots[1]!];
    const mid = stateAt(history, 25);
    for (let p = 0; p < mid.provincePopulation.length; p++) {
      expect(mid.provincePopulation[p]).toBeCloseTo(
        (a.provincePopulation[p]! + b.provincePopulation[p]!) / 2,
        1,
      );
    }
  });

  it("throws a RangeError outside [0, years]", () => {
    const history = run(tiny, 100);
    expect(() => stateAt(history, -1)).toThrow(RangeError);
    expect(() => stateAt(history, 101)).toThrow(RangeError);
    expect(() => stateAt(history, NaN)).toThrow(RangeError);
    expect(() => stateAt(history, 0)).not.toThrow();
    expect(() => stateAt(history, 100)).not.toThrow();
  });
});

describe("applyEffects", () => {
  it("applies each kind of effect", () => {
    const state: YearState = {
      year: 0,
      provincePopulation: new Float32Array(2),
      provincePeople: new Int32Array(2).fill(-1),
      provinceOwner: new Int32Array(2).fill(-1),
      settlementPopulation: new Float32Array(1),
      settlementAlive: new Uint8Array(1),
      settlementRole: new Uint8Array(1),
      realmAlive: new Uint8Array(1),
      realmCapital: new Int32Array(1).fill(-1),
      realmGovernment: new Uint8Array(1),
      warActive: new Uint8Array(1),
      peopleAlive: new Uint8Array(1),
      realmRuler: new Int32Array(1).fill(-1),
      realmRegent: new Int32Array(1).fill(-1),
      realmLaw: new Uint8Array(1),
      realmWealth: new Float32Array(1),
      routeActive: new Uint8Array(0),
      realmOverlord: new Int32Array(1).fill(-1),
      treatyActive: new Uint8Array(0),
      provinceReligion: new Int32Array(2).fill(-1),
      realmReligion: new Int32Array(1).fill(-1),
      epidemicActive: new Uint8Array(1),
      peopleCulture: new Float32Array(0),
      settlementName: new Int32Array(0),
      realmInnovations: new Uint32Array(1),
      landmarkState: new Uint8Array(0),
    };
    applyEffects(state, [
      { kind: "owner", province: 1, realm: 0 },
      { kind: "people", province: 0, people: 0 },
      { kind: "settlement-alive", settlement: 0, alive: true },
      { kind: "settlement-role", settlement: 0, role: 2 },
      { kind: "realm-alive", realm: 0, alive: true },
      { kind: "capital", realm: 0, settlement: 0 },
      { kind: "government", realm: 0, form: 3 },
      { kind: "war-active", war: 0, active: true },
      { kind: "people-alive", people: 0, alive: true },
      { kind: "owner", province: 1, realm: -1 },
      { kind: "ruler", realm: 0, character: 4 },
      { kind: "regent", realm: 0, character: 7 },
      { kind: "province-religion", province: 1, religion: 2 },
      { kind: "realm-religion", realm: 0, religion: 3 },
      { kind: "epidemic-active", epidemic: 0, active: true },
    ]);
    expect(Array.from(state.provinceOwner)).toEqual([-1, -1]);
    expect(Array.from(state.provincePeople)).toEqual([0, -1]);
    expect([state.settlementAlive[0], state.settlementRole[0]]).toEqual([1, 2]);
    expect([state.realmAlive[0], state.realmCapital[0], state.realmGovernment[0]]).toEqual([
      1, 0, 3,
    ]);
    expect([state.warActive[0], state.peopleAlive[0]]).toEqual([1, 1]);
    expect([state.realmRuler[0], state.realmRegent[0]]).toEqual([4, 7]);
    expect([state.provinceReligion[1], state.realmReligion[0]]).toEqual([2, 3]);
    expect(state.epidemicActive[0]).toBe(1);
  });

  it("stateAt matches the simulation on realmRuler and realmRegent at 20 random years", () => {
    const world = generateWorld({ seed: "chars-2", size: "tiny" });
    const years = 400;
    const ctx = contextFor(world, years);
    foundPeoples(ctx, ctx.streams("peoples"));
    const rng = createStreams("state-years")("pick");
    const picked = new Set(Array.from({ length: 20 }, () => rng.int(1, years)));
    const seen = new Map<number, { ruler: number[]; regent: number[] }>();
    const history = simulateHistory(ctx, createHistorySystems(), (year) => {
      if (picked.has(year)) {
        seen.set(year, { ruler: [...ctx.state.realmRuler], regent: [...ctx.state.realmRegent] });
      }
    });
    expect(history.reigns.length).toBeGreaterThan(10);
    for (const [year, sim] of seen) {
      const s = stateAt(history, year);
      const pad = (a: number[]): number[] => [
        ...a,
        ...Array<number>(s.realmRuler.length - a.length).fill(-1),
      ];
      expect(Array.from(s.realmRuler), `year ${year}`).toEqual(pad(sim.ruler));
      expect(Array.from(s.realmRegent), `year ${year}`).toEqual(pad(sim.regent));
    }
  });
});
