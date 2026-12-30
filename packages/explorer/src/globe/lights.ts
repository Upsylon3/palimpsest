import {
  displayName,
  placeOf as placeOfCell,
  type EntityRef,
  type Place,
  type World,
  type YearState,
} from "@palimpsest/core";
import { INK } from "../map/atlas/palette.js";
import {
  DASHED_WASH,
  INK_SHARE,
  inOrder,
  SECOND_INK,
  WASH,
  type HighlightStrength,
} from "../map/highlight/ink.js";
import { thingsLit, type LitThings } from "../map/highlight/things.js";
import { comesUnder, type ViewColouring } from "../map/overlay/views.js";
import { latest } from "../state/kept.js";
import type { Pointed } from "../ui/Legend.js";
import { placeOf } from "../ui/pages/place-of.js";
import { refKey, sameRef } from "../ui/refs.js";
import { MARKS, MOST_OUTLINES, regionsIn, WAY_BYTES, type MarkedLands } from "./colours.js";
import type { GlobeFaces } from "./faces.js";
import { rgbOf } from "./look.js";

/** What lights up on a globe for one thing named in text, in one year. All places are on the unit sphere. */
export interface GlobeLight extends Pick<LitThings, "lands" | "routes" | "dashed"> {
  ref: EntityRef;
  rings: { at: Place; dashed: boolean; small: boolean }[];
  /** A war's battles. */
  crosses: Place[];
  /** The way of a treasure from place to place, straight over the ground. */
  ways: { from: Place; to: Place; ink: number; dashed: boolean }[];
  name: { text: string; at: Place } | null;
  /** Some place of all that it has: while none is in view, an arrow tells where to look. */
  places: Place[];
}

/** Something that is lit on the globe, and how. */
export interface LitOnGlobe {
  light: GlobeLight;
  strength: HighlightStrength;
  /** Whether the sheet that lies open has it, and draws it once the globe is gone under it. */
  isOnSheet: boolean;
}

/** How many are kept: a pointer sweeping a page meets a few dozen names. */
const LIGHTS_KEPT = 64;
const kept = new WeakMap<World, (key: string, make: () => GlobeLight) => GlobeLight>();
const seatsKnown = new WeakMap<World, readonly Place[]>();

/** The seats of the provinces, on the unit sphere. */
function seatsOf(world: World, radius: number): readonly Place[] {
  let seats = seatsKnown.get(world);
  if (seats === undefined) {
    const { mesh } = world.geography;
    seats = world.provinces.provinces.map(({ seat }) => unit(placeOfCell(mesh, seat), radius));
    seatsKnown.set(world, seats);
  }
  return seats;
}

const unit = ({ x, y, z }: Place, radius: number): Place => ({
  ...{ x: x / radius, y: y / radius, z: z / radius },
});

/** What lights up for `ref` as of `year` (`thingsLit`), as the globe has it. */
export function lightOnGlobe(
  world: World,
  { sites, radius }: Pick<GlobeFaces, "sites" | "radius">,
  states: (year: number) => YearState,
  ref: EntityRef,
  year: number,
): GlobeLight {
  let known = kept.get(world);
  if (known === undefined) kept.set(world, (known = latest(LIGHTS_KEPT)));
  return known(`${refKey(ref)}:${year}`, () => {
    const { state, dashed, ...things } = thingsLit(world, states, ref, year);
    const { settlements, routes, wars } = world.society.history;
    const at = (of: EntityRef): Place | null => {
      // The name of a land or a water has a place of its own.
      const site = sites.find((s) => sameRef(s.ref, of))?.sites[0]?.at;
      if (site !== undefined) return site;
      const place = placeOf(world, null, of, state);
      return place && unit(place, radius);
    };
    const town = (id: number): Place => at({ kind: "settlement", id })!;
    const goal = ref.kind === "war" ? wars[ref.id]?.goal[0] : undefined;
    // A war is named over the land it is fought for.
    const named = at(goal === undefined ? ref : { kind: "province", id: goal });
    const isPlace = (place: Place | null): place is Place => place !== null;

    const rings = things.rings.flatMap(({ of, ...ring }) => {
      const place = of === ref ? named : at(of);
      return place === null ? [] : [{ at: place, ...ring }];
    });
    const crosses = things.battles.map((id) => at({ kind: "event", id })).filter(isPlace);
    const seats = seatsOf(world, radius);
    const places = [
      ...things.lands.flatMap(({ provinces }) => provinces.map((p) => seats[p]!)),
      ...rings.map((ring) => ring.at),
      ...crosses,
      ...things.routes.flatMap((id) => [town(routes[id]!.from), town(routes[id]!.to)]),
    ];
    return {
      ref,
      ...{ lands: things.lands, routes: things.routes, dashed, rings, crosses },
      ways: things.moves.map(({ from, to, ink, dashed }) => ({
        from: unit(placeOfCell(world.geography.mesh, settlements[from]!.cell), radius),
        to: unit(placeOfCell(world.geography.mesh, settlements[to]!.cell), radius),
        ...{ ink, dashed },
      })),
      name:
        ref.kind === "world" || named === null
          ? null
          : { text: displayName(world, ref, things.year), at: named },
      places: places.length === 0 && named !== null ? [named] : places,
    };
  });
}

