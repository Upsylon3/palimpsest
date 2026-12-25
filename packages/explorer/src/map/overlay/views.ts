import { cargoAt, type Biome, type World, type YearState } from "@palimpsest/core";
import type { Chains } from "./borders.js";
import { GOOD_KINDS, kindOf } from "./good-kinds.js";
import type { OverlayScene } from "./overlay-scene.js";
import {
  CLIMATE_TINTS,
  CLIMATE_WASH,
  DENSITY_STEPS,
  onLand,
  PAINTED_LAND,
  STEP_WASH,
  TINT_WASH,
  TINTS,
  WEALTH_STEPS,
  type Wash,
} from "./palette.js";
import { politicalColouring } from "./render-overlay.js";
import { ROUTE_LEVEL } from "./routes.js";
import { densityIn, partsOf, wealthIn, type WealthMeasure } from "../../state/province-figures.js";
import type { MapStyle } from "../style.js";

/** What colours the land. */
export type MapViewKind =
  "political" | "faith" | "peoples" | "wealth" | "population" | "trade" | "land";

/** The views in their order, with the key that picks each while the map has the focus. */
export const MAP_VIEWS: readonly { kind: MapViewKind; label: string; key: string }[] = [
  { kind: "political", label: "Political", key: "1" },
  { kind: "faith", label: "Faith", key: "2" },
  { kind: "peoples", label: "Peoples", key: "3" },
  { kind: "wealth", label: "Wealth", key: "4" },
  { kind: "population", label: "Population", key: "5" },
  { kind: "trade", label: "Trade", key: "6" },
  { kind: "land", label: "Land", key: "7" },
];

/**
 * How a view colours the map in one year. The groups are realms (political), faiths, peoples,
 * steps (wealth, population), climates (land) or, in the trade view, routes: no province belongs
 * to one, and a route's colour is the ink of the kind of goods it carries the most of
 * (`GOOD_KINDS`).
 */
export interface ViewColouring {
  kind: MapViewKind;
  /**
   * The group that a region of the land belongs to in this view and year, or -1 for none. A region
   * is a province, or in the land view a biome (`regionAt`). Bands run where groups differ.
   */
  groupOf(region: number): number;
  colourOf(group: number): string;
  /**
   * The entry of the legend that lists a group, by an id that is the same in every year: the lord
   * of a realm's sphere, a faith, a people, a step, a climate, or the kind of goods a route mainly
   * carries.
   */
  entryOf(group: number): number;
  /** The one entry that has its colour, when the reader chose one (`onlyEntry`). */
  only?: number;
  /** Whether a group comes under an entry; when left out, that is what `entryOf` says. */
  isIn?(group: number, entry: number): boolean;
  /** The population view's density edges (`ViewPalettes.densitySteps`), for its legend. */
  edges?: readonly number[];
  /** What the wealth view goes by. */
  by?: WealthMeasure;
}

/** Whether a view draws the trade routes at a tile level: trade itself always, the land never. */
export const showsRoutes = (kind: MapViewKind, level: number): boolean =>
  kind !== "land" && level >= (kind === "trade" ? 0 : ROUTE_LEVEL);

/** The region of the land (see `ViewColouring.groupOf`) that a cell lies in, or -1 on water. */
export function regionAt(world: World, kind: MapViewKind, cell: number): number {
  const province = cell < 0 ? -1 : (world.provinces.provinceOf[cell] ?? -1);
  return kind === "land" && province >= 0 ? world.geography.biome[cell]! : province;
}

/** The lines where the groups of a view may meet: the borders of its regions. */
export function linesOf(scene: OverlayScene, kind: MapViewKind): Chains {
  return kind === "land" ? scene.climates : { chains: scene.chains, bounds: scene.chainBounds };
}

/** Whether a group of `view` comes under an entry of its legend. */
export function comesUnder(view: ViewColouring, group: number, entry: number): boolean {
  if (group < 0) return false;
  return view.isIn?.(group, entry) ?? view.entryOf(group) === entry;
}

/** `view` with nothing in colour but what comes under one entry of its legend. */
export function onlyEntry(view: ViewColouring, entry: number): ViewColouring {
  return {
    ...view,
    only: entry,
    groupOf: (p) => {
      const group = view.groupOf(p);
      return comesUnder(view, group, entry) ? group : -1;
    },
  };
}

/**
 * What covers the land of a view, or null: nothing for trade, which leaves the land bare, and
 * nothing on a classic map, whose bands tell it, but for an entry that is `alone` in colour.
 */
