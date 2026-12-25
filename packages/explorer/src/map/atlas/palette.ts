/** The atlas look, taken from docs/design/atlas-style-reference.html. Lengths are device px. */
export const LAND = "rgb(239,228,198)";
export const SEA = "rgb(224,212,182)";
export const INK = "rgb(58,44,30)";
export const RIVER_INK = "rgb(52,62,78)";

export const COAST_WIDTH = 1.6;
export const LAKE_SHORE_WIDTH = 1.2;
export const RIVER_WIDTH_MIN = 0.6;
export const RIVER_WIDTH_MAX = 2.2;

/** Water-lines off a coast: distance from the coast and the strength of the ink there. */
export const RIPPLES: ReadonlyArray<readonly [distance: number, alpha: number]> = [
  [4.5, 0.5],
  [9.5, 0.34],
  [16, 0.22],
  [24, 0.12],
];
/** A ripple is a line about 1.5 px thick: the distance plus and minus this. */
export const RIPPLE_HALF_WIDTH = 0.75;
/** The one water-line inside a lake. */
export const LAKE_RIPPLE: readonly [distance: number, alpha: number] = [4.5, 0.5];

/** How much of the paper mottling shows on each surface; the sea's is fainter than the land's. */
export const LAND_MOTTLE = 1;
export const SEA_MOTTLE = 0.45;

/** The painted look: water is a pale blue-grey, so that it parts from the washed land at once. */
export const PAINTED_SEA = "rgb(203,210,203)";
export const PAINTED_SEA_MOTTLE = 0.3;

/** Strokes and ripples of a coast reach this far (px) into a tile, so tiles draw what lies this near. */
export const TILE_MARGIN = RIPPLES[RIPPLES.length - 1]![0] + RIPPLE_HALF_WIDTH + 1.5;

/** Terrain glyphs: ink as above, mountains filled with the land's paper, tree crowns tinted. */
export const TREE_CROWN = "rgba(120,140,90,.55)";
/** The fire of a volcano, the one red of the bare land. */
export const EMBER = "rgb(172,60,34)";
export const GLYPH_LINE_WIDTH = 1;
export const GLYPH_HATCH_WIDTH = 0.7;
