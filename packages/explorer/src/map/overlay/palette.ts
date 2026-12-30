import { Biome } from "@palimpsest/core";

/** The political layer's look. Lengths are CSS px at the tile's own scale; a tile multiplies them by its dpr. */

/**
 * Twelve watercolour tints for what has a name: realms, faiths and peoples. They differ in
 * lightness as well as in hue, so that eyes that do not tell red from green can keep them apart,
 * and none of them is near the water of a painted map (`test/overlay/palette.test.ts`).
 */
export const TINTS: readonly string[] = [
  "rgb(34,132,152)",
  "rgb(209,131,94)",
  "rgb(95,104,0)",
  "rgb(75,85,141)",
  "rgb(162,132,6)",
  "rgb(69,173,147)",
  "rgb(161,91,87)",
  "rgb(141,139,203)",
  "rgb(112,56,2)",
  "rgb(30,77,67)",
  "rgb(106,10,13)",
  "rgb(57,41,97)",
];

/**
 * The pairs of tints that eyes weak in red or in green find nearer to each other than the rest,
 * by their index: they are told apart, but neighbours do not wear them while there is a choice.
 */
export const NEAR_TINTS: readonly (readonly [number, number])[] = [
  [0, 3],
  [0, 7],
  [1, 4],
  [1, 5],
  [1, 6],
  [2, 4],
  [2, 8],
  [3, 11],
  [6, 9],
  [8, 10],
];

/** The tint band inside a realm's edge: nested strips, so the colour is strongest at the edge and fades inwards. */
export const BAND_STEPS: readonly number[] = [6, 4.5, 3, 1.5];
export const BAND_ALPHA = 0.2;

/** Ink dotted line where realms meet each other or unowned land. */
export const REALM_BORDER_WIDTH = 1.2;
export const REALM_BORDER_DASH: readonly number[] = [1.5, 3];
export const REALM_BORDER_ALPHA = 0.85;

/** Faint dotted line between the provinces of one realm, from level 3. */
export const PROVINCE_BORDER_LEVEL = 3;
export const PROVINCE_BORDER_WIDTH = 0.8;
export const PROVINCE_BORDER_DASH: readonly number[] = [1, 3.5];
export const PROVINCE_BORDER_ALPHA = 0.3;

/**
 * A vassal's band wears its overlord's tint, with diagonal hatching this far (px) in from its
 * edge: a vassal reads as part of its overlord's sphere, and as a realm of its own.
 */
export const VASSAL_HATCH_REACH = 10;
export const VASSAL_HATCH_GAP = 3.5;
export const VASSAL_HATCH_LINE = 0.8;
export const VASSAL_HATCH_ALPHA = 0.45;

/** Lines and symbols reach this far (px) into a tile, so tiles draw what lies this near. */
export const OVERLAY_MARGIN = 20;

/** In every view but the political one, realm borders are drawn this much thinner, under the view's own colours. */
export const VIEW_BORDER_SCALE = 0.6;

/** The wealth view's five steps, the richest first: one green, from dark to light. */
export const WEALTH_STEPS: readonly string[] = [
  "rgb(24,59,36)",
  "rgb(48,87,51)",
  "rgb(79,115,65)",
  "rgb(113,143,81)",
  "rgb(147,168,106)",
];

/** The population view's five steps of people per km², the sparsest first: one red, from light to dark. */
export const DENSITY_STEPS: readonly string[] = [
  "rgb(207,138,98)",
  "rgb(185,104,74)",
  "rgb(154,70,54)",
  "rgb(115,43,40)",
  "rgb(74,21,27)",
];

/**
 * The land view's colours, per biome: near to what grows there, and apart from each other for eyes
 * weak in red or green too, those of climates that meet the most.
 */
export const CLIMATE_TINTS: Readonly<Partial<Record<Biome, string>>> = {
  [Biome.Ice]: "rgb(198,210,255)",
  [Biome.Tundra]: "rgb(152,141,154)",
  [Biome.Taiga]: "rgb(1,44,43)",
  [Biome.TemperateForest]: "rgb(85,125,74)",
  [Biome.TemperateGrassland]: "rgb(191,192,76)",
  [Biome.Shrubland]: "rgb(118,83,7)",
  [Biome.Desert]: "rgb(212,180,143)",
  [Biome.Savanna]: "rgb(206,136,21)",
  [Biome.TropicalForest]: "rgb(7,63,12)",
  [Biome.Wetland]: "rgb(20,81,130)",
  [Biome.Alpine]: "rgb(93,71,73)",
};

