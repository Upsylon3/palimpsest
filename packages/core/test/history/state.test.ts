import { beforeAll, describe, expect, it } from "vitest";
import { simulateHistory } from "../../src/history/simulate";
import { applyEffects, stateAt, type YearState } from "../../src/history/state";
import type { Effect, History, Snapshot } from "../../src/history/types";
import { generateWorld } from "../../src/world/generate";
import type { World } from "../../src/world/types";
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
  "realmRuler",
  "realmLaw",
] as const;

function run(world: World, years: number): History {
  return simulateHistory(contextFor(world, years), [flipper]);
}

describe("stateAt", () => {
  it.each([100, 125, 3000])("equals the snapshot at every snapshot year (%i years)", (years) => {
    const history = run(tiny, years);
    for (const s of history.snapshots) {
      const state = stateAt(history, s.year);
      expect(state.year).toBe(s.year);
      for (const key of [...DISCRETE, "provincePopulation", "settlementPopulation"] as const) {
        expect(state[key]).toEqual(s[key]);
      }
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

  it("replays ruler and law effects", () => {
    const snapshot = (year: number, ruler: number, law: number): Snapshot => ({
      year,
      provincePopulation: new Float32Array(1),
      provincePeople: new Int32Array(1).fill(-1),
      provinceOwner: new Int32Array(1).fill(-1),
      settlementPopulation: new Float32Array(0),
      settlementAlive: new Uint8Array(0),
      settlementRole: new Uint8Array(0),
      realmAlive: Uint8Array.of(1),
      realmCapital: Int32Array.of(-1),
      realmGovernment: new Uint8Array(1),
      warActive: new Uint8Array(0),
      peopleAlive: new Uint8Array(0),
      realmRuler: Int32Array.of(ruler),
      realmLaw: Uint8Array.of(law),
    });
    const effects: Effect[] = [
      { kind: "ruler", realm: 0, character: 3 },
      { kind: "law", realm: 0, law: 2 },
    ];
    const history: History = {
      years: 50,
      events: [
        {
          id: 0,
          year: 10,
          type: "succession",
          province: -1,
          cell: -1,
          realms: [0],
          peoples: [],
          settlements: [],
          wars: [],
          provinces: [],
          characters: [3],
          dynasties: [],
          causes: [{ kind: "event", event: 0 }],
          effects,
          notable: false,
        },
      ],
      snapshots: [snapshot(0, -1, 0), snapshot(50, 3, 2)],
      settlements: [],
      realms: [],
      wars: [],
      characters: [],
      dynasties: [],
      marriages: [],
    };
    expect(stateAt(history, 20).realmRuler[0]).toBe(3);
    expect(stateAt(history, 20).realmLaw[0]).toBe(2);
    expect(stateAt(history, 5).realmRuler[0]).toBe(-1);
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
      realmLaw: new Uint8Array(1),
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
    ]);
    expect(Array.from(state.provinceOwner)).toEqual([-1, -1]);
    expect(Array.from(state.provincePeople)).toEqual([0, -1]);
    expect([state.settlementAlive[0], state.settlementRole[0]]).toEqual([1, 2]);
    expect([state.realmAlive[0], state.realmCapital[0], state.realmGovernment[0]]).toEqual([
      1, 0, 3,
    ]);
    expect([state.warActive[0], state.peopleAlive[0]]).toEqual([1, 1]);
  });
});

describe("stateAt speed on a standard world", () => {
  it("takes at most 5 ms", () => {
    const world = generateWorld({ seed: "det-0", size: "standard" });
    const history = simulateHistory(contextFor(world, 1500), [flipper]);
    stateAt(history, 777); // warm up
    // The median of several runs: one slow run under a loaded machine says nothing about the cost.
    const times: number[] = [];
    for (let i = 0; i < 21; i++) {
      const t0 = performance.now();
      stateAt(history, 49 + ((i * 73) % 1400));
      times.push(performance.now() - t0);
    }
    times.sort((x, y) => x - y);
    expect(times[10]).toBeLessThanOrEqual(5);
  }, 180_000);
});
