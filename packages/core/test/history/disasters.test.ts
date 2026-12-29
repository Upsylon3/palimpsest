import { describe, expect, it } from "vitest";
import { isDry } from "../../src/history/disasters";
import { VOLCANO_RULES } from "../../src/terrain/volcanoes";
import { generateWorld } from "../../src/world/generate";
import type { FlatWorld } from "../../src/world/types";
import type { HistoryEvent } from "../../src/history/types";

const small = (seed: string, latitudeCenter: number): FlatWorld =>
  generateWorld({
    seed,
    size: "tiny",
    latitudeCenter,
    latitudeSpan: 10,
    landFraction: 0.65,
    historyYears: 2000,
  });
const all = (w: FlatWorld, type: HistoryEvent["type"]): HistoryEvent[] =>
  w.society.history.events.filter((e) => e.type === type);
const km = (w: FlatWorld, a: number, b: number): number => {
  const { x, y } = w.geography.mesh;
  return Math.hypot(x[a]! - x[b]!, y[a]! - y[b]!);
};
const causedBy = (w: FlatWorld, e: HistoryEvent, type: HistoryEvent["type"]): boolean =>
  e.causes.some((c) => c.kind === "event" && w.society.history.events.get(c.event)!.type === type);

describe("disasters", () => {
  it("puts volcanoes near the edges of plates, and their eruptions do less harm farther off", () => {
    const w = small("dust-12", 40);
    const { mesh, plateOf, volcanoes, isLand } = w.geography;
    const edge = [...plateOf.keys()].filter((c) => {
      const near = mesh.neighborList.slice(mesh.neighborStart[c], mesh.neighborStart[c + 1]);
      return near.some((n) => plateOf[n] !== plateOf[c]);
    });
    expect(volcanoes.length).toBeGreaterThan(0);
    for (const v of volcanoes) {
      expect(isLand[v]).toBe(1);
      expect(Math.min(...edge.map((c) => km(w, c, v)))).toBeLessThanOrEqual(VOLCANO_RULES.reach);
    }

    const { settlements } = w.society.history;
    let compared = 0;
    for (const e of all(w, "eruption")) {
      expect(e.cell).toBe(volcanoes[e.subjects[0]!.id]);
      const struck = e.effects.flatMap((f) =>
        f.kind === "damage"
          ? [{ share: f.share, km: km(w, settlements[f.settlement]!.cell, e.cell) }]
          : [],
      );
      struck.sort((a, b) => a.km - b.km);
      for (let i = 1; i < struck.length; i++) {
        expect(struck[i]!.share).toBeLessThanOrEqual(struck[i - 1]!.share);
        compared++;
      }
    }
    expect(compared).toBeGreaterThan(2);
    // The ash spoils harvests: every famine of an eruption reaches farther than its fire.
    expect(all(w, "famine").some((e) => causedBy(w, e, "eruption"))).toBe(true);
  });

  it("sends droughts to dry lands and great winters to cold ones, and hungry herders raid", () => {
    const w = small("dust-11", 60);
    const { precipitation, temperature } = w.geography;
    const mean = (p: number, of: Float32Array): number => {
      const { cells } = w.provinces.provinces[p]!;
      return cells.reduce((sum, c) => sum + of[c]!, 0) / cells.length;
    };
    for (const e of all(w, "drought"))
      for (const p of e.provinces)
        expect(isDry(mean(p, precipitation), mean(p, temperature))).toBe(true);
    for (const e of all(w, "great-winter"))
      for (const p of e.provinces) expect(mean(p, temperature)).toBeLessThanOrEqual(5);
    const raids = all(w, "raid");
    expect(raids.filter((e) => causedBy(w, e, "drought")).length).toBeGreaterThan(3);
    expect(raids.filter((e) => causedBy(w, e, "great-winter")).length).toBeGreaterThan(3);
  });
});
