/** The political layer's look. Lengths are CSS px at the tile's own scale; a tile multiplies them by its dpr. */

/**
 * Eight muted watercolour tints for the edges of realms: brick, slate blue, sage, ochre, mauve,
 * teal, rose and umber. They sit on the atlas's parchment (land rgb(239,228,198)) and are told
 * apart by hue first, so two neighbours read as different at a glance even at low strength.
 */
export const TINTS: readonly string[] = [
  "rgb(176,84,66)",
  "rgb(78,112,150)",
  "rgb(118,144,78)",
  "rgb(196,146,56)",
  "rgb(134,92,146)",
  "rgb(62,138,126)",
  "rgb(198,108,120)",
  "rgb(112,92,64)",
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

/** The wealth view's five steps of a realm's wealth rank, the richest first: deep gold down to slate. */
export const WEALTH_STEPS: readonly string[] = [
  "rgb(170,118,18)",
  "rgb(192,154,58)",
  "rgb(160,150,108)",
  "rgb(128,124,118)",
  "rgb(98,100,112)",
];

/** The population view's five steps of people per km², the sparsest first: pale sage up to deep madder. */
export const DENSITY_STEPS: readonly string[] = [
  "rgb(146,158,116)",
  "rgb(188,158,86)",
  "rgb(198,118,68)",
  "rgb(166,70,58)",
  "rgb(118,40,52)",
];

/** In the trade view the routes are the subject: this much wider, and this strong. */
export const TRADE_ROUTE_WIDTH_SCALE = 1.6;
export const TRADE_ROUTE_ALPHA = 0.9;

/** The trade view's route inks, by the main good a route carries, in `GOODS` order. */
export const GOOD_INKS: readonly string[] = [
  "rgb(178,130,28)", // grain
  "rgb(132,86,48)", // livestock
  "rgb(48,94,140)", // fish
  "rgb(112,124,138)", // salt
  "rgb(158,58,48)", // ore
  "rgb(58,108,58)", // timber
  "rgb(104,88,112)", // stone
  "rgb(28,118,112)", // furs
];

/** The painted view: how much of a realm's tint covers its land, and how much of that a vassal's. */
export const WASH_ALPHA = 0.4;
export const WASH_VASSAL = 0.72;
/** The pigment gathering at a realm's edge: strips this wide inside it, each this strong, adding up. */
export const WASH_RIMS: ReadonlyArray<readonly [width: number, alpha: number]> = [
  [1.6, 0.264],
  [4, 0.12],
  [8, 0.096],
  [14, 0.072],
];
/** The most of the paint that the uneven pigment leaves out. */
export const WASH_UNEVEN = 0.5;
