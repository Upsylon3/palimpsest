import { beforeAll, describe, expect, it } from "vitest";
import {
  featureCounts,
  findRanges,
  landmassQualifies,
  namedLakeIds,
  namedRiverIds,
  nameFeaturesOnSettling,
} from "../../src/history/features";
import { foldName } from "../../src/language/names";
import { generateWorld } from "../../src/world/generate";
import type { World } from "../../src/world/types";
import { contextFor } from "./helpers";

const SEEDS = ["palimpsest-golden", "inv-0", "history-5"] as const;

let worlds: World[];
beforeAll(() => {
  worlds = SEEDS.map((seed) => generateWorld({ seed, size: "tiny", historyYears: 400 }));
}, 120_000);

/** Provinces a people ever settled, by the log: the cradles and every settling. */
function settledProvinces(world: World): Set<number> {
  const out = new Set<number>();
  for (const e of world.society.history.events) {
    if (e.type === "people-founded" || e.type === "province-settled") out.add(e.province);
  }
  return out;
}

describe("naming the features on settling", () => {
  it("names every continent and island of 1 000 km² or more that a people settled", () => {
    for (const world of worlds) {
      const g = world.geography;
      const settled = settledProvinces(world);
      const reached = new Set([...settled].map((p) => world.provinces.provinces[p]!.landmass));
      expect(reached.size).toBeGreaterThan(0);
      for (const id of reached) {
        const lm = g.landmasses[id]!;
        if (lm.areaKm2 < 1000) continue;
        expect(landmassQualifies(lm)).toBe(true);
        expect(world.society.features.landmass[id]).toBeGreaterThanOrEqual(0);
      }
      // A landmass nobody reached stays unnamed.
      g.landmasses.forEach((_, id) => {
        if (!reached.has(id)) expect(world.society.features.landmass[id]).toBe(-1);
      });
    }
  });

  it("names every qualifying river and lake beside a settled province", () => {
    for (const world of worlds) {
      const g = world.geography;
      const mesh = g.mesh;
      const settled = settledProvinces(world);
      const f = world.society.features;

      let rivers = 0;
      let lakes = 0;
      for (const id of namedRiverIds(world)) {
        const river = g.hydrology.rivers[id]!;
        expect(river.dischargeAtEnd >= 100 || river.cells.length >= 10).toBe(true);
        const touches = [...river.cells].some((c) => settled.has(world.provinces.provinceOf[c]!));
        if (touches) {
          rivers++;
          expect(f.river[id], `river ${id}`).toBeGreaterThanOrEqual(0);
        }
      }
      for (const id of namedLakeIds(world)) {
        const lake = g.hydrology.lakes[id]!;
        expect(lake.cells.length).toBeGreaterThanOrEqual(2);
        let beside = false;
        for (const c of lake.cells) {
          for (let k = mesh.neighborStart[c]!; k < mesh.neighborStart[c + 1]!; k++) {
            if (settled.has(world.provinces.provinceOf[mesh.neighborList[k]!]!)) beside = true;
          }
        }
        if (beside) {
          lakes++;
          expect(f.lake[id], `lake ${id}`).toBeGreaterThanOrEqual(0);
        }
      }
      expect(rivers + lakes).toBeGreaterThan(0);
    }
  });

  it("never names a river or lake that is too small, nor a lake body twice", () => {
    for (const world of worlds) {
      const g = world.geography;
      const f = world.society.features;
      g.hydrology.rivers.forEach((r, id) => {
        if (r.dischargeAtEnd < 100 && r.cells.length < 10) expect(f.river[id]).toBe(-1);
      });
      g.hydrology.lakes.forEach((l, id) => {
        if (l.cells.length < 2) expect(f.lake[id]).toBe(-1);
      });
      g.waterBodies.forEach((w, id) => {
        if (w.kind === "lake") expect(f.waterBody[id]).toBe(-1);
      });
    }
  });

  it("keeps ids as indices and every feature name unique, of the right kind and in the settlers' language", () => {
    const kinds = {
      landmass: "landmass",
      waterBody: "sea",
      lake: "lake",
      river: "river",
    } as const;
    for (const world of worlds) {
      world.geography.hydrology.rivers.forEach((r, i) => expect(r.id).toBe(i));
      world.geography.hydrology.lakes.forEach((l, i) => expect(l.id).toBe(i));
      const texts = new Set<string>();
      for (const n of world.society.names) {
        // Given names are carried by many characters and repeat by design.
        if (n.kind === "given") continue;
        const folded = foldName(n.text);
        expect(texts.has(folded), n.text).toBe(false);
        texts.add(folded);
      }
      const used = new Set<number>();
      for (const [field, kind] of Object.entries(kinds) as [keyof typeof kinds, string][]) {
        for (const nameId of world.society.features[field]) {
          if (nameId < 0) continue;
          expect(used.has(nameId)).toBe(false);
          used.add(nameId);
          const record = world.society.names[nameId]!;
          expect(record.kind).toBe(kind);
          const people = world.society.peoples[record.coinedBy]!;
          expect(record.languageId).toBe(people.languageId);
          expect(record.coinedYear).toBeGreaterThanOrEqual(people.founded);
        }
      }
    }
  });

  it("names a feature when it is first settled, in that year, and only once", () => {
    for (const world of worlds) {
      const f = world.society.features;
      const named = [f.landmass, f.waterBody, f.lake, f.river].flatMap((a) =>
        [...a].filter((id) => id >= 0),
      );
      expect(named.length).toBeGreaterThan(0);
      const years = new Set(
        world.society.history.events
          .filter((e) => e.type === "people-founded" || e.type === "province-settled")
          .map((e) => e.year),
      );
      for (const id of named) expect(years.has(world.society.names[id]!.coinedYear)).toBe(true);
    }
  });

  it("names a sea beside a settled province, and only a sea", () => {
    let named = 0;
    for (const world of worlds) {
      const g = world.geography;
      const mesh = g.mesh;
      const settled = settledProvinces(world);
      for (const body of g.waterBodies) {
        if (body.kind === "lake") continue;
        let beside = false;
        for (let c = 0; c < mesh.cellCount && !beside; c++) {
          if (g.waterBodyOf[c] !== body.id) continue;
          for (let k = mesh.neighborStart[c]!; k < mesh.neighborStart[c + 1]!; k++) {
            if (settled.has(world.provinces.provinceOf[mesh.neighborList[k]!]!)) beside = true;
          }
        }
        const id = world.society.features.waterBody[body.id]!;
        if (beside) {
          expect(id, `water body ${body.id}`).toBeGreaterThanOrEqual(0);
          expect(world.society.names[id]!.kind).toBe("sea");
          named++;
        } else expect(id).toBe(-1);
      }
    }
    expect(named).toBeGreaterThan(0);
  });

  it("is a no-op for a province whose features already have names", () => {
    const world = worlds[0]!;
    const ctx = contextFor(world, 400);
    const settled = [...settledProvinces(world)];
    const first = world.society.peoples[0]!;
    // Re-use the finished world's society so every feature near the province is already named.
    const before = world.society.names.length;
    const again = { ...ctx, society: world.society, book: ctx.book };
    nameFeaturesOnSettling(again, settled[0]!, 400, first.id);
    expect(world.society.names.length).toBe(before);
    expect(ctx.book.records.length).toBe(0);
  });

  it("counts what is named against what qualifies", () => {
    for (const world of worlds) {
      const c = featureCounts(world);
      for (const k of [c.landmasses, c.seas, c.lakes, c.rivers]) {
        expect(k.named).toBeLessThanOrEqual(k.qualifying);
      }
      expect(c.landmasses.named).toBeGreaterThan(0);
    }
  });
});

