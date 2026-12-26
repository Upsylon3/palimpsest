import { beforeAll, describe, expect, it } from "vitest";
import { CULTURE, driftStep } from "../../src/history/culture";
import { stateAt } from "../../src/history/state";
import { CULTURE_TRAITS } from "../../src/history/types";
import { createStreams } from "../../src/rng/streams";
import { settlementNameAt } from "../../src/text/entity";
import { generateWorld } from "../../src/world/generate";
import type { World } from "../../src/world/types";

describe("drift", () => {
  it("pulls coastal peoples seaward", () => {
    // 100 drifts (1 000 years) from 0.1 toward a coastal share of 0.9, on 50 seeds.
    let sum = 0;
    for (let seed = 0; seed < 50; seed++) {
      const rng = createStreams(`drift-${seed}`)("history.culture");
      let v = 0.1;
      for (let i = 0; i < 100; i++) v = driftStep(v, 0.9, rng);
      sum += v;
    }
    expect(sum / 50).toBeGreaterThan(0.6);
  });
});

/** One world has too few peoples to tell: those of eight small ones are taken together. */
describe("the nature of a people", () => {
  it("shows through all it lives through", () => {
    const mean = (v: number[]): number => v.reduce((sum, x) => sum + x, 0) / v.length;
    const pairs = CULTURE_TRAITS.map((): [number, number][] => []);
    for (let i = 0; i < 8; i++) {
      const { peoples, history } = generateWorld({ seed: `nature-${i}`, size: "tiny" }).society;
      const last = history.snapshots.at(-1)!;
      const living = [...new Set(last.provincePeople)].filter((p) => p >= 0);
      CULTURE_TRAITS.forEach((trait, t) => {
        const born = living.map((p) => peoples[p]!.culture[trait]);
        const now = living.map((p) => last.peopleCulture[p * CULTURE_TRAITS.length + t]!);
        const [b, n] = [mean(born), mean(now)];
        born.forEach((x, j) => pairs[t]!.push([x - b, now[j]! - n]));
      });
    }
    CULTURE_TRAITS.forEach((trait, t) => {
      const sum = (f: (b: number, n: number) => number): number =>
        pairs[t]!.reduce((all, [b, n]) => all + f(b, n), 0);
      const together = sum((b, n) => b * n) / Math.sqrt(sum((b) => b * b) * sum((_, n) => n * n));
      expect(together, trait).toBeGreaterThan(0.5);
    });
  }, 60_000);
});

/** A standard world of 1 500 years: long enough for provinces to assimilate and towns to be renamed. */
describe("assimilation and renaming on a standard world", () => {
  let world: World;
  beforeAll(() => {
    world = generateWorld({ seed: "a", size: "standard" });
  }, 120_000);

  it("assimilation needs long rule", () => {
    const h = world.society.history;
    // The year each province last changed owner and people, replaying the effects in order.
    const owner = new Map<number, number>();
    const people = new Map<number, number>();
    let seen = 0;
    for (const e of h.events) {
      if (e.type === "province-assimilated") {
        seen++;
        expect(e.year - owner.get(e.province)!).toBeGreaterThanOrEqual(CULTURE.heldYears);
        expect(e.year - people.get(e.province)!).toBeGreaterThanOrEqual(CULTURE.heldYears);
      }
      for (const f of e.effects) {
        if (f.kind === "owner") owner.set(f.province, e.year);
        if (f.kind === "people") people.set(f.province, e.year);
      }
    }
    expect(seen).toBeGreaterThan(0);
  });

  it("a renamed settlement keeps its gloss", () => {
    const { names, history, peoples } = world.society;
    const renamed = history.settlements.filter((s) => s.names.length > 1);
    expect(renamed.length).toBeGreaterThan(0);
    for (const s of renamed) {
      const first = names[s.nameId]!;
      s.names.slice(1).forEach((n, i) => {
        const record = names[n.nameId]!;
        const before = names[s.names[i]!.nameId]!;
        expect(record.gloss, record.text).toBe(first.gloss);
        expect(record.concepts).toEqual(first.concepts);
        // Coined in the language of the people who renamed it, not that of the name before.
        expect(record.languageId).toBe(peoples[record.coinedBy]!.languageId);
        expect(record.languageId).not.toBe(before.languageId);
      });
    }
  });

  it("stateAt matches settlementName", () => {
    const h = world.society.history;
    for (const year of [0, 333, 777, 1111, h.years]) {
      const state = stateAt(h, year);
      for (const s of h.settlements) {
        if (s.founded > year) continue;
        expect(state.settlementName[s.id], `settlement ${s.id} in ${year}`).toBe(
          settlementNameAt(h, s.id, year),
        );
      }
    }
  });

  it("search-facing: every former name is in names", () => {
    const { names, history } = world.society;
    for (const s of history.settlements) {
      expect(s.names[0]!.nameId).toBe(s.nameId);
      for (const n of s.names) expect(names[n.nameId]!.kind).toBe("settlement");
    }
    // The name a renaming event gives is the next one in the settlement's list.
    for (const e of history.events) {
      if (e.type !== "settlement-renamed") continue;
      const f = e.effects.find((x) => x.kind === "settlement-name")!;
      const s = history.settlements[e.settlements[0]!]!;
      expect(
        f.kind === "settlement-name" &&
          s.names.some((n) => n.nameId === f.name && n.year === e.year),
      ).toBe(true);
    }
  });
});
