import { beforeAll, describe, expect, it } from "vitest";
import {
  RELIGION,
  createReligionSystem,
  folkAspects,
  type Cradle,
} from "../../src/history/religion";
import { asksAt, changed } from "../../src/history/asks";
import { HUNGER } from "../../src/history/hunger";
import { simulateHistory, type HistorySystem, type SimContext } from "../../src/history/simulate";
import { applyEffects, stateAt, type YearState } from "../../src/history/state";
import {
  ASKS,
  type History,
  type HistoryEvent,
  type Landmark,
  type Religion,
} from "../../src/history/types";
import { foundPeoples } from "../../src/peoples/peoples";
import { createStreams } from "../../src/rng/streams";
import { createHistorySystems, generateWorld } from "../../src/world/generate";
import { contextFor } from "./helpers";

const YEARS = 1000;

/**
 * One standard history (seed `faith-1`, 1000 years), run once with the prophet and schism chances
 * raised so that both happen often. A last system notes each new prophet's city's population and
 * the provinces' religions in 20 random years. Every test below checks a rule on it.
 */
let ctx: SimContext;
let h: History;
const cityAt = new Map<number, number>();
const seen = new Map<number, Int32Array>();
beforeAll(() => {
  const base = generateWorld({ seed: "faith-1", size: "standard", historyYears: 100 });
  ctx = contextFor(base, YEARS);
  foundPeoples(ctx, ctx.streams("peoples"));
  const pick = createStreams("religion-years")("pick");
  const picked = new Set(Array.from({ length: 20 }, () => pick.int(1, YEARS)));
  let read = 0;
  const probe: HistorySystem = {
    name: "probe",
    every: 1,
    step(c, year) {
      for (; read < c.log.events.length; read++) {
        const e = c.log.events[read]!;
        if (e.type === "religion-founded") {
          cityAt.set(e.id, c.state.settlementPopulation[e.settlements[0]!]!);
        }
      }
      if (picked.has(year)) seen.set(year, c.state.provinceReligion.slice());
    },
  };
  const systems = createHistorySystems().map((s) =>
    s.name === "religion"
      ? createReligionSystem({ prophetChance: 0.05, schismChance: 0.05, councilChance: 0.05 })
      : s,
  );
  h = simulateHistory(ctx, [...systems, probe]);
  ctx.society.history = h;
}, 300_000);

/** The state just before event `e`: the end of the year before, then that year's earlier events. */
function stateBefore(e: HistoryEvent): YearState {
  const s = stateAt(h, e.year - 1);
  for (const x of h.events) {
    if (x.id >= e.id) break;
    if (x.year === e.year) applyEffects(s, x.effects);
  }
  return s;
}

function km(a: number, b: number): number {
  const mesh = ctx.world.geography.mesh;
  const dx = mesh.x[a]! - mesh.x[b]!;
  const dy = mesh.y[a]! - mesh.y[b]!;
  return Math.sqrt(dx * dx + dy * dy);
}

/** Where a religion began: its first holy site, else its people's cradle. */
/** Where a faith comes from: its first holy site, or the cradle of its people until it has one. */
function originCell(r: Religion, year: number): number {
  const site = r.holySites[0] ?? -1;
  // A folk faith has no holy site before its first temple or ring of stones stands.
  const isHoly = (l: Landmark): boolean =>
    l.settlement === site && l.religion === r.id && l.built >= 0 && l.built < year;
  if (site >= 0 && (r.origin !== "folk" || h.landmarks.some(isHoly)))
    return h.settlements[site]!.cell;
  const province = ctx.society.peoples[r.people]!.originProvince;
  return ctx.world.provinces.provinces[province]!.seat;
}

