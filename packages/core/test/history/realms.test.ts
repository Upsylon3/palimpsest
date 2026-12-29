import { beforeAll, describe, expect, it } from "vitest";
import { setOwner } from "../../src/history/owned";
import {
  GOVERNMENT,
  endRealm,
  foundRealm,
  governmentFor,
  governmentGrew,
  strengthOf,
} from "../../src/history/realms";
import type { Cause, GovernmentForm, HistoryEvent } from "../../src/history/types";
import { generateWorld } from "../../src/world/generate";
import type { World } from "../../src/world/types";
import { editable } from "../editable";
import { readContext } from "./helpers";

const SEEDS = ["palimpsest-golden", "inv-0", "det-0", "a", "history-5"];
const YEARS = 900;

let worlds: World[];
beforeAll(() => {
  worlds = SEEDS.map((seed) => generateWorld({ seed, size: "tiny", historyYears: YEARS }));
}, 240_000);

const eventsOf = (w: World, ...types: string[]): HistoryEvent[] =>
  w.society.history.events.filter((e) => types.includes(e.type));

describe("governments", () => {
  const facts = (over: Partial<Parameters<typeof governmentFor>[1]> = {}) => ({
    provinces: 1,
    population: 50_000,
    peoples: 1,
    cityState: false,
    roams: false,
    vassals: 0,
    withVassals: 1,
    ...over,
  });

  it("governmentFor steps a realm by its provinces, its people and its peoples", () => {
    const { chiefdom, kingdom, empire, cityState, horde } = GOVERNMENT;
    for (const [before, over, after] of [
      // A chiefdom is a kingdom at 4 provinces or 300,000 people, for good.
      [chiefdom, { provinces: 3 }, chiefdom],
      [chiefdom, { provinces: 4 }, kingdom],
      [chiefdom, { provinces: 2, population: 300_000 }, kingdom],
      [kingdom, { provinces: 1, population: 10_000 }, kingdom],
      // A kingdom is an empire at 25 provinces holding 2 peoples, until it has under 15.
      [kingdom, { provinces: 25, peoples: 1 }, kingdom],
      [kingdom, { provinces: 24, peoples: 2 }, kingdom],
      [kingdom, { provinces: 25, peoples: 2 }, empire],
      [empire, { provinces: 15, peoples: 2 }, empire],
      [empire, { provinces: 14, peoples: 2 }, kingdom],
      // A city-state is one while its conditions hold.
      [chiefdom, { cityState: true }, cityState],
      [cityState, { cityState: true }, cityState],
      [cityState, { provinces: 4 }, kingdom],
      [cityState, { provinces: 2 }, chiefdom],
      // Herders without a city stay a chiefdom however wide, and a horde changes in its own ways.
      [chiefdom, { provinces: 12, population: 400_000, roams: true }, chiefdom],
      [horde, { provinces: 30, peoples: 2 }, horde],
    ] as const) {
      expect(governmentFor(before, facts(over)), `${before}, ${JSON.stringify(over)}`).toBe(after);
    }
  });

  it("governmentGrew calls each change of government growth or not", () => {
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
      [0, 4, true],
      [4, 1, true],
      [4, 0, false],
    ];
    for (const [before, after, grew] of table) {
      expect(governmentGrew(before, after), `${before} to ${after}`).toBe(grew);
    }
  });
});

describe("realms on five tiny seeds", () => {
  it("labels each government change by its transition, or cites the revolt behind it", () => {
    expect(worlds.flatMap((w) => eventsOf(w, "government-changed")).length).toBeGreaterThan(0);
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
            expect([
              "revolt",
              "province-conquered",
              "league-formed",
              // A raiders' haven begins with a raid, and ends when its harbour burns.
              "raid",
              "settlement-sacked",
              "league-joined",
              "league-parted",
              "temple-founded",
            ]).toContain(w.society.history.events.get(cause.event)!.type);
          } else if (f.form === GOVERNMENT.horde) {
            expect(cause.code).toBe("clan-leader");
          } else {
            const ends = ["clans-part", "protection", "long-rule", "decline"];
            expect([
              governmentGrew(before!, f.form) ? "growth" : "decline",
              ...(before === GOVERNMENT.horde ? ends : []),
              ...(before === GOVERNMENT.haven ? ["raids-over", "growth"] : []),
            ]).toContain(cause.code);
          }
        }
      }
    }
  });

  it("cites only an event that removed the capital for a capital move", () => {
    expect(worlds.flatMap((w) => eventsOf(w, "capital-moved")).length).toBeGreaterThan(0);
    for (const w of worlds) {
      const { events } = w.society.history;
      for (const e of eventsOf(w, "capital-moved")) {
        for (const c of e.causes) {
          if (c.kind !== "event") continue;
          const cause = events.get(c.event)!;
          // A horde that settles down takes its largest town for its seat.
          if (cause.type === "government-changed") continue;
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
    const ctx = readContext(editable(w));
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
    setOwner(s, cap.province, -1);
    const second = foundRealm(ctx, 300, [cap.province], cap.id, people, [cause]);
    const realms = ctx.society.history.realms;
    expect(second).not.toBe(first);
    const text = (id: number): string => ctx.book.records[realms[id]!.nameId]!.text.toLowerCase();
    expect(text(second)).not.toBe(text(first));
    expect(s.realmAlive[first]).toBe(0);
    expect(s.realmAlive[second]).toBe(1);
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
        if (cause.kind === "event") {
          expect(["revolt", "colony-freed", "league-parted"]).toContain(
            events.get(cause.event)!.type,
          );
        } else expect(cause.code).toBe("growth");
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
        const settled = e.causes.some(
          (c) => c.kind === "event" && events.get(c.event)!.type === "government-changed",
        );
        expect(settled || hasCondition(e.causes, "lost-capital")).toBe(true);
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
      // A realm is made alive by one event only, and every name is its own.
      const alive = w.society.history.events.flatMap((e) =>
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
