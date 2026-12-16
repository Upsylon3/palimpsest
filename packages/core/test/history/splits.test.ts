import { beforeAll, describe, expect, it, vi } from "vitest";
import { createDemographySystem, createExpansionSystem } from "../../src/history/demography";
import { createSettlementIndex, createSettlementsSystem } from "../../src/history/settlements";
import { simulateHistory, type HistorySystem, type SimContext } from "../../src/history/simulate";
import { SPLIT_KM, createSplitsSystem } from "../../src/history/splits";
import { stateAt } from "../../src/history/state";
import type { HistoryEvent } from "../../src/history/types";
import { NoSoundChangeError, lexiconDistance } from "../../src/language/sound-change";
import { foundPeoples } from "../../src/peoples/peoples";
import { createStreams } from "../../src/rng/streams";
import { worldDigest } from "../../src/world/digest";
import { registerName } from "../../src/language/names";
import { generateWorld } from "../../src/world/generate";
import type { World } from "../../src/world/types";
import { contextFor, sixProvinces } from "./helpers";

const derive = vi.hoisted(() => ({ failure: undefined as Error | undefined }));
vi.mock("../../src/language/sound-change", async (original) => {
  const actual = await original<typeof import("../../src/language/sound-change")>();
  return {
    ...actual,
    deriveLanguage: (...args: Parameters<typeof actual.deriveLanguage>) => {
      if (derive.failure !== undefined) throw derive.failure;
      return actual.deriveLanguage(...args);
    },
  };
});

const SEEDS = ["palimpsest-golden", "inv-0", "det-0", "a", "history-5"];
const YEARS = 900;
const LOW_KM = 150;

let bases: World[];
beforeAll(() => {
  bases = SEEDS.map((seed) => generateWorld({ seed, size: "tiny", historyYears: 100 }));
}, 120_000);

/** A tiny world's history run by hand, with the splits system's distance lowered to `splitKm`. */
function run(base: World, years: number, splitKm: number | undefined): SimContext {
  const ctx = contextFor(base, years);
  foundPeoples(ctx, createStreams(base.settings.seed)("peoples"));
  const index = createSettlementIndex();
  const systems: HistorySystem[] = [
    createDemographySystem(),
    createExpansionSystem(index),
    createSettlementsSystem(index),
  ];
  if (splitKm !== undefined) systems.push(createSplitsSystem({ splitKm }));
  ctx.society.history = simulateHistory(ctx, systems);
  return ctx;
}

const splitsOf = (ctx: SimContext): HistoryEvent[] =>
  ctx.society.history.events.filter((e) => e.type === "people-split");

describe("constants", () => {
  it("has the distances of the brief and runs every 25 years", () => {
    expect(SPLIT_KM).toEqual({ tiny: 300, standard: 750, deep: 900 });
    const system = createSplitsSystem();
    expect(system.name).toBe("splits");
    expect(system.every).toBe(25);
  });
});

