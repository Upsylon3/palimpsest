import { beforeAll, describe, expect, it } from "vitest";
import {
  RELATION,
  TRIBUTE,
  createDiplomacySystem,
  relationOf,
  relationScore,
  type PairFacts,
} from "../../src/history/diplomacy";
import { simulateHistory, type HistorySystem, type SimContext } from "../../src/history/simulate";
import { applyEffects, stateAt } from "../../src/history/state";
import {
  ADULT_AGE,
  GOVERNMENT,
  ageAt,
  aliveAt,
  type History,
  type HistoryEvent,
} from "../../src/history/types";
import { foundPeoples } from "../../src/peoples/peoples";
import { governmentAt } from "../../src/text/entity";
import { createHistorySystems, generateWorld } from "../../src/world/generate";
import type { World } from "../../src/world/types";
import { worldWith } from "../world-with";
import { contextFor } from "./helpers";

/**
 * One standard history, run once: seed `a`, 1500 years, long enough for independence wars and
 * for allies who join in. The systems are the default ones, with the sale chance raised and a last
 * system that empties the treasury of every even-numbered realm each year, so that sales happen
 * (wealth has no other sink yet). Every test below checks a rule on it.
 */
let ctx: SimContext;
let h: History;
beforeAll(() => {
  const base = generateWorld({ seed: "a", size: "standard", historyYears: 100 });
  ctx = contextFor(base, 1500);
  foundPeoples(ctx, ctx.streams("peoples"));
  const drain: HistorySystem = {
    name: "drain",
    every: 1,
    step(c) {
      for (let r = 0; r < c.state.realmWealth.length; r += 2) c.state.realmWealth[r] = 0;
    },
  };
  const systems = createHistorySystems().map((s) =>
    s.name === "diplomacy" ? createDiplomacySystem({ saleChance: 0.2 }) : s,
  );
  h = simulateHistory(ctx, [...systems, drain]);
  ctx.society.history = h;
}, 300_000);

/**
 * Calls `at` on every event in order with the overlords and alliances in force just before it
 * (replayed from the effects).
 */
function replay(
  at: (
    e: HistoryEvent,
    overlord: Map<number, number>,
    allied: (a: number, b: number) => boolean,
  ) => void,
  history: History = h,
): void {
  const overlord = new Map<number, number>();
  const alliances = new Set<number>();
  const allied = (a: number, b: number): boolean =>
    [...alliances].some((id) => {
      const [x, y] = history.treaties[id]!.parties;
      return (x === a && y === b) || (x === b && y === a);
    });
  for (const e of history.events) {
    at(e, overlord, allied);
    for (const f of e.effects) {
      if (f.kind === "overlord") {
        if (f.overlord < 0) overlord.delete(f.realm);
        else overlord.set(f.realm, f.overlord);
      } else if (f.kind === "treaty-active" && history.treaties[f.treaty]!.kind === "alliance") {
        if (f.active) alliances.add(f.treaty);
        else alliances.delete(f.treaty);
      }
    }
  }
}