describe("religion", () => {
  it("folk aspects follow the cradle", () => {
    const coastalHerding: Cradle = {
      coastal: 1,
      river: 0.1,
      forest: 0,
      open: 0.9,
      elevation: 100,
      temperature: 12,
      precipitation: 600,
      subsistence: "herding",
    };
    for (let i = 0; i < 20; i++) {
      const aspects = folkAspects(coastalHerding, createStreams(`folk-${i}`)("aspects"));
      expect(new Set(aspects.slice(0, 2))).toEqual(new Set(["sea", "sky"]));
    }
  });

  it("a prophet needs a crisis city", () => {
    const founded = h.events.filter((e) => e.type === "religion-founded");
    expect(founded.length).toBeGreaterThan(0);
    for (const e of founded) {
      expect(e.year).toBeGreaterThanOrEqual(RELIGION.firstProphet);
      expect(cityAt.get(e.id)!).toBeGreaterThanOrEqual(RELIGION.prophetCity);
      const cause = e.causes.find((c) => c.kind === "event");
      expect(cause, `religion-founded ${e.id} cites its crisis`).toBeDefined();
      const crisis = h.events[cause!.kind === "event" ? cause!.event : -1]!;
      if (crisis.type === "epidemic-began" || crisis.type === "epidemic-reached") {
        // An epidemic that brought sickness to the province within the last 10 years.
        const ep = h.epidemics[crisis.subjects[0]!.id]!;
        const sick = ep.provinces
          .map((p, i) => (p === e.province ? ep.infected[i]! : -1))
          .filter((y) => y >= 0 && y <= e.year && e.year - y <= RELIGION.crisisYears + 1);
        expect(sick.length, `epidemic ${ep.id} reached province ${e.province}`).toBeGreaterThan(0);
        continue;
      }
      expect([...HUNGER, "province-conquered"]).toContain(crisis.type);
      expect(crisis.provinces).toContain(e.province);
      expect(e.year - crisis.year).toBeLessThanOrEqual(RELIGION.crisisYears);
    }
  });

  it("a pious ruler takes up a missionary faith held in the realm", () => {
    // The ruler's own faith is the cause: a spouse's is another character's.
    const taken = h.events.filter(
      (e) =>
        e.type === "realm-converted" &&
        e.causes.some(
          (c) => c.kind === "condition" && c.code === "ruler-faith" && c.value === e.actor,
        ),
    );
    expect(taken.length).toBeGreaterThan(0);
    for (const e of taken) {
      const realm = e.realms[0]!;
      const faith = e.subjects[0]!.id;
      const before = stateBefore(e);
      expect(h.characters[e.actor]!.traits).toContain("pious");
      expect(h.religions[faith]!.proselytizing).toBe(true);
      const holds = before.provinceReligion.some(
        (r, p) => r === faith && before.provinceOwner[p] === realm,
      );
      expect(holds, `event ${e.id}: no province of realm ${realm} holds faith ${faith}`).toBe(true);
      const founding = e.causes.find((c) => c.kind === "event");
      expect(h.events[founding!.event]!.subjects[0]).toEqual({ kind: "religion", id: faith });
    }
  });

  it("conversion never targets an ended religion", () => {
    let conversions = 0;
    for (const e of h.events) {
      if (e.type === "province-converted" || e.type === "realm-converted") conversions++;
      for (const f of e.effects) {
        if (f.kind !== "province-religion" && f.kind !== "realm-religion") continue;
        const r = h.religions[f.religion]!;
        expect(r.ended < 0 || r.ended > e.year, `event ${e.id} takes up ended ${r.id}`).toBe(true);
      }
    }
    expect(conversions).toBeGreaterThan(0);
  });

  it("schism splits along the far realm", () => {
    const schisms = h.events.filter((e) => e.type === "religion-schism");
    expect(schisms.length).toBeGreaterThan(0);
    for (const e of schisms) {
      const child = h.religions[e.subjects[0]!.id]!;
      const parent = h.religions[e.subjects[1]!.id]!;
      const s = stateBefore(e);
      expect(child.aspects.filter((a, i) => parent.aspects[i] !== a)).toHaveLength(1);
      // Over what a council decided: another realm than the one that holds the holy city.
      if (e.causes.some((c) => c.kind === "event")) {
        const home = s.provinceOwner[h.settlements[parent.holySites[0]!]!.province];
        expect(e.realms[0]).not.toBe(home);
        continue;
      }
      const held: number[] = [];
      s.provinceReligion.forEach((f, p) => f === parent.id && held.push(p));
      const realms = [...new Set(held.map((p) => s.provinceOwner[p]!).filter((r) => r >= 0))];
      const origin = originCell(parent, e.year);
      const distance = (r: number): number => km(h.settlements[s.realmCapital[r]!]!.cell, origin);
      const far = realms.sort((a, b) => distance(b) - distance(a) || a - b)[0];
      expect(e.realms[0]).toBe(far);
      expect([...e.provinces].sort((a, b) => a - b)).toEqual(
        held.filter((p) => s.provinceOwner[p] === far),
      );
    }
  });

  it("a schism or a council changes one thing that a faith asks, and says which", () => {
    let kept = 0;
    for (const e of h.events) {
      if (e.type !== "religion-schism" && e.type !== "council-held") continue;
      const cause = e.causes[0]!;
      if (cause.kind !== "condition") throw new Error(`event ${e.id} names no quarrel`);
      const faith = h.religions[e.subjects[0]!.id]!;
      const from = e.type === "council-held" ? faith : h.religions[faith.parent]!;
      const before = asksAt(from, e.type === "council-held" ? e.year - 1 : e.year);
      const change = { ask: ASKS[cause.value]!, wanted: cause.code === "rule-wanted" };
      expect([...asksAt(faith, e.year)].sort()).toEqual([...changed(before, change)].sort());
      expect([2, 3]).toContain(asksAt(faith, e.year).length);
      // Whoever leaves over a council keeps to what was asked before it.
      const council = e.causes.find((c) => c.kind === "event");
      if (council === undefined) continue;
      kept++;
      const year = h.events[council.event]!.year;
      expect([...asksAt(faith, e.year)].sort()).toEqual([...asksAt(from, year - 1)].sort());
    }
    expect(kept).toBeGreaterThan(0);
  });

  it("herders take up no faith that forbids meat", () => {
    let others = 0;
    for (const e of h.events) {
      if (e.type !== "province-converted") continue;
      if (!asksAt(h.religions[e.subjects[0]!.id]!, e.year).includes("no-meat")) continue;
      expect(["farming", "fishing", "forest"]).toContain(
        ctx.society.peoples[e.peoples[0]!]!.culture.subsistence,
      );
      others++;
    }
    expect(others).toBeGreaterThan(0);
  });

  it("stateAt matches on provinceReligion at 20 random years", () => {
    expect(seen.size).toBeGreaterThan(10);
    for (const [year, religions] of seen) {
      expect(Array.from(stateAt(h, year).provinceReligion), `year ${year}`).toEqual(
        Array.from(religions),
      );
    }
  });
});
