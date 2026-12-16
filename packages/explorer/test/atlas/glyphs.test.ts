import { Biome, generateWorld, type World } from "@palimpsest/core";
import { beforeAll, describe, expect, it } from "vitest";
import {
  GLYPH_SPACING_PX,
  GlyphIndex,
  glyphExtent,
  glyphsForLevel,
  placeGlyphs,
} from "../../src/map/atlas/glyphs.js";
import { buildAtlasScene, type AtlasScene } from "../../src/map/atlas/scene.js";
import { baseScale, maxTileLevel, TILE_SIZE, tileSizeKm } from "../../src/map/tiles.js";
import { gridMesh } from "./grid-mesh.js";

/** A 6 x 3 grid of 10 km cells: the given land cells (elevation, biome), the rest sea. */
function synthetic(
  land: Record<number, [elevation: number, biome: number]>,
  lakes: number[] = [],
): World {
  const mesh = gridMesh(6, 3);
  const n = mesh.cellCount;
  const isLand = new Uint8Array(n);
  const elevation = new Float32Array(n).fill(-200);
  const biome = new Uint8Array(n).fill(Biome.Ocean);
  const lakeOf = new Int32Array(n).fill(-1);
  for (const [c, [e, b]] of Object.entries(land)) {
    isLand[Number(c)] = 1;
    elevation[Number(c)] = e;
    biome[Number(c)] = b;
  }
  for (const c of lakes) {
    lakeOf[c] = 0;
    biome[c] = Biome.Lake;
  }
  return {
    settings: { seed: "synthetic" },
    geography: { mesh, isLand, elevation, biome, hydrology: { lakeOf } },
  } as unknown as World;
}

