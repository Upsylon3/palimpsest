import type { TileLook } from "./tiles.js";

/**
 * How the map is drawn, whatever colours it: painted has washes on plain, shaded land and blue-grey
 * water; classic is the atlas, its land in the colours of its climates under small hills and
 * forests, with bands of colour along the borders.
 */
export type MapStyle = "painted" | "classic";

/** The style of a map nobody has chosen one for. */
export const FIRST_STYLE: MapStyle = "painted";

/** The styles in their order; the key `P` on the map goes from one to the other. */
export const MAP_STYLES: readonly { style: MapStyle; label: string }[] = [
  { style: "painted", label: "Painted" },
  { style: "classic", label: "Classic" },
];

/** How the base tiles look under a map of that style, in a view of the land or in another. */
export function lookOf(style: MapStyle, isLandView = false): TileLook {
  if (style === "classic") return "atlas";
  return isLandView ? "painted-signs" : "painted";
}