describe("diplomacy", () => {
  it("relationOf sums each driver", () => {
    const none: PairFacts = {
      border: false,
      claim: false,
      ties: 0,
      marriages: 0,
      sinceLoss: Infinity,
      traits: [[], []],
      overlord: false,
      faiths: [-1, -1],
      proselytizing: false,
    };
    const one = (f: Partial<PairFacts>): number => relationScore({ ...none, ...f }, 100);
    expect(one({})).toBe(0);
    expect(one({ border: true })).toBe(RELATION.border);
    expect(one({ claim: true })).toBe(RELATION.claim);
    expect(one({ ties: 50 })).toBe(0.5);
    expect(one({ ties: 1000 })).toBe(RELATION.tradeMax);
    expect(one({ marriages: 2 })).toBe(2 * RELATION.marriage);
    expect(one({ sinceLoss: 25 })).toBeCloseTo(RELATION.grievance * 0.75);
    expect(one({ sinceLoss: RELATION.grievanceYears })).toBe(0);
    expect(one({ traits: [["ambitious"], ["ambitious"]] })).toBe(RELATION.ambitious);
    // Once per ruler: just and generous together count once.
    expect(one({ traits: [["just", "generous"], ["just"]] })).toBe(2 * RELATION.good);
    expect(one({ traits: [["harsh"], []] })).toBe(RELATION.harsh);
    expect(one({ overlord: true })).toBe(RELATION.overlord);
    expect(one({ faiths: [2, 2] })).toBe(RELATION.sameFaith);
    expect(one({ faiths: [2, 3] })).toBe(RELATION.otherFaith);
    expect(one({ faiths: [2, 3], proselytizing: true })).toBe(RELATION.zealousFaith);
    expect(one({ faiths: [2, -1], proselytizing: true })).toBe(0);

    // On the run's world, a relation is the sum of its drivers.
    const state = stateAt(h, 600);
    const alive = [...state.realmAlive.keys()].filter((r) => state.realmAlive[r] === 1);
    let pairs = 0;
    for (const a of alive) {
      for (const b of alive) {
        if (b <= a) continue;
        const rel = relationOf(ctx.world, h, state, a, b);
        expect(rel.score).toBeCloseTo(rel.drivers.reduce((t, d) => t + d.value, 0));
        pairs++;
      }
    }
    expect(pairs).toBeGreaterThan(10);
  });

  it("allies join a defensive war", () => {
    let joined = 0;
    let byAlliance = 0;
    replay((e, overlord, allied) => {
      if (e.type !== "war-declared") return;
      const war = h.wars[e.wars[0]!]!;
      for (const d of war.defenderAllies) {
        const vassal = overlord.get(d) === war.defender;
        const lord = overlord.get(war.defender) === d;
        // Realms of its faith defend a temple state unasked.
        const holy = governmentAt(h, war.defender, e.year) === GOVERNMENT.temple;
        expect(vassal || lord || holy || allied(d, war.defender), `war ${war.id}, ally ${d}`).toBe(
          true,
        );
        joined++;
        if (!vassal && !lord && !holy) byAlliance++;
      }
      for (const a of war.attackerAllies) {
        expect(overlord.get(a) === war.attacker || allied(a, war.attacker)).toBe(true);
      }
    });
    expect(joined).toBeGreaterThan(0);
    expect(byAlliance).toBeGreaterThan(0);
  });

  it("a vassal never declares except for independence", () => {
    // Few vassals try, so a world is looked for in which one did.
    const free = (w: World) => w.society.history.wars.some((x) => x.goalKind === "independence");
    const { history } = worldWith(free).society;
    let independence = 0;
    for (const past of [h, history])
      replay((e, overlord) => {
        if (e.type !== "war-declared") return;
        const war = past.wars[e.wars[0]!]!;
        const lord = overlord.get(war.attacker);
        if (lord !== undefined) {
          expect(war.goalKind).toBe("independence");
          expect(war.defender).toBe(lord);
        }
        if (war.goalKind === "independence") {
          expect(lord).toBe(war.defender);
          independence++;
        }
      }, past);
    expect(independence).toBeGreaterThan(0);
  });

  it("no overlord cycles", () => {
    let sworn = 0;
    replay((e, overlord) => {
      if (e.type === "vassal-sworn") sworn++;
      for (const start of overlord.keys()) {
        let up = overlord.get(start);
        for (let step = 0; up !== undefined; step++, up = overlord.get(up)) {
          expect(up, `event ${e.id}`).not.toBe(start);
          expect(step).toBeLessThan(h.realms.length);
        }
      }
    });
    expect(sworn).toBeGreaterThan(0);
  });

  it("tribute agreed on in a peace ends after 20 years", () => {
    const tributes = h.treaties.filter((t) => t.kind === "tribute" && t.war >= 0);
    expect(tributes.length).toBeGreaterThan(0);
    for (const t of tributes) {
      expect(t.tribute).toBe(TRIBUTE.share);
      if (t.ended < 0) {
        expect(h.years - t.year).toBeLessThan(TRIBUTE.years);
        continue;
      }
      const fell = t.parties.some((r) => h.realms[r]!.ended === t.ended);
      if (!fell) expect(t.ended - t.year, `treaty ${t.id}`).toBe(TRIBUTE.years);
      else expect(t.ended - t.year).toBeLessThanOrEqual(TRIBUTE.years);
    }
    const ends = h.events.filter(
      (e) => e.type === "treaty-ended" && tributes.some((t) => t.id === e.subjects[0]!.id),
    );
    expect(ends.length).toBeGreaterThan(0);
    for (const e of ends)
      expect(e.year - h.treaties[e.subjects[0]!.id]!.year).toEqual(TRIBUTE.years);
  });

  it("a peace may arrange a marriage between adults", () => {
    const sealed = h.treaties.filter((t) => t.kind === "marriage" && t.war >= 0);
    expect(sealed.length).toBeGreaterThan(0);
    for (const t of sealed) {
      const war = h.wars[t.war]!;
      expect(t.year).toBe(war.ended);
      const m = h.marriages.find((x) => x.treaty === t.id)!;
      expect(m.year).toBe(t.year);
      const [husband, wife] = [h.characters[m.husband]!, h.characters[m.wife]!];
      expect([husband.sex, wife.sex]).toEqual(["male", "female"]);
      for (const c of [husband, wife]) {
        expect(aliveAt(c, m.year)).toBe(true);
        expect(ageAt(c, m.year)).toBeGreaterThanOrEqual(ADULT_AGE);
      }
      const wedding = h.events.find(
        (e) =>
          e.type === "royal-marriage" &&
          e.subjects.some((s) => s.kind === "treaty" && s.id === t.id),
      )!;
      const peace = h.events[wedding.causes.find((c) => c.kind === "event")!.event as number]!;
      expect([peace.type, peace.wars[0]]).toEqual(["peace", war.id]);
    }
  });

  it("battles name both commanders", () => {
    const battles = h.events.filter((e) => e.type === "battle");
    expect(battles.length).toBeGreaterThan(50);
    for (const e of battles) {
      expect(e.subjects.map((s) => s.kind)).toEqual(["character", "character"]);
      const [a, b] = e.subjects.map((s) => h.characters[s.id]!);
      expect(a!.id).not.toBe(b!.id);
      for (const c of [a!, b!]) {
        expect(aliveAt(c, e.year), `battle ${e.id}`).toBe(true);
        expect(ageAt(c, e.year)).toBeGreaterThanOrEqual(ADULT_AGE);
      }
    }
  });

  it("sale needs debt and a willing neighbour", () => {
    const sales = h.events.filter(
      (e) => e.type === "province-transferred" && e.subjects[0]?.kind === "treaty",
    );
    expect(sales.length).toBeGreaterThan(0);
    for (const e of sales) {
      const t = h.treaties[e.subjects[0]!.id]!;
      const [seller, buyer] = t.parties;
      expect(t.kind).toBe("sale");
      expect(e.realms).toEqual([buyer, seller]);
      // Only the drained realms are ever in debt.
      expect(seller % 2, `sale ${t.id}`).toBe(0);
      const debt = e.causes.find((c) => c.kind === "condition" && c.code === "debt");
      const willing = e.causes.find((c) => c.kind === "condition" && c.code === "alliance");
      expect(debt?.kind === "condition" && debt.realm).toBe(seller);
      expect(willing?.kind === "condition" && willing.realm).toBe(buyer);
      expect(willing?.kind === "condition" && willing.value).toBeGreaterThanOrEqual(10);
      // A border province, not the seller's capital. It may have come to the seller that same year.
      const before = stateAt(h, e.year - 1);
      const earlier = h.events.filter((x) => x.year === e.year && x.id < e.id);
      applyEffects(
        before,
        earlier.flatMap((x) => x.effects),
      );
      const p = e.province;
      expect(before.provinceOwner[p]).toBe(seller);
      expect(h.settlements[before.realmCapital[seller]!]?.province).not.toBe(p);
      const pm = ctx.world.provinces;
      const after = stateAt(h, e.year);
      const borders: number[] = [];
      for (let i = pm.adjacencyStart[p]!; i < pm.adjacencyStart[p + 1]!; i++) {
        borders.push(after.provinceOwner[pm.adjacency[i]!]!);
      }
      expect(borders).toContain(buyer);
    }
  });
});