/** In the trade view the routes are the subject: this much wider, and this strong. */
export const TRADE_ROUTE_WIDTH_SCALE = 1.6;
export const TRADE_ROUTE_ALPHA = 0.9;
/** How strong the other routes stay, in plain ink, while one kind of goods is alone in colour. */
export const OTHER_ROUTE_ALPHA = 0.28;

/** How a painted map covers the land of a group with its colour. */
export interface Wash {
  /** How much of the colour covers the land. */
  alpha: number;
  /** The pigment gathering at its edge: strips this wide inside it, each this strong, adding up. */
  rims: ReadonlyArray<readonly [width: number, alpha: number]>;
  /** The most of the paint that the uneven pigment leaves out. */
  uneven: number;
}

/** The land of a realm, a faith or a people: the hills show through, and the paint is uneven. */
export const TINT_WASH: Wash = {
  alpha: 0.72,
  rims: [
    [1.6, 0.264],
    [4, 0.12],
    [8, 0.096],
    [14, 0.072],
  ],
  uneven: 0.22,
};

/**
 * The land of a step of people or wealth: strong and even, since a paler or a darker patch would
 * be taken for another step.
 */
export const STEP_WASH: Wash = {
  alpha: 0.8,
  rims: [[1.2, 0.3]],
  uneven: 0.06,
};

/** The land of a climate: thinner, over the signs of what grows there. */
export const CLIMATE_WASH: Wash = {
  alpha: 0.68,
  rims: [
    [1.4, 0.2],
    [4, 0.07],
  ],
  uneven: 0.18,
};

/** How much of a wash the uneven pigment leaves out on average, of the most it can (`Wash.uneven`). */
export const UNEVEN_MEAN = 0.36;

/** Flat land on a painted map, as it is drawn. */
export const PAINTED_LAND = "rgb(243,233,207)";

/** `colour` with `share` of it taken by `other`. */
export function mixed(colour: string, other: string, share: number): string {
  const parts = (c: string): number[] => (c.match(/\d+/g) ?? []).map(Number);
  const to = parts(other);
  return `rgb(${parts(colour)
    .map((v, i) => Math.round(v * (1 - share) + to[i]! * share))
    .join(",")})`;
}

/** The colour that `colour` makes on flat land under `wash`, for what stands beside the map. */
export function onLand(colour: string, wash: Wash): string {
  return mixed(PAINTED_LAND, colour, wash.alpha * (1 - wash.uneven * UNEVEN_MEAN));
}

/** While an entry of the legend is lit, how much of the rest of the map lies under thin paper. */
export const VEIL_ALPHA = 0.62;
/** How much more of its colour the lit land takes where the map has filled it already. */
export const LIT_ALPHA = 0.35;
/** How much ink the edge of what is lit has in its colour, and how wide it is, CSS px. */
export const LIT_EDGE_INK = 0.5;
export const LIT_EDGE_WIDTH = 1.6;
/** A route that is lit, and the paper under it, CSS px. */
export const LIT_ROUTE_WIDTH = 3.4;
export const LIT_ROUTE_CASING_WIDTH = 7;

/**
 * On a painted map a vassal's land has its overlord's wash, with diagonal lines through it where
 * this much of the paint is left out: about this far apart along a tile's side, and this wide.
 */
export const HATCH_THINNER = 0.5;
export const HATCH_GAP = 8;
export const HATCH_LINE = 1.2;

/** Paper under what is drawn in ink on painted land, so that it shows on dark land too. */
export const PAPER = "rgb(243,236,216)";
/** Under a realm's border, in every view but the political one. */
export const REALM_BORDER_CASING_WIDTH = 2.8;
export const REALM_BORDER_CASING_ALPHA = 0.7;
/** Beyond either side of a road. */
export const ROUTE_CASING_SIDE = 1.1;
export const ROUTE_CASING_ALPHA = 0.45;
/** Beyond the edge of a village, a ruin, a landmark or a capital's star. */
export const SIGN_CASING_SIDE = 1.1;
export const SIGN_CASING_ALPHA = 0.8;
