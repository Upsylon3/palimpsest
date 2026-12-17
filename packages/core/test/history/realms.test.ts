import { beforeAll, describe, expect, it } from "vitest";
import {
  GOVERNMENT,
  JOIN_CHANCE,
  LEVY_SHARE,
  createRealmsSystem,
  endRealm,
  foundRealm,
  governmentFor,
  governmentGrew,
  strengthOf,
} from "../../src/history/realms";
import { REVOLT_CHANCE, createUnrestSystem } from "../../src/history/unrest";
import { applyEffects, stateAt, type YearState } from "../../src/history/state";
import type { Cause, GovernmentForm, HistoryEvent, Snapshot } from "../../src/history/types";
import { worldDigest } from "../../src/world/digest";
import { generateWorld } from "../../src/world/generate";
import type { World } from "../../src/world/types";
import { readContext } from "./helpers";

const SEEDS = ["palimpsest-golden", "inv-0", "det-0", "a", "history-5"];
const YEARS = 900;

let worlds: World[];
beforeAll(() => {
  worlds = SEEDS.map((seed) => generateWorld({ seed, size: "tiny", historyYears: YEARS }));
}, 240_000);

const eventsOf = (w: World, ...types: string[]): HistoryEvent[] =>
  w.society.history.events.filter((e) => types.includes(e.type));

describe("constants and governmentFor", () => {
  it("has the systems of the brief", () => {
    const realms = createRealmsSystem();
    const unrest = createUnrestSystem();
    expect([realms.name, realms.every]).toEqual(["realms", 1]);
    expect([unrest.name, unrest.every]).toEqual(["unrest", 1]);
    expect(JOIN_CHANCE).toBe(0.03);
    expect(REVOLT_CHANCE).toBe(0.1);
    expect(LEVY_SHARE).toBe(0.02);
    expect(GOVERNMENT).toEqual({ chiefdom: 0, kingdom: 1, empire: 2, cityState: 3 });
  });

  const facts = (over: Partial<Parameters<typeof governmentFor>[1]> = {}) => ({
    provinces: 1,
    population: 50_000,
    peoples: 1,
    cityState: false,
    vassals: 0,
    withVassals: 1,
    ...over,
  });

  it("makes a chiefdom a kingdom at 4 provinces or 300,000 people", () => {
    expect(governmentFor(0, facts({ provinces: 3 }))).toBe(0);
    expect(governmentFor(0, facts({ provinces: 4 }))).toBe(1);
    expect(governmentFor(0, facts({ provinces: 2, population: 300_000 }))).toBe(1);
  });
  it("makes a kingdom an empire at 25 provinces holding 2 peoples, and back below 15", () => {
    expect(governmentFor(1, facts({ provinces: 25, peoples: 1 }))).toBe(1);
    expect(governmentFor(1, facts({ provinces: 24, peoples: 2 }))).toBe(1);
    expect(governmentFor(1, facts({ provinces: 25, peoples: 2 }))).toBe(2);
    expect(governmentFor(2, facts({ provinces: 15, peoples: 2 }))).toBe(2);
    expect(governmentFor(2, facts({ provinces: 14, peoples: 2 }))).toBe(1);
  });
  it("never steps a kingdom back to a chiefdom", () => {
    expect(governmentFor(1, facts({ provinces: 1, population: 10_000 }))).toBe(1);
  });
  it("makes a city-state when the conditions hold and ends it when they stop", () => {
    expect(governmentFor(0, facts({ cityState: true }))).toBe(3);
    expect(governmentFor(3, facts({ cityState: true }))).toBe(3);
    expect(governmentFor(3, facts({ provinces: 4 }))).toBe(1);
    expect(governmentFor(3, facts({ provinces: 2 }))).toBe(0);
  });
});