describe("splits on tiny worlds with a short distance", () => {
  let runs: SimContext[];
  beforeAll(() => {
    runs = bases.map((b) => run(b, YEARS, LOW_KM));
  }, 240_000);

  it("grows the number of peoples", () => {
    let grew = 0;
    for (const ctx of runs) {
      const founded = ctx.society.history.events.filter((e) => e.type === "people-founded");
      if (ctx.society.peoples.length > founded.length) grew++;
      expect(ctx.society.peoples.length).toBe(founded.length + splitsOf(ctx).length);
    }
    expect(grew).toBeGreaterThanOrEqual(3);
  });

  it("derives each daughter language 0.1 to 0.5 from its parent's, and records the parent", () => {
    let daughters = 0;
    for (const ctx of runs) {
      const { peoples, languages } = ctx.society;
      for (const p of peoples) {
        expect(p.languageId).toBe(p.id);
        if (p.parent < 0) continue;
        daughters++;
        const parent = peoples[p.parent]!;
        const d = lexiconDistance(languages[parent.languageId]!, languages[p.languageId]!);
        expect(d).toBeGreaterThanOrEqual(0.1);
        expect(d).toBeLessThanOrEqual(0.5);
        expect(languages[p.languageId]!.parent).toBe(parent.languageId);
        expect(languages[p.languageId]!.born).toBe(p.founded);
        expect(languages[p.languageId]!.nameId).toBeGreaterThanOrEqual(0);
        // The parent's language is left as it was.
        expect(languages[parent.languageId]!.parent).toBe(peoples[parent.parent]?.languageId ?? -1);
      }
    }
    expect(daughters).toBeGreaterThan(0);
  });

  it("names a daughter from at least one concept of its parent's name", () => {
    let checked = 0;
    for (const ctx of runs) {
      const { peoples, names } = ctx.society;
      for (const p of peoples) {
        if (p.parent < 0) continue;
        const own = names[p.nameId]!;
        const parent = names[peoples[p.parent]!.nameId]!;
        expect(own.kind).toBe("people");
        expect(own.languageId).toBe(p.languageId);
        expect(own.coinedYear).toBe(p.founded);
        expect(own.coinedBy).toBe(p.id);
        expect(own.text).not.toBe(parent.text);
        expect(parent.concepts.length).toBeGreaterThan(0);
        expect(
          own.concepts.some((c) => parent.concepts.includes(c)),
          `${parent.text} (${parent.concepts.join(" ")}) -> ${own.text} (${own.concepts.join(" ")})`,
        ).toBe(true);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it("records each split with causes and effects that match the state", () => {
    let seen = 0;
    for (const ctx of runs) {
      const { events } = ctx.society.history;
      for (const e of splitsOf(ctx)) {
        seen++;
        const [parent, daughter] = e.peoples as [number, number];
        const people = ctx.society.peoples[daughter]!;
        expect(e.year % 25).toBe(0);
        expect(e.notable).toBe(true);
        expect(people.parent).toBe(parent);
        expect(people.founded).toBe(e.year);
        expect(people.originProvince).toBe(e.province);
        expect(e.provinces).toContain(e.province);
        expect(e.cell).toBe(ctx.world.provinces.provinces[e.province]!.seat);

        // The group's oldest province is the origin.
        const oldest = Math.min(...e.provinces.map((p) => ctx.state.provinceSettled[p]!));
        expect(ctx.state.provinceSettled[e.province]).toBe(oldest);

        const [kind, ...rest] = e.causes;
        expect(kind?.kind).toBe("condition");
        if (kind?.kind === "condition") {
          expect(["separated-by-sea", "distance-from-kin"]).toContain(kind.code);
          expect(kind.people).toBe(parent);
        }
        const founding = rest.find((c) => c.kind === "event");
        expect(founding).toBeDefined();
        if (founding?.kind === "event") {
          const f = events[founding.event]!;
          expect(["province-settled", "people-founded"]).toContain(f.type);
          expect(f.province).toBe(e.province);
          expect(f.id).toBeLessThan(e.id);
        }

        const moved = e.effects.filter((x) => x.kind === "people");
        expect(
          moved.map((x) => (x.kind === "people" ? x.province : -1)).sort((a, b) => a - b),
        ).toEqual([...e.provinces].sort((a, b) => a - b));
        for (const x of moved) if (x.kind === "people") expect(x.people).toBe(daughter);
        expect(e.effects).toContainEqual({ kind: "people-alive", people: daughter, alive: true });

        const before = stateAt(ctx.society.history, e.year - 1);
        const after = stateAt(ctx.society.history, e.year);
        for (const p of e.provinces) {
          // A province settled in the very year of the split was nobody's the year before.
          expect(before.provincePeople[p]).toBe(
            ctx.state.provinceSettled[p] === e.year ? -1 : parent,
          );
          expect(after.provincePeople[p]).toBe(daughter);
        }
        expect(before.peopleAlive[daughter] ?? 0).toBe(0);
        expect(after.peopleAlive[daughter]).toBe(1);
        const ended = e.effects.some(
          (x) => x.kind === "people-alive" && x.people === parent && !x.alive,
        );
        expect(after.peopleAlive[parent]).toBe(ended ? 0 : 1);
        expect(ctx.society.peoples[parent]!.ended).toBe(ended ? e.year : -1);
      }
    }
    expect(seen).toBeGreaterThan(0);
  });

  it("leaves the final state equal to the replayed log", () => {
    for (const ctx of runs) {
      const last = stateAt(ctx.society.history, YEARS);
      expect(Array.from(last.provincePeople)).toEqual(Array.from(ctx.state.provincePeople));
      expect(Array.from(last.peopleAlive)).toEqual(ctx.state.peopleAlive);
      for (const p of ctx.society.peoples) {
        expect(p.ended >= 0).toBe(ctx.state.peopleAlive[p.id] === 0);
      }
      // Every province a living people holds belongs to a living people.
      for (const owner of ctx.state.provincePeople) {
        if (owner >= 0) expect(ctx.state.peopleAlive[owner]).toBe(1);
      }
    }
  });

  it("draws only from its own stream: earlier events are those of a run without splits", () => {
    const withSplits = runs[0]!;
    const first = splitsOf(withSplits)[0];
    expect(first).toBeDefined();
    const without = run(bases[0]!, YEARS, undefined);
    const upTo = first!.id;
    expect(withSplits.society.history.events.slice(0, upTo)).toEqual(
      without.society.history.events.slice(0, upTo),
    );
  }, 60_000);

  it("is deterministic", () => {
    const again = run(bases[1]!, YEARS, LOW_KM);
    expect(again.society.history.events).toEqual(runs[1]!.society.history.events);
    expect(again.society.peoples).toEqual(runs[1]!.society.peoples);
    expect(again.society.languages).toEqual(runs[1]!.society.languages);
  }, 60_000);
});

describe("a generated world", () => {
  it("is deterministic with the default distance", () => {
    const a = generateWorld({ seed: "history-5", size: "tiny", historyYears: 600 });
    const b = generateWorld({ seed: "history-5", size: "tiny", historyYears: 600 });
    expect(worldDigest(a)).toBe(worldDigest(b));
  }, 60_000);
});

/** Six provinces, every one next to every other by land; province 5 also linked to 0 and 1 by sea. */
function cliqueOfSix(seafaring: number, seaKm: number) {
  const made = sixProvinces(bases[0]!, seafaring);
  const pm = made.ctx.world.provinces as {
    adjacencyStart: Int32Array;
    adjacency: Int32Array;
    seaKm: Float32Array;
  };
  const lists = [0, 1, 2, 3, 4, 5].map((p) => [0, 1, 2, 3, 4, 5].filter((q) => q !== p));
  pm.adjacencyStart = Int32Array.from([0, 5, 10, 15, 20, 25, 30]);
  pm.adjacency = Int32Array.from(lists.flat());
  pm.seaKm.fill(seaKm);
  return made;
}

/** A second people, so province 0 can belong to someone else. */
function addNeighbour(ctx: SimContext): void {
  ctx.society.peoples.push({
    ...ctx.society.peoples[0]!,
    id: 1,
    parent: -1,
    originProvince: 0,
  });
  ctx.state.peopleAlive.push(1);
}

/** A name record for people 0, so a daughter can be named from it. */
function nameParent(ctx: SimContext): void {
  const person = ctx.society.peoples[0]!;
  const record = registerName(ctx.book, {
    text: "Kerrow",
    gloss: "the white folk",
    languageId: 0,
    concepts: ["white", "folk"],
    kind: "people",
    coinedYear: 0,
    coinedBy: 0,
  });
  person.nameId = record.id;
}

/** Marks province `p` as held by people 0 since `year`, with a `province-settled` event for it. */
function hold(ctx: SimContext, p: number, year: number): number {
  ctx.state.provincePeople[p] = 0;
  ctx.state.provinceSettled[p] = year;
  ctx.state.provincePopulation[p] = 1000;
  return ctx.log.add({
    year,
    type: "province-settled",
    province: p,
    cell: ctx.world.provinces.provinces[p]!.seat,
    realms: [],
    peoples: [0],
    settlements: [],
    wars: [],
    provinces: [p],
    causes: [
      {
        kind: "condition",
        code: "population-pressure",
        province: 0,
        realm: -1,
        people: 0,
        value: 1,
      },
    ],
    effects: [{ kind: "people", province: p, people: 0 }],
    notable: false,
  });
}

describe("a failing language derivation", () => {
  function cutOff() {
    const { ctx, island } = cliqueOfSix(1, 500);
    const pm = ctx.world.provinces as { adjacencyStart: Int32Array; adjacency: Int32Array };
    pm.adjacencyStart = new Int32Array(7);
    pm.adjacency = new Int32Array(0);
    nameParent(ctx);
    hold(ctx, island, 10);
    return { ctx, system: createSplitsSystem({ splitKm: 1e9 }) };
  }

  it("defers the split when no sound change applies", () => {
    const { ctx, system } = cutOff();
    derive.failure = new NoSoundChangeError();
    try {
      for (const year of [25, 50, 75, 100, 125]) system.step(ctx, year);
    } finally {
      derive.failure = undefined;
    }
    expect(ctx.log.events.filter((e) => e.type === "people-split")).toHaveLength(0);
  });

  it("lets any other error out", () => {
    const { ctx, system } = cutOff();
    for (const year of [25, 50, 75, 100]) system.step(ctx, year);
    derive.failure = new TypeError("boom");
    try {
      expect(() => system.step(ctx, 125)).toThrow("boom");
    } finally {
      derive.failure = undefined;
    }
  });
});

describe("the rules on a constructed graph", () => {
  it("splits a group cut off for 100 years, and not before", () => {
    // A 500 km sea link is no connection (the limit is 400 km): the island is cut off.
    const { ctx, island } = cliqueOfSix(1, 500);
    const pm = ctx.world.provinces as { adjacencyStart: Int32Array; adjacency: Int32Array };
    pm.adjacencyStart = new Int32Array(7);
    pm.adjacency = new Int32Array(0);
    nameParent(ctx);
    hold(ctx, island, 10);
    const system = createSplitsSystem({ splitKm: 1e9 });
    for (const year of [25, 50, 75, 100]) system.step(ctx, year);
    expect(ctx.log.events.filter((e) => e.type === "people-split")).toHaveLength(0);
    system.step(ctx, 125);
    const [e] = ctx.log.events.filter((x) => x.type === "people-split");
    expect(e).toBeDefined();
    expect(e!.year).toBe(125);
    expect(e!.provinces).toEqual([island]);
    expect(e!.province).toBe(island);
    expect(e!.peoples).toEqual([0, 1]);
    const code = e!.causes[0]!;
    expect(code.kind === "condition" && code.code).toBe("separated-by-sea");
    expect(ctx.state.provincePeople[island]).toBe(1);
    expect(ctx.state.provincePeople[0]).toBe(0);
    expect(ctx.society.peoples[0]!.ended).toBe(-1);
    expect(ctx.society.peoples[1]!.parent).toBe(0);
    expect(ctx.society.peoples[1]!.originProvince).toBe(island);
  });

  it("leaves the settlements of a moved province with their founding people", () => {
    const { ctx, island } = cliqueOfSix(1, 500);
    const pm = ctx.world.provinces as { adjacencyStart: Int32Array; adjacency: Int32Array };
    pm.adjacencyStart = new Int32Array(7);
    pm.adjacency = new Int32Array(0);
    nameParent(ctx);
    hold(ctx, island, 10);
    const settlementEvent = ctx.log.add({
      year: 12,
      type: "settlement-founded",
      province: island,
      cell: ctx.world.provinces.provinces[island]!.seat,
      realms: [],
      peoples: [0],
      settlements: [0],
      wars: [],
      provinces: [island],
      causes: [{ kind: "event", event: 0 }],
      effects: [{ kind: "settlement-alive", settlement: 0, alive: true }],
      notable: false,
    });
    ctx.society.history.settlements.push({
      id: 0,
      nameId: -1,
      province: island,
      cell: ctx.world.provinces.provinces[island]!.seat,
      founded: 12,
      abandoned: -1,
      people: 0,
      names: [{ year: 12, nameId: -1 }],
    });
    ctx.state.settlementAlive.push(1);
    expect(settlementEvent).toBeGreaterThan(0);
    const system = createSplitsSystem({ splitKm: 1e9 });
    for (const year of [25, 50, 75, 100, 125]) system.step(ctx, year);
    const split = ctx.log.events.find((e) => e.type === "people-split");
    expect(split).toBeDefined();
    ctx.society.history.events = ctx.log.events;
    ctx.society.history.years = 125;
    ctx.society.history.snapshots = [
      {
        year: 0,
        provincePopulation: new Float32Array(6),
        provincePeople: new Int32Array(6).fill(-1),
        provinceOwner: new Int32Array(6).fill(-1),
        settlementPopulation: new Float32Array(1),
        settlementAlive: new Uint8Array(1),
        settlementRole: new Uint8Array(1),
        realmAlive: new Uint8Array(0),
        realmCapital: new Int32Array(0),
        realmGovernment: new Uint8Array(0),
        warActive: new Uint8Array(0),
        peopleAlive: new Uint8Array(2),
        realmRuler: new Int32Array(0),
        realmRegent: new Int32Array(0),
        realmLaw: new Uint8Array(0),
        realmWealth: new Float32Array(0),
        routeActive: new Uint8Array(0),
        realmOverlord: new Int32Array(0),
        treatyActive: new Uint8Array(0),
        provinceReligion: new Int32Array(6).fill(-1),
        realmReligion: new Int32Array(0),
        epidemicActive: new Uint8Array(0),
        peopleCulture: new Float32Array(0),
        settlementName: new Int32Array(0),
        realmInnovations: new Uint32Array(0),
        landmarkState: new Uint8Array(0),
      },
    ];
    const settlement = ctx.society.history.settlements[0]!;
    expect(settlement.people).toBe(0);
    expect(stateAt(ctx.society.history, 125).provincePeople[island]).toBe(1);
    expect(stateAt(ctx.society.history, 100).provincePeople[island]).toBe(0);
  });

  it("keeps a group joined by a short sea link", () => {
    const { ctx, island } = cliqueOfSix(1, 300);
    const pm = ctx.world.provinces as { adjacencyStart: Int32Array; adjacency: Int32Array };
    pm.adjacencyStart = new Int32Array(7);
    pm.adjacency = new Int32Array(0);
    hold(ctx, island, 10);
    const system = createSplitsSystem({ splitKm: 1e9 });
    for (let year = 25; year <= 300; year += 25) system.step(ctx, year);
    expect(ctx.log.events.filter((e) => e.type === "people-split")).toHaveLength(0);
  });

  it("splits a far group of at least 5 provinces once the people is 300 years old", () => {
    const { ctx } = cliqueOfSix(0, 200);
    nameParent(ctx);
    for (const p of [0, 1, 2, 3, 4, 5]) hold(ctx, p, p);
    const system = createSplitsSystem({ splitKm: 1 });
    system.step(ctx, 275);
    expect(ctx.log.events.filter((e) => e.type === "people-split")).toHaveLength(0);
    system.step(ctx, 300);
    const [e] = ctx.log.events.filter((x) => x.type === "people-split");
    expect(e).toBeDefined();
    const code = e!.causes[0]!;
    expect(code.kind === "condition" && code.code).toBe("distance-from-kin");
    expect([...e!.provinces].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5]);
    // The oldest province of the group, and the people keeps its origin.
    expect(e!.province).toBe(1);
    expect(ctx.state.provincePeople[0]).toBe(0);
    expect(ctx.society.peoples[0]!.ended).toBe(-1);
  });

  it("does not split a far group of four", () => {
    const { ctx } = cliqueOfSix(0, 200);
    for (const p of [0, 1, 2, 3, 4]) hold(ctx, p, p);
    const system = createSplitsSystem({ splitKm: 1 });
    system.step(ctx, 300);
    expect(ctx.log.events.filter((e) => e.type === "people-split")).toHaveLength(0);
  });

  it("ends a parent that holds nothing after the split", () => {
    const { ctx } = cliqueOfSix(0, 200);
    nameParent(ctx);
    addNeighbour(ctx);
    // People 1 holds the origin province; people 0 holds the far group of five.
    ctx.state.provincePeople[0] = 1;
    ctx.state.provinceSettled[0] = 0;
    for (const p of [1, 2, 3, 4, 5]) hold(ctx, p, p);
    const system = createSplitsSystem({ splitKm: 1 });
    system.step(ctx, 300);
    const [e] = ctx.log.events.filter((x) => x.type === "people-split");
    expect(e).toBeDefined();
    expect(e!.peoples).toEqual([0, 2]);
    expect(ctx.society.peoples[0]!.ended).toBe(300);
    expect(ctx.state.peopleAlive[0]).toBe(0);
    expect(ctx.state.peopleAlive[2]).toBe(1);
    expect(e!.effects).toContainEqual({ kind: "people-alive", people: 0, alive: false });
    expect(e!.effects).toContainEqual({ kind: "people-alive", people: 2, alive: true });
    // A people that ended splits no more.
    system.step(ctx, 325);
    expect(ctx.log.events.filter((x) => x.type === "people-split")).toHaveLength(1);
  });
});