/** What an entry of the legend has on the globe while the reader points at it (`lightOf`). */
export interface EntryOnGlobe {
  colour: string;
  /** Regions of the land (`regionsIn`), and routes. */
  lands: ReadonlySet<number>;
  routes: ReadonlySet<number>;
  /** The towns that make a good, on the unit sphere. */
  towns: readonly Place[];
}

/** What comes under an entry of the legend of `view`, or belongs to the one `good` of it; null for nothing. */
export function entryOnGlobe(
  view: ViewColouring,
  state: YearState,
  { id, colour }: Pointed,
  good: GlobeLight | null,
): EntryOnGlobe | null {
  const lands = new Set(good?.lands.flatMap((land) => land.provinces));
  const routes = new Set(good?.routes);
  if (good === null && view.kind === "trade") {
    state.routeActive.forEach((open, r) => {
      if (open === 1 && comesUnder(view, r, id)) routes.add(r);
    });
  } else if (good === null) {
    for (let region = 0; region < regionsIn(view, state); region++)
      if (comesUnder(view, view.groupOf(region), id)) lands.add(region);
  }
  const towns = good?.rings.map((ring) => ring.at) ?? [];
  if (lands.size + routes.size + towns.length === 0) return null;
  return { colour, lands, routes, towns };
}

/** The lands of what is lit, for the painter of the globe; null when nothing has any. */
export function markedLands(world: World, lit: readonly LitOnGlobe[]): MarkedLands | null {
  const of = new Uint8Array(world.provinces.provinces.length);
  const outlines: MarkedLands["outlines"][number][] = [];
  for (const { light, strength } of inOrder(lit)) {
    for (const { provinces, ink } of light.lands) {
      if (provinces.length === 0 || outlines.length === MOST_OUTLINES) continue;
      for (const p of provinces) of[p]! |= 1 << outlines.length;
      const share = INK_SHARE[strength].outline;
      outlines.push({
        rgb: rgbOf(ink === 1 ? SECOND_INK : INK),
        ink: share,
        wash: (light.dashed ? DASHED_WASH : WASH) * share,
        dashed: light.dashed,
      });
    }
  }
  return outlines.length === 0 ? null : { of, outlines };
}

/** A table of the ways (`wayColours`), or an empty one, with a mark on the routes of what is lit. */
export function markedWays(
  ways: Uint8Array | null,
  routes: number,
  lit: readonly LitOnGlobe[],
): { ways: Uint8Array | null; wayInks: number[] } {
  const marking = inOrder(lit).filter(({ light }) => light.routes.length > 0);
  if (marking.length === 0) return { ways, wayInks: [] };
  const table = ways === null ? new Uint8Array(WAY_BYTES * routes) : Uint8Array.from(ways);
  marking.forEach(({ light }, bit) => {
    for (const id of light.routes) table[WAY_BYTES * id + MARKS]! |= 1 << bit;
  });
  return { ways: table, wayInks: marking.map(({ strength }) => INK_SHARE[strength].mark) };
}
