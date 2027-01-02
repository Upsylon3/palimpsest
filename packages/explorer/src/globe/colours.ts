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

/**
 * What a year and a view have in colour, and what is lit: another year, another view or a name that
 * the reader points at changes nothing else.
 */
export interface GlobeColours {
  /** By `provinceColours`. */
  regions: Uint8Array;
  /** By `wayColours` and `markedWays`; null when no way is to be seen. */
  ways: Uint8Array | null;
  /** The lands with an outline (`markedLands`), null when none has one. */
  lands: MarkedLands | null;
  /** How much ink the ways get that are marked, by the bit that marks them. */
  wayInks: readonly number[];
}

export const NO_COLOURS: GlobeColours = {
  ...{ regions: new Uint8Array(0), ways: null, lands: null, wayInks: [] },
};

/** So many outlines there are at most, each of a land of its own. */
export const MOST_OUTLINES = 4;

/** Lands that stand out by an outline in ink, and a little of that ink over them. */
export interface MarkedLands {
  /** Per province a bit for each of the outlines round it. */
  of: Uint8Array;
  outlines: readonly {
    rgb: Rgb;
    /** How much ink the line has, and how much covers the land. */
    ink: number;
    wash: number;
    dashed: boolean;
  }[];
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
/** The regions of the land in a view: provinces, or in the land view climates. */
export const regionsIn = ({ kind }: ViewColouring, { provinceOwner }: YearState): number =>
  kind === "land" ? CLIMATES : provinceOwner.length;

/**
 * The look of every region of the land in a view and a year (`regionsIn`): first its colour, then
 * the marks of a vassal and of what is lit, and its realm.
 */
export function provinceColours(
  view: ViewColouring,
  state: YearState,
  isLit?: (region: number) => boolean,
): Uint8Array {
  const isLand = view.kind === "land";
  const count = regionsIn(view, state);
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

/**
 * So many bytes tell the look of a way: its colour, how strong, how wide, whether it is lit, and a
 * bit for each thing that marks it.
 */
export const WAY_BYTES = 8;
export const MARKS = 6;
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
