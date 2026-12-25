import { FIRST_STYLE, MAP_STYLES, type MapStyle } from "../map/style.js";
import type { SharedView } from "./share.js";

/** A name of its own: the site shares its storage with others at the same address. */
const KEY = "palimpsest:map-style";

/** The style the reader chose last, or else the first one: a browser may keep nothing. */
function keptStyle(): MapStyle {
  try {
    const kept = window.localStorage.getItem(KEY);
    return MAP_STYLES.find(({ style }) => style === kept)?.style ?? FIRST_STYLE;
  } catch {
    return FIRST_STYLE;
  }
}

/** Keeps the reader's choice for the worlds to come. */
export function keepStyle(style: MapStyle): void {
  try {
    window.localStorage.setItem(KEY, style);
  } catch {
    // A browser that keeps nothing: the choice holds for this world.
  }
}

/** The style a world opens in: that of the link it comes from, or else the reader's own. */
export const styleToOpen = (shared: SharedView | undefined): MapStyle =>
  shared === undefined ? keptStyle() : (shared.style ?? FIRST_STYLE);
