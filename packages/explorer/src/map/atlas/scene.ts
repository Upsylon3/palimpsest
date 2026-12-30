import { watersOf, type FlatWorld, type Waters } from "@palimpsest/core";
import { buildLevelViews, riverFirstLevels, type LevelView } from "./level-view.js";
import { placeGlyphs } from "./glyphs.js";
import { buildClimateGrid, type ClimateGrid } from "./climate.js";
import { buildHeightGrid, type HeightGrid } from "./relief.js";

export const GLYPH_KINDS = [
  ...(["mountain", "hill", "broadleaf", "palm", "conifer"] as const),
  ...(["grass", "marsh", "dunes", "ice"] as const),
];
export type GlyphKind = (typeof GLYPH_KINDS)[number];
export interface Glyph {
  kind: GlyphKind;
  x: number;
  y: number;
  size: number;
  rank: number;
  /** The first tile level at which the glyph is drawn; it is drawn at every finer one. */
  level: number;
} // x, y in km; size 0..1; rank 0..1
/**
 * Every glyph of a world, an array for each of its fields: there can be close to a million, too many
 * to be sent from one thread to the next one by one. Their kinds are places in `GLYPH_KINDS`.
 */
export interface Glyphs {
  kind: Uint8Array;
  x: Float64Array;
  y: Float64Array;
  size: Float64Array;
  rank: Float64Array;
  level: Uint8Array;
}
/** What the tiles of the base map are drawn from. */
export interface TileScene {
  /** Terrain symbols, each with the first tile level that draws it. */
  glyphs: Glyphs;
  /** The simplified view of each tile level, built with the scene so the main thread need not. */
  levels: LevelView[];
  /** The heights, for the shaded land of the painted look. */
  heights: HeightGrid;
  /** The colour of the ground by its climate, for the atlas look. */
  climate: ClimateGrid;
}
export interface AtlasScene extends TileScene {
  /** The shores and rivers it was made from: the borders and the plans of towns need them, too. */
  waters: Waters;
}

/**
 * Everything the atlas draws, in km, built once per world (in the worker): the shores and rivers of
 * the core (`watersOf`), and the terrain glyphs, placed last, clear of both.
 */
export function buildAtlasScene(world: Pick<FlatWorld, "geography" | "settings">): AtlasScene {
  const g = world.geography;
  const { mesh } = g;
  const waters = watersOf(g);
  const { coastlines, lakeShores, rivers } = waters;
  const riverLevels = riverFirstLevels(rivers, mesh);
  const levels = buildLevelViews(waters, mesh, riverLevels);
  const glyphs = placeGlyphs(world, {
    shores: [...coastlines, ...lakeShores],
    rivers: rivers.map((r, i) => ({ points: r.points, level: riverLevels[i]! })),
  });
  const heights = buildHeightGrid(g);
  const climate = buildClimateGrid(g);
  return { waters, glyphs, levels, heights, climate };
}
