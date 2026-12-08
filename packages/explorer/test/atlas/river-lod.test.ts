import { describe, expect, it } from "vitest";
import { riverMinLevels, type RiverLodInfo } from "../../src/map/atlas/river-lod.js";

/** A deterministic family of rivers: stems, tributaries of tributaries, and short coastal ones. */
function sample(count: number): RiverLodInfo[] {
  const out: RiverLodInfo[] = [];
  let s = 12345;
  const rnd = (): number => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = 0; i < count; i++) {
    const joins = i > 5 && rnd() < 0.6 ? Math.floor(rnd() * i) : -1;
    const parentQ = joins >= 0 ? out[joins]!.discharge : 1e5;
    // A tributary is weaker than the river it joins.
    const discharge = Math.max(30, parentQ * rnd() * 0.5);
    out.push({ discharge, joins, shortCoastal: joins < 0 && rnd() < 0.25 });
  }
  return out;
}

describe("riverMinLevels", () => {
  const rivers = sample(400);
  const L = 9;
  const min = riverMinLevels(rivers, L);
  const drawnAt = (z: number): number[] => rivers.flatMap((_, i) => (z >= min[i]! ? [i] : []));

  it("is monotone: a river drawn at z is drawn at z + 1", () => {
    for (let z = 0; z < L; z++) {
      const next = new Set(drawnAt(z + 1));
      for (const i of drawnAt(z)) expect(next.has(i)).toBe(true);
    }
  });

  it("draws every river at the most zoomed level and only the major ones at the coarsest", () => {
    expect(drawnAt(L)).toHaveLength(rivers.length);
    expect(drawnAt(0).length).toBeLessThan(rivers.length / 5);
    expect(drawnAt(0).length).toBeGreaterThan(0);
    for (let z = 1; z <= L; z++)
      expect(drawnAt(z).length).toBeGreaterThanOrEqual(drawnAt(z - 1).length);
  });

  it("never draws a tributary without the river it joins", () => {
    for (let z = 0; z <= L; z++) {
      const drawn = new Set(drawnAt(z));
      for (const i of drawn) {
        const j = rivers[i]!.joins;
        if (j >= 0) expect(drawn.has(j)).toBe(true);
      }
    }
  });

  it("draws short coastal rivers only at the two most zoomed levels", () => {
    rivers.forEach((r, i) => {
      if (r.shortCoastal) expect(min[i]!).toBeGreaterThanOrEqual(L - 1);
    });
    expect(rivers.some((r) => r.shortCoastal)).toBe(true);
  });

  it("handles no rivers and a single level", () => {
    expect(riverMinLevels([], 5)).toHaveLength(0);
    const one = riverMinLevels([{ discharge: 50, joins: -1, shortCoastal: false }], 0);
    expect(one[0]).toBe(0);
  });
});