export function washIn(kind: MapViewKind, style: MapStyle, alone = false): Wash | null {
  if (kind === "trade" || (style !== "painted" && !alone)) return null;
  if (kind === "land") return CLIMATE_WASH;
  return kind === "wealth" || kind === "population" ? STEP_WASH : TINT_WASH;
}

/** The colour that `colour` of a view has on the map, for its chips in the legend and the pages. */
export function onMap(colour: string, kind: MapViewKind, style: MapStyle): string {
  const wash = washIn(kind, style);
  return wash === null ? colour : onLand(colour, wash);
}

/** What the views need that does not depend on the year, built once per world with the overlay scene. */
export interface ViewPalettes {
  /** Tint index per religion; faiths that ever touch, or that the legend ever lists together, differ. */
  faith: Uint8Array;
  /** Tint index per people, likewise. */
  people: Uint8Array;
  /** The four edges (people per km²) between the five density steps, rising. */
  densitySteps: readonly number[];
}

/** How many steps the wealth and population views have. */
export const STEPS = 5;

/**
 * The edges between the five steps of people per km²: the quintiles of the provinces' densities
 * in the present (the last snapshot), among the provinces with anyone in them. A province's step
 * then means the same in every year. Empty when nobody lives anywhere.
 */
export function densityEdges(world: World): number[] {
  const snapshots = world.society.history.snapshots;
  const last = snapshots[snapshots.length - 1];
  if (last === undefined) return [];
  const provinces = world.provinces.provinces;
  const densities: number[] = [];
  for (let p = 0; p < provinces.length; p++) {
    const people = last.provincePopulation[p]!;
    if (people > 0) densities.push(people / provinces[p]!.areaKm2);
  }
  if (densities.length === 0) return [];
  densities.sort((a, b) => a - b);
  const edges: number[] = [];
  for (let k = 1; k < STEPS; k++) {
    edges.push(densities[Math.floor((k * densities.length) / STEPS)]!);
  }
  return edges;
}

/** The density step (0 the sparsest) of `density` people per km². */
export function densityStep(edges: readonly number[], density: number): number {
  let step = 0;
  while (step < edges.length && density >= edges[step]!) step++;
  return step;
}

/** The land view of each world: the same in every year, so its outlines are joined once. */
const landViews = new WeakMap<OverlayScene, ViewColouring>();

/** How `kind` colours the land in the year of `state`; `by` is what the wealth view goes by. */
export function viewColouring(
  kind: MapViewKind,
  world: World,
  scene: OverlayScene,
  state: YearState,
  by: WealthMeasure = "person",
): ViewColouring {
  switch (kind) {
    case "political":
      return politicalColouring(scene, state);
    case "faith":
      return {
        kind,
        groupOf: (p) => state.provinceReligion[p]!,
        entryOf: (g) => g,
        colourOf: (g) => TINTS[scene.palettes.faith[g]! % TINTS.length]!,
      };
    case "peoples":
      return {
        kind,
        groupOf: (p) => state.provincePeople[p]!,
        entryOf: (g) => g,
        colourOf: (g) => TINTS[scene.palettes.people[g]! % TINTS.length]!,
      };
    case "wealth": {
      // The fifths of the year, 0 the richest.
      const steps = partsOf(wealthIn(world, state)[by], STEPS);
      return {
        kind,
        groupOf: (p) => steps[p]!,
        colourOf: (s) => WEALTH_STEPS[s]!,
        entryOf: (s) => s,
        by,
      };
    }
    case "population": {
      const edges = scene.palettes.densitySteps;
      const density = densityIn(world, state);
      return {
        kind,
        groupOf: (p) => (Number.isNaN(density[p]!) ? -1 : densityStep(edges, density[p]!)),
        colourOf: (s) => DENSITY_STEPS[s]!,
        entryOf: (s) => s,
        edges,
      };
    }
    case "trade": {
      const routes = world.society.history.routes;
      const kindOfRoute = (r: number): number => kindOf(cargoAt(routes[r]!, state.year));
      return {
        kind,
        groupOf: () => -1,
        colourOf: (r) => (GOOD_KINDS[kindOfRoute(r)] ?? GOOD_KINDS[0]!).ink,
        entryOf: kindOfRoute,
      };
    }
    case "land": {
      const known = landViews.get(scene);
      if (known !== undefined) return known;
      const view: ViewColouring = {
        kind,
        groupOf: (biome) => biome,
        colourOf: (biome) => CLIMATE_TINTS[biome as Biome] ?? PAINTED_LAND,
        entryOf: (biome) => biome,
      };
      landViews.set(scene, view);
      return view;
    }
  }
}
