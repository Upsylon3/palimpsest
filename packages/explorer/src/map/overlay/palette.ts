/** The political layer's look. Lengths are CSS px at the tile's own scale; a tile multiplies them by its dpr. */

/**
 * Twelve watercolour tints for what has a name: realms, faiths and peoples. They differ in
 * lightness as well as in hue, so that eyes that do not tell red from green can keep them apart,
 * and none of them is near the water of a painted map (`test/overlay/palette.test.ts`).
 */
export const TINTS: readonly string[] = [
  "rgb(51,132,165)",
  "rgb(209,121,103)",
  "rgb(134,138,32)",
  "rgb(74,84,138)",
  "rgb(196,159,73)",
  "rgb(0,90,83)",
  "rgb(133,48,15)",
  "rgb(128,148,208)",
  "rgb(85,170,156)",
  "rgb(143,104,115)",
  "rgb(160,89,0)",
  "rgb(86,102,61)",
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

/** In the trade view the routes are the subject: this much wider, and this strong. */
export const TRADE_ROUTE_WIDTH_SCALE = 1.6;
export const TRADE_ROUTE_ALPHA = 0.9;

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
  alpha: 0.66,
  rims: [
    [1.6, 0.264],
    [4, 0.12],
    [8, 0.096],
    [14, 0.072],
  ],
  uneven: 0.3,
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

/** How much of its overlord's wash a vassal's land has. */
export const WASH_VASSAL = 0.72;

/** On painted land in every view but the political one: a line of paper under a realm's border. */
export const REALM_BORDER_CASING = "rgb(243,236,216)";
export const REALM_BORDER_CASING_WIDTH = 2.8;
export const REALM_BORDER_CASING_ALPHA = 0.7;