describe("mountain ranges", () => {
  /**
   * A 20 x 10 grid of land cells (4 neighbours each): a ridge of 3 rows x 15 cells at 2 000 m, a
   * peak of 5 cells at 2 500 m (too small to be a range) and a high cell that is sea.
   */
  function fixture() {
    const W = 20;
    const H = 10;
    const n = W * H;
    const start = [0];
    const list: number[] = [];
    for (let c = 0; c < n; c++) {
      const x = c % W;
      const y = Math.floor(c / W);
      if (x > 0) list.push(c - 1);
      if (x < W - 1) list.push(c + 1);
      if (y > 0) list.push(c - W);
      if (y < H - 1) list.push(c + W);
      start.push(list.length);
    }
    const elevation = new Float32Array(n).fill(300);
    const isLand = new Uint8Array(n).fill(1);
    const ridge: number[] = [];
    for (let y = 2; y <= 4; y++) {
      for (let x = 2; x <= 16; x++) {
        elevation[y * W + x] = 2000;
        ridge.push(y * W + x);
      }
    }
    for (const c of [8 * W + 2, 8 * W + 3, 8 * W + 4, 8 * W + 5, 8 * W + 6]) elevation[c] = 2500;
    elevation[0] = 3000;
    isLand[0] = 0;
    const world = {
      settings: { size: "standard" },
      geography: {
        elevation,
        isLand,
        mesh: { neighborStart: Int32Array.from(start), neighborList: Int32Array.from(list) },
      },
    };
    return { world: world as unknown as World, ridge };
  }

  it("findRanges finds a fixture's ridge", () => {
    const { world, ridge } = fixture();
    const r = findRanges(world);
    expect(r.start.length - 1).toBe(1);
    expect(Array.from(r.cells)).toEqual(ridge);
    r.rangeOf.forEach((id, c) => expect(id, `cell ${c}`).toBe(ridge.includes(c) ? 0 : -1));
  });

  it("range names are unique and coined in a settler's language", () => {
    let named = 0;
    for (const world of worlds) {
      const ranges = findRanges(world);
      const names = world.society.features.range;
      expect(names.length).toBe(ranges.start.length - 1);
      const texts = new Set<string>();
      names.forEach((nameId, r) => {
        expect(nameId, `range ${r}`).toBeGreaterThanOrEqual(0);
        named++;
        const record = world.society.names[nameId]!;
        expect(record.kind).toBe("range");
        expect(texts.has(foldName(record.text))).toBe(false);
        texts.add(foldName(record.text));
        const people = world.society.peoples[record.coinedBy]!;
        expect(record.languageId).toBe(people.languageId);
        // The first people to settle a province holding the range, else (in the last year) the
        // nearest founding people.
        const cells = new Set(ranges.cells.slice(ranges.start[r]!, ranges.start[r + 1]!));
        const first = world.society.history.events.find(
          (e) =>
            (e.type === "people-founded" || e.type === "province-settled") &&
            world.provinces.provinces[e.province]!.cells.some((c) => cells.has(c)),
        );
        if (first === undefined) {
          expect(record.coinedYear).toBe(world.society.history.years);
          expect(people.parent).toBe(-1);
        } else {
          expect(record.coinedYear).toBe(first.year);
          expect(record.coinedBy).toBe(first.peoples[0]);
        }
      });
    }
    expect(named).toBeGreaterThan(0);
  });
});
