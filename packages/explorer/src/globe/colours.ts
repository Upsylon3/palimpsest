import type { World, YearState } from "@palimpsest/core";
import { INK } from "../map/atlas/palette.js";
import {
  OTHER_ROUTE_ALPHA,
  TRADE_ROUTE_ALPHA,
  TRADE_ROUTE_WIDTH_SCALE,
} from "../map/overlay/palette.js";
import { routeWidth } from "../map/overlay/routes.js";
import { comesUnder, type ViewColouring } from "../map/overlay/views.js";
import { ownerOf, sphereOf } from "../state/year-state.js";
import type { GlobeLines } from "./lines.js";
import { rgbOf, type Rgb } from "./look.js";

/** What a year and a view have in colour: a new year or another view changes nothing else. */
export interface GlobeColours {
  /** By `provinceColours`. */
  regions: Uint8Array;
  /** By `wayColours`; null in a view that shows no trade. */
  ways: Uint8Array | null;
}

/** So many bytes tell the look of a region in a table of colours. */
export const REGION_BYTES = 8;
/** What stands in the fourth: which of the colours it has, from 1 on, or 0 for none, and marks. */
export const WHICH = 15;
export const HATCHED = 16;
export const LIT = 32;
/** Whose land it is stands in the fifth and the sixth, the lower half first. */
export const NOBODY = 65535;

/** More than there are climates, the regions of the land view. */
const CLIMATES = 32;

/**
 * The look of every region of the land in a view and a year: a province, or in the land view a
 * climate. First its colour, then the marks of a vassal and of what is lit, and its realm.
 */
export function provinceColours(
  view: ViewColouring,
  state: YearState,
  isLit?: (region: number) => boolean,
): Uint8Array {
  const isLand = view.kind === "land";
  const count = isLand ? CLIMATES : state.provinceOwner.length;
  const table = new Uint8Array(REGION_BYTES * count);
  const known = new Map<string, { rgb: Rgb; which: number }>();
  for (let region = 0; region < count; region++) {
    const at = REGION_BYTES * region;
    const owner = isLand ? -1 : ownerOf(state, region);
    const realm = owner < 0 ? NOBODY : owner % NOBODY;
    table[at + 4] = realm;
    table[at + 5] = realm >> 8;
    if (isLit?.(region) === true) table[at + 3] = LIT;
    const group = view.groupOf(region);
    if (group < 0) continue;
    const css = view.colourOf(group);
    let colour = known.get(css);
    if (colour === undefined) {
      colour = { rgb: rgbOf(css), which: Math.min(WHICH, known.size + 1) };
      known.set(css, colour);
    }
    table.set(colour.rgb, at);
    table[at + 3]! |= colour.which;
    if (view.kind === "political" && sphereOf(state, group) !== group) table[at + 3]! |= HATCHED;
  }
  return table;
}

/** So many bytes tell the look of a way: its colour, how strong, how wide, and whether it is lit. */
export const WAY_BYTES = 8;
/** The width counts in so many parts of a CSS px. */
export const WIDTH_PARTS = 32;

/** The look of every way of trade in a year, by its route: as nothing where the route is closed. */
export function wayColours(
  world: World,
  lines: GlobeLines,
  view: ViewColouring,
  state: YearState,
  isLit?: (route: number) => boolean,
): Uint8Array {
  const { routes } = world.society.history;
  const table = new Uint8Array(WAY_BYTES * routes.length);
  for (const { id, volume } of routes) {
    if (state.routeActive[id] !== 1) continue;
    const hasColour = view.only === undefined || comesUnder(view, id, view.only);
    const width =
      routeWidth(lines.ways, volume, state.year) * (hasColour ? TRADE_ROUTE_WIDTH_SCALE : 1);
    const alpha = hasColour ? TRADE_ROUTE_ALPHA : OTHER_ROUTE_ALPHA;
    table.set(rgbOf(hasColour ? view.colourOf(id) : INK), WAY_BYTES * id);
    table[WAY_BYTES * id + 3] = Math.round(255 * alpha);
    table[WAY_BYTES * id + 4] = Math.round(WIDTH_PARTS * width);
    table[WAY_BYTES * id + 5] = isLit?.(id) === true ? 1 : 0;
  }
  return table;
}
