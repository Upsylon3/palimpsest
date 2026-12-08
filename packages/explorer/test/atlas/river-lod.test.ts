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
    const shortCoastal = joins < 0 && rnd() < 0.25;
    out.push({
      discharge,
      joins,
      shortCoastal,
      endsInSea: joins < 0 && (shortCoastal || rnd() < 0.8),
      mouthX: (i % 20) * 25 + rnd() * 3,
      mouthY: Math.floor(i / 20) * 25 + rnd() * 3,
    });
  }
  return out;
}

describe("riverMinLevels", () => {
  const rivers = sample(400);
  const L = 9;
  const pxPerKm = (z: number): number => 0.05 * 2 ** z;
  const min = riverMinLevels(rivers, L, pxPerKm);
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

  it("keeps river mouths at least 10 device px apart at every level", () => {
    for (let z = 0; z <= L; z++) {
      const sea = drawnAt(z).filter((i) => rivers[i]!.endsInSea);
      const spacing = 10 / pxPerKm(z);
      for (let a = 0; a < sea.length; a++) {
        for (let b = a + 1; b < sea.length; b++) {
          const ra = rivers[sea[a]!]!;
          const rb = rivers[sea[b]!]!;
          expect(Math.hypot(ra.mouthX - rb.mouthX, ra.mouthY - rb.mouthY)).toBeGreaterThanOrEqual(
            spacing,
          );
        }
      }
    }
  });

  it("thins a comb of close mouths to its strongest river until zoomed in", () => {
    const mk = (discharge: number, x: number): RiverLodInfo => ({
      discharge,
      joins: -1,
      shortCoastal: false,
      endsInSea: true,
      mouthX: x,
      mouthY: 0,
    });
    // Mouths 2 km apart; the middle river is the strongest.
    const comb = [mk(100, 0), mk(500, 2), mk(300, 4)];
    const levels = riverMinLevels(comb, 4, (z) => 0.05 * 8 ** z);
    // 10 px is 200 km at z0, 25 km at z1, 3.1 km at z2 and 0.4 km at z3.
    expect(levels[0]!).toBeGreaterThanOrEqual(3);
    expect(levels[2]!).toBeGreaterThanOrEqual(3);
    expect(levels[1]!).toBeLessThan(levels[0]!);
    expect(levels[1]!).toBeLessThan(levels[2]!);
    expect(levels[0]!).toBeLessThanOrEqual(4);
  });

  it("keeps a tributary behind a river the comb removed", () => {
    const base = { shortCoastal: false, mouthY: 0 };
    const rs: RiverLodInfo[] = [
      { ...base, discharge: 500, joins: -1, endsInSea: true, mouthX: 0 },
      { ...base, discharge: 400, joins: -1, endsInSea: true, mouthX: 2 },
      { ...base, discharge: 300, joins: 1, endsInSea: false, mouthX: 2 },
    ];
    const levels = riverMinLevels(rs, 4, (z) => 0.05 * 8 ** z);
    expect(levels[1]!).toBeGreaterThanOrEqual(3);
    expect(levels[2]!).toBeGreaterThanOrEqual(levels[1]!);
  });

  it("handles no rivers and a single level", () => {
    expect(riverMinLevels([], 5, pxPerKm)).toHaveLength(0);
    const one = riverMinLevels(
      [{ discharge: 50, joins: -1, shortCoastal: false, endsInSea: true, mouthX: 0, mouthY: 0 }],
      0,
      pxPerKm,
    );
    expect(one[0]).toBe(0);
  });
});
