import { beforeAll, describe, expect, it } from "vitest";
import { ageAtDeath, deathChance } from "../../src/history/characters";
import { stateAt } from "../../src/history/state";
import { ADULT_AGE, ageAt, aliveAt, type History } from "../../src/history/types";
import { createStreams } from "../../src/rng/streams";
import { generateWorld } from "../../src/world/generate";

/** A tiny world with six realms and many years of regency in 300. */
let h: History;
beforeAll(() => {
  h = generateWorld({ seed: "chars-39", size: "tiny", historyYears: 300 }).society.history;
});

describe("rulers", () => {
  it("every living realm has a living ruler at every year end", () => {
    let checked = 0;
    for (let year = 0; year <= h.years; year++) {
      const s = stateAt(h, year);
      for (let r = 0; r < s.realmAlive.length; r++) {
        if (s.realmAlive[r] !== 1) continue;
        const ruler = h.characters.get(s.realmRuler[r]!);
        expect(ruler, `realm ${r} in ${year}`).toBeDefined();
        expect(aliveAt(ruler!, year), `ruler of realm ${r} in ${year}`).toBe(true);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(300);
  });

  it("rulers under 16 have a living adult regent", () => {
    let minors = 0;
    for (let year = 0; year <= h.years; year++) {
      const s = stateAt(h, year);
      for (let r = 0; r < s.realmAlive.length; r++) {
        const ruler = h.characters.get(s.realmRuler[r]!);
        if (s.realmAlive[r] !== 1 || ruler === undefined || ageAt(ruler, year) >= ADULT_AGE)
          continue;
        minors++;
        const regent = h.characters.get(s.realmRegent[r]!);
        expect(regent, `realm ${r} in ${year}`).toBeDefined();
        expect(aliveAt(regent!, year) && ageAt(regent!, year) >= ADULT_AGE).toBe(true);
      }
    }
    expect(minors).toBeGreaterThan(0);
  });
});

describe("births", () => {
  it("no child is born to a mother under 16 or over 45, or after her death", () => {
    const born = h.characters.filter((c) => c.mother >= 0);
    expect(born.length).toBeGreaterThan(100);
    for (const c of born) {
      const mother = h.characters.get(c.mother)!;
      expect(ageAt(mother, c.born), `character ${c.id}`).toBeGreaterThanOrEqual(16);
      expect(ageAt(mother, c.born), `character ${c.id}`).toBeLessThanOrEqual(45);
      if (mother.died >= 0) expect(c.born).toBeLessThanOrEqual(mother.died);
    }
  });

  it("a father dies at most one year before the birth", () => {
    for (const c of h.characters) {
      const father = h.characters.get(c.father);
      if (father !== undefined && father.died >= 0) {
        expect(c.born - father.died, `character ${c.id}`).toBeLessThanOrEqual(1);
      }
    }
  });

  it("life table: of 10 000 simulated newborns, the share reaching 16 is in [0.62, 0.72]", () => {
    const rng = createStreams("life-table")("test");
    let adults = 0;
    for (let i = 0; i < 10_000; i++) {
      if (ageAtDeath(rng, i % 2 === 0 ? "male" : "female", 0) >= ADULT_AGE) adults++;
    }
    expect(adults / 10_000).toBeGreaterThanOrEqual(0.62);
    expect(adults / 10_000).toBeLessThanOrEqual(0.72);
    expect(deathChance(20, "male")).toBeCloseTo(0.016);
  });
});

describe("given names", () => {
  it("given names repeat within a dynasty: some realm has two rulers with the same nameId", () => {
    const names = new Map<number, number[]>();
    for (const r of h.reigns) {
      const list = names.get(r.realm) ?? [];
      list.push(h.characters.get(r.ruler)!.nameId);
      names.set(r.realm, list);
    }
    expect([...names.values()].some((ids) => new Set(ids).size < ids.length)).toBe(true);
  });
});