function cellOfPoint(mesh: World["geography"]["mesh"], x: number, y: number): number {
  let best = -1;
  let bestD = Infinity;
  for (let c = 0; c < mesh.cellCount; c++) {
    const d = (mesh.x[c]! - x) ** 2 + (mesh.y[c]! - y) ** 2;
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  return best;
}

describe("placeGlyphs: kinds", () => {
  it("picks the kind from elevation first, then biome, and nothing for other biomes", () => {
    const world = synthetic(
      {
        0: [3000, Biome.Alpine], // mountain, though Alpine
        1: [1500, Biome.Taiga], // mountain at the threshold
        2: [1499, Biome.TemperateForest], // hill
        3: [400, Biome.Desert], // hill at the threshold
        4: [399, Biome.Ice], // ice
        5: [100, Biome.Taiga], // conifer
        6: [100, Biome.TemperateForest], // broadleaf
        7: [100, Biome.TropicalForest], // broadleaf
        8: [100, Biome.Wetland], // marsh
        9: [100, Biome.Desert], // dunes
        10: [100, Biome.Savanna], // none
        11: [100, Biome.TemperateGrassland], // none
        12: [100, Biome.Tundra], // none
        13: [100, Biome.Shrubland], // none
      },
      [14],
    );
    const glyphs = placeGlyphs(world);
    const mesh = world.geography.mesh;
    const kinds = new Map<number, Set<string>>();
    for (const g of glyphs) {
      const c = cellOfPoint(mesh, g.x, g.y);
      kinds.set(c, (kinds.get(c) ?? new Set()).add(g.kind));
    }
    const one = [...kinds.entries()].map(([c, k]) => [c, [...k].join()] as const);
    expect(one.sort((a, b) => a[0] - b[0])).toEqual([
      [0, "mountain"],
      [1, "mountain"],
      [2, "hill"],
      [3, "hill"],
      [4, "ice"],
      [5, "conifer"],
      [6, "broadleaf"],
      [7, "broadleaf"],
      [8, "marsh"],
      [9, "dunes"],
    ]);
  });

  it("close zoom has three times the woodland candidates: woods, hills and marshes, not the rest", () => {
    // 10 km cells, so even level 0 (256 px over 60 km) is past the dense scale.
    const world = synthetic({
      0: [3000, Biome.Alpine], // mountain
      2: [600, Biome.Shrubland], // hill
      4: [100, Biome.Ice], // ice
      6: [100, Biome.Taiga], // conifer
      8: [100, Biome.TemperateForest], // broadleaf
      10: [100, Biome.Wetland], // marsh
      12: [100, Biome.Desert], // dunes
    });
    const mesh = world.geography.mesh;
    const perCell = new Map<number, number>();
    for (const g of placeGlyphs(world)) {
      const c = cellOfPoint(mesh, g.x, g.y);
      perCell.set(c, (perCell.get(c) ?? 0) + 1);
    }
    expect([...perCell.entries()].sort((a, b) => a[0] - b[0])).toEqual([
      [0, 1],
      [2, 3],
      [4, 1],
      [6, 3],
      [8, 3],
      [10, 3],
      [12, 1],
    ]);
  });

  it("jitters each glyph inside its own cell, and sizes mountains by elevation", () => {
    const world = synthetic({
      7: [1500, Biome.Taiga],
      8: [2500, Biome.Alpine],
      9: [4500, Biome.Alpine],
    });
    const mesh = world.geography.mesh;
    const glyphs = placeGlyphs(world);
    expect(glyphs).toHaveLength(3);
    const byCell = new Map(glyphs.map((g) => [cellOfPoint(mesh, g.x, g.y), g]));
    expect(byCell.get(7)!.size).toBe(0);
    expect(byCell.get(9)!.size).toBe(1);
    expect(byCell.get(8)!.size).toBeCloseTo(1 / 3, 6);
    for (const g of glyphs) {
      expect(g.rank).toBeGreaterThanOrEqual(0);
      expect(g.rank).toBeLessThan(1);
    }
  });

  it("is deterministic and depends on the seed", () => {
    const land = { 7: [100, Biome.Desert], 8: [100, Biome.Desert] } as Record<
      number,
      [number, number]
    >;
    const a = placeGlyphs(synthetic(land));
    expect(placeGlyphs(synthetic(land))).toEqual(a);
    const other = synthetic(land);
    other.settings.seed = "another";
    expect(placeGlyphs(other)).not.toEqual(a);
  });
});

describe("terrain glyphs on a tiny world", () => {
  let world: World;
  let scene: AtlasScene;
  let dims: { width: number; height: number };
  beforeAll(() => {
    world = generateWorld({ seed: "palimpsest", size: "tiny" });
    scene = buildAtlasScene(world);
    dims = { width: world.geography.mesh.width, height: world.geography.mesh.height };
  });

  it("builds the same glyphs for the same world", () => {
    expect(scene.glyphs.length).toBeGreaterThan(20);
    expect(buildAtlasScene(world).glyphs).toEqual(scene.glyphs);
  });

  it("is monotone: every glyph kept at a level is kept at the next", () => {
    const top = maxTileLevel(dims);
    let previous = glyphsForLevel(scene.glyphs, 0, dims);
    for (let z = 1; z <= top; z++) {
      const here = glyphsForLevel(scene.glyphs, z, dims);
      const set = new Set(here);
      for (const g of previous) expect(set.has(g)).toBe(true);
      expect(here.length).toBeGreaterThanOrEqual(previous.length);
      previous = here;
    }
    expect(previous.length).toBe(scene.glyphs.length);
    expect(glyphsForLevel(scene.glyphs, 0, dims).length).toBeLessThan(scene.glyphs.length);
  });

  it("keeps every pair of glyphs the level's spacing apart, at every level", () => {
    for (let z = 0; z <= maxTileLevel(dims); z++) {
      const spacing = GLYPH_SPACING_PX / (baseScale(dims) * 2 ** z);
      const kept = glyphsForLevel(scene.glyphs, z, dims).sort((a, b) => a.x - b.x);
      let closest = Infinity;
      for (let i = 0; i < kept.length; i++) {
        for (let j = i + 1; j < kept.length && kept[j]!.x - kept[i]!.x < spacing; j++) {
          closest = Math.min(closest, Math.hypot(kept[j]!.x - kept[i]!.x, kept[j]!.y - kept[i]!.y));
        }
      }
      expect(closest, `level ${z}`).toBeGreaterThanOrEqual(spacing);
    }
  });

  it("puts no glyph in a sea or lake cell", () => {
    const g = world.geography;
    for (const glyph of scene.glyphs) {
      const c = cellOfPoint(g.mesh, glyph.x, glyph.y);
      expect(g.isLand[c]).toBe(1);
      expect(g.hydrology.lakeOf[c]).toBeLessThan(0);
    }
  });

  it("keeps every glyph's box off the shores at the level it first appears", () => {
    const shores = [...scene.coastlines, ...scene.lakeShores];
    for (const glyph of scene.glyphs) {
      const e = glyphExtent(glyph);
      const reachKm =
        Math.max(e.left, e.right, e.up, e.down) / (baseScale(dims) * 2 ** glyph.level);
      let nearest = Infinity;
      for (const l of shores) {
        const p = l.points;
        const n = p.length / 2;
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n;
          const ax = p[2 * i]!;
          const ay = p[2 * i + 1]!;
          const dx = p[2 * j]! - ax;
          const dy = p[2 * j + 1]! - ay;
          const len2 = dx * dx + dy * dy;
          const t =
            len2 === 0
              ? 0
              : Math.max(0, Math.min(1, ((glyph.x - ax) * dx + (glyph.y - ay) * dy) / len2));
          nearest = Math.min(nearest, Math.hypot(ax + t * dx - glyph.x, ay + t * dy - glyph.y));
        }
      }
      expect(nearest).toBeGreaterThanOrEqual(reachKm * 0.5);
    }
  });

  it("answers a tile query with exactly the glyphs whose box meets the tile", () => {
    const index = new GlyphIndex(scene.glyphs, dims);
    let checked = 0;
    for (const z of [0, 2, 4, maxTileLevel(dims)]) {
      const n = 2 ** z;
      const km = tileSizeKm(z, dims);
      const scale = baseScale(dims) * 2 ** z;
      for (let ty = 0; ty < Math.min(n, 6); ty++) {
        for (let tx = 0; tx < Math.min(n, 6); tx++) {
          const left = tx * km;
          const top = ty * km;
          const expected = scene.glyphs.filter((g) => {
            if (g.level > z) return false;
            const e = glyphExtent(g);
            const px = (g.x - left) * scale;
            const py = (g.y - top) * scale;
            return (
              px + e.right >= 0 &&
              px - e.left <= TILE_SIZE &&
              py + e.down >= 0 &&
              py - e.up <= TILE_SIZE
            );
          });
          const got = index.forTile({ z, tx, ty });
          expect(new Set(got).size).toBe(got.length);
          expect(new Set(got)).toEqual(new Set(expected));
          checked += expected.length;
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});