describe("governmentGrew", () => {
  const table: [GovernmentForm, GovernmentForm, boolean][] = [
    [0, 1, true],
    [0, 3, true],
    [1, 2, true],
    [3, 1, true],
    [3, 2, true],
    [2, 1, false],
    [3, 0, false],
    [1, 3, false],
    [2, 3, false],
  ];
  it("calls each change of government growth or not", () => {
    for (const [before, after, grew] of table) {
      expect(governmentGrew(before, after)).toBe(grew);
    }
  });
});

describe("realms on five tiny seeds", () => {
  it("has capital moves and government changes to check", () => {
    expect(worlds.flatMap((w) => eventsOf(w, "capital-moved")).length).toBeGreaterThan(0);
    expect(worlds.flatMap((w) => eventsOf(w, "government-changed")).length).toBeGreaterThan(0);
  });

  it("labels each government change by its transition, or cites the revolt behind it", () => {
    for (const w of worlds) {
      const form = new Map<number, GovernmentForm>();
      for (const e of w.society.history.events) {
        for (const f of e.effects) {
          if (f.kind !== "government") continue;
          const before = form.get(f.realm);
          form.set(f.realm, f.form);
          if (e.type !== "government-changed") continue;
          const cause = e.causes[0]!;
          if (cause.kind === "event") {
            expect(["revolt", "province-conquered"]).toContain(
              w.society.history.events[cause.event]!.type,
            );
          } else {
            expect(cause.code).toBe(governmentGrew(before!, f.form) ? "growth" : "decline");
          }
        }
      }
    }
  });

  it("cites only an event that removed the capital for a capital move", () => {
    for (const w of worlds) {
      const { events } = w.society.history;
      for (const e of eventsOf(w, "capital-moved")) {
        for (const c of e.causes) {
          if (c.kind !== "event") continue;
          const cause = events[c.event]!;
          expect(["revolt", "province-conquered", "settlement-abandoned"]).toContain(cause.type);
          // The cited event removed the old capital: it ended its settlement or took its province.
          const lost = e.causes.find((x) => x.kind === "condition" && x.code === "lost-capital");
          if (lost?.kind !== "condition")
            throw new Error("a capital move has a lost-capital cause");
          if (cause.type === "settlement-abandoned") {
            expect(cause.settlements).toContain(lost.value);
          } else {
            expect(cause.realms).toContain(e.realms[0]);
            expect(cause.provinces).toContain(lost.province);
          }
        }
      }
    }
  });

  it("gives a realm founded over a fallen realm's capital a new id and name", () => {
    const w = generateWorld({ seed: "palimpsest-golden", size: "tiny", historyYears: 100 });
    const ctx = readContext(w);
    const last = w.society.history.snapshots.at(-1)!;
    const s = ctx.state;
    s.provincePeople.set(last.provincePeople);
    s.provincePopulation.set(last.provincePopulation);
    s.settlementAlive = Array.from(last.settlementAlive);
    s.settlementRole = Array.from(last.settlementRole);
    s.settlementPopulation = Array.from(last.settlementPopulation);
    const cap = w.society.history.settlements.find((x) => last.settlementAlive[x.id] === 1)!;
    const people = last.provincePeople[cap.province]!;
    const cause: Cause = {
      kind: "condition",
      code: "growth",
      province: cap.province,
      realm: -1,
      people,
      value: 1,
    };
    const first = foundRealm(ctx, 200, [cap.province], cap.id, people, [cause]);
    endRealm(ctx, first, 250, -1);
    s.provinceOwner[cap.province] = -1;
    const second = foundRealm(ctx, 300, [cap.province], cap.id, people, [cause]);
    const realms = ctx.society.history.realms;
    expect(second).not.toBe(first);
    const text = (id: number): string => ctx.book.records[realms[id]!.nameId]!.text.toLowerCase();
    expect(text(second)).not.toBe(text(first));
    expect(s.realmAlive[first]).toBe(0);
    expect(s.realmAlive[second]).toBe(1);
  });

  it("form on every seed with a populous province", () => {
    const withRealms = worlds.filter((w) => w.society.history.realms.length > 0);
    expect(withRealms.length).toBeGreaterThanOrEqual(3);
  });

  it("keeps every alive realm's capital a living settlement inside a province it owns", () => {
    let checked = 0;
    for (const w of worlds) {
      const { snapshots, settlements } = w.society.history;
      for (const s of snapshots) {
        for (let r = 0; r < s.realmAlive.length; r++) {
          if (s.realmAlive[r] !== 1) continue;
          const cap = s.realmCapital[r]!;
          expect(cap).toBeGreaterThanOrEqual(0);
          expect(s.settlementAlive[cap]).toBe(1);
          expect(s.provinceOwner[settlements[cap]!.province]).toBe(r);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it("never lets a dead realm own a province, and every owned province has an alive owner", () => {
    for (const w of worlds) {
      for (const s of w.society.history.snapshots) {
        for (const owner of s.provinceOwner) {
          if (owner >= 0) expect(s.realmAlive[owner]).toBe(1);
        }
        // An alive realm owns at least one province.
        const owns = new Set(s.provinceOwner);
        for (let r = 0; r < s.realmAlive.length; r++) {
          if (s.realmAlive[r] === 1) expect(owns.has(r)).toBe(true);
        }
      }
    }
  });

  it("gives every realm event causes, and makes each cause point to an earlier event or a condition", () => {
    let seen = 0;
    for (const w of worlds) {
      const { events } = w.society.history;
      for (const e of eventsOf(
        w,
        "realm-founded",
        "government-changed",
        "capital-moved",
        "revolt",
        "province-joined",
        "realm-fell",
      )) {
        seen++;
        expect(e.causes.length).toBeGreaterThan(0);
        for (const c of e.causes) {
          if (c.kind === "event") expect(c.event).toBeLessThan(e.id);
          else expect(c.code.length).toBeGreaterThan(0);
        }
        expect(events[e.id]).toBe(e);
      }
    }
    expect(seen).toBeGreaterThan(0);
  });

  const hasCondition = (causes: Cause[], code: string): boolean =>
    causes.some((c) => c.kind === "condition" && c.code === code);

  it("records founding, joining, revolt and capital moves as the brief says", () => {
    let founded = 0;
    for (const w of worlds) {
      const { events, realms } = w.society.history;
      for (const e of eventsOf(w, "realm-founded")) {
        founded++;
        const id = e.realms[0]!;
        const realm = realms[id]!;
        expect(realm.foundingEvent).toBe(e.id);
        expect(realm.founded).toBe(e.year);
        // What the realm knows from the land of its capital comes last, after the ruler.
        const kinds = e.effects.map((f) => f.kind).filter((k) => k !== "innovation");
        expect(e.effects.slice(kinds.length).every((f) => f.kind === "innovation")).toBe(true);
        expect(kinds[0]).toBe("realm-alive");
        expect(kinds.slice(1, -5).every((k) => k === "owner")).toBe(true);
        expect(kinds.length).toBeGreaterThanOrEqual(6);
        expect(kinds.slice(-5)).toEqual([
          "capital",
          "government",
          "law",
          "realm-religion",
          "ruler",
        ]);
        const cause = e.causes[0]!;
        if (cause.kind === "event") expect(events[cause.event]!.type).toBe("revolt");
        else expect(cause.code).toBe("growth");
        const name = w.society.names[realm.nameId]!;
        expect(name.kind).toBe("realm");
        expect(name.coinedBy).toBe(realm.people);
      }
      for (const e of eventsOf(w, "province-joined")) {
        expect(hasCondition(e.causes, "kinship")).toBe(true);
      }
      for (const e of eventsOf(w, "revolt")) {
        expect(
          hasCondition(e.causes, "foreign-rule") ||
            hasCondition(e.causes, "overextension") ||
            hasCondition(e.causes, "grievance"),
        ).toBe(true);
      }
      for (const e of eventsOf(w, "capital-moved")) {
        expect(hasCondition(e.causes, "lost-capital")).toBe(true);
      }
    }
    expect(founded).toBeGreaterThan(0);
  });

  it("never brings a fallen realm back, and gives every realm its own name", () => {
    for (const w of worlds) {
      const { realms, snapshots } = w.society.history;
      for (const r of realms) {
        let died = false;
        for (const s of snapshots) {
          if (s.year < r.founded) continue;
          if (s.realmAlive[r.id] === 1) expect(died).toBe(false);
          else if (r.ended >= 0 && s.year >= r.ended) died = true;
        }
        if (r.ended >= 0) {
          expect(r.ended).toBeGreaterThanOrEqual(r.founded);
          expect(snapshots.at(-1)!.realmAlive[r.id]).toBe(0);
        }
      }
      // A realm is made alive by one realm-founded event only, and every name is its own.
      const alive = eventsOf(w, "realm-founded").flatMap((e) =>
        e.effects.filter((f) => f.kind === "realm-alive" && f.alive),
      );
      expect(alive.length).toBe(realms.length);
      expect(new Set(realms.map((r) => w.society.names[r.nameId]!.text.toLowerCase())).size).toBe(
        realms.length,
      );
    }
  });

  it("ends a realm with a realm-fell event caused by what took its last province", () => {
    for (const w of worlds) {
      const { events, realms } = w.society.history;
      for (const r of realms.filter((x) => x.ended >= 0)) {
        const fell = events.filter((e) => e.type === "realm-fell" && e.realms[0] === r.id);
        expect(fell.length).toBe(1);
        expect(fell[0]!.year).toBe(r.ended);
        expect(fell[0]!.effects).toContainEqual({ kind: "realm-alive", realm: r.id, alive: false });
        expect(fell[0]!.causes.length).toBeGreaterThan(0);
      }
    }
  });

  const replayed = (w: World, upTo: Snapshot): YearState => {
    const first = w.society.history.snapshots[0]!;
    const state: YearState = {
      year: upTo.year,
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
    for (const e of w.society.history.events) {
      if (e.year > upTo.year) break;
      applyEffects(state, e.effects);
    }
    return state;
  };

  it("reproduces the snapshots' owners, realms, capitals and governments by replaying the events", () => {
    let realmsSeen = 0;
    for (const w of worlds) {
      for (const s of w.society.history.snapshots) {
        const r = replayed(w, s);
        expect(Array.from(r.provinceOwner)).toEqual(Array.from(s.provinceOwner));
        expect(Array.from(r.realmAlive)).toEqual(Array.from(s.realmAlive));
        expect(Array.from(r.realmCapital)).toEqual(Array.from(s.realmCapital));
        expect(Array.from(r.realmGovernment)).toEqual(Array.from(s.realmGovernment));
        realmsSeen += s.realmAlive.length;
      }
      // stateAt agrees at the present too.
      const last = w.society.history.snapshots.at(-1)!;
      const at = stateAt(w.society.history, w.society.history.years);
      expect(Array.from(at.provinceOwner)).toEqual(Array.from(last.provinceOwner));
    }
    expect(realmsSeen).toBeGreaterThan(0);
  });

  it("is deterministic", () => {
    const again = generateWorld({ seed: SEEDS[0]!, size: "tiny", historyYears: YEARS });
    expect(worldDigest(again)).toBe(worldDigest(worlds[0]!));
  });
});

describe("strengthOf", () => {
  it("is 2 % of the population of the provinces the realm owns", () => {
    let checked = 0;
    for (const w of worlds) {
      const ctx = readContext(w);
      const last = w.society.history.snapshots.at(-1)!;
      // The world's state is not kept, so rebuild the pieces strengthOf reads from the snapshot.
      ctx.state.provinceOwner.set(last.provinceOwner);
      ctx.state.provincePopulation.set(last.provincePopulation);
      for (let r = 0; r < last.realmAlive.length; r++) {
        if (last.realmAlive[r] !== 1) continue;
        let people = 0;
        for (let p = 0; p < last.provinceOwner.length; p++) {
          if (last.provinceOwner[p] === r) people += last.provincePopulation[p]!;
        }
        expect(strengthOf(r, ctx)).toBeCloseTo(0.02 * people, 6);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});
