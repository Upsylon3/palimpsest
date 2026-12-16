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
export const BAND_WIDTH = 6;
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
