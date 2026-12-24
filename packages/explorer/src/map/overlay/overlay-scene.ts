import { applyEffects, stateAt, type Effect, type World, type YearState } from "@palimpsest/core";
import type { Csr } from "../../worker/index-build.js";
import { riverFirstLevels } from "../atlas/level-view.js";
import type { AtlasScene } from "../atlas/scene.js";
import { buildBorderChains, type BorderChain, type BorderSet } from "./borders.js";
import { buildLabelSites, type LabelSites } from "../labels/sites.js";
import { placeSpots } from "./on-the-shore.js";
import { TINTS } from "./palette.js";
import { buildRouteLayer, type RouteLayer } from "./routes.js";
import { densityEdges, type ViewPalettes } from "./views.js";
import { ownerOf } from "../../state/year-state.js";

export interface OverlayScene {
  /** Every province-province and province-coast boundary, smoothed, ends fixed at the junctions. */
  chains: BorderChain[];
  /** minX, minY, maxX, maxY per chain, km. */
  chainBounds: Float32Array;
  /** Chain ids per province. */
  chainsOfProvince: Csr;
  /**
   * x, y in km per cell: where what it holds is drawn, and what the map goes to. The middle of the
   * cell, or the shore for a settlement by the water.
   */
  spotXY: Float32Array;
  /** The spots of the settlements (indexed by settlement id). */
  settlementXY: Float32Array;
  /**
   * The first tile level at which the atlas draws each river (indexed by river id), so that a
   * label never names a river that is not on the map yet. All zeros when built without the atlas.
   */
  riverLevel: Uint8Array;
  /** Where labels go that do not depend on the year (landmasses, provinces, lakes, seas). */
  labelSites: LabelSites;
  /** Palette index per realm; realms that touch while both live differ. */
  realmTint: Uint8Array;
  /** Pairs of touching realms that could not be given different tints (0 unless the graph needs more than 8). */
  tintConflicts: number;
  /** Every trade route's line, cut to where it may be drawn. */
  routes: RouteLayer;
  /** The faith and peoples tints and the density steps of the map views. */
  palettes: ViewPalettes;
}

/** The fields a grouping reads, which a snapshot and a year's state both have. */
export type GroupState = Pick<
  YearState,
  "provinceOwner" | "realmAlive" | "provinceReligion" | "provincePeople"
>;

/** A way of splitting the provinces into groups (realms, faiths, peoples). */
export interface Grouping {
  /** The group of province `p` in `s`, or -1 for none. */
  groupOf(s: GroupState, p: number): number;
  /** How many groups there are. */
  groups: number;
  /** The effect that changes a province's group. */
  effect: Effect["kind"];
}

/** Realms, as the political layer sees them: a province's living owner. */
export const REALM_GROUPING = (world: World): Grouping => ({
  groupOf: ownerOf,
  groups: world.society.history.realms.length,
  effect: "owner",
});

/**
 * Per grouping, the pairs of groups that touch, as `a * groups + b` with a < b. Provinces border
 * each other as in `world.provinces`; groups come from every snapshot (a full scan) and from the
 * log (after each event that changes a province's group, that province is checked against its
 * neighbours), so a border that lasted a single event still counts. One pass serves every grouping.
 */
export function touchingGroups(world: World, groupings: readonly Grouping[]): Set<number>[] {
  const h = world.society.history;
  const p = world.provinces;
  const sets = groupings.map(() => new Set<number>());
  const around = (s: GroupState, a: number, k: number): void => {
    const g = groupings[k]!;
    const ga = g.groupOf(s, a);
    if (ga < 0) return;
    for (let i = p.adjacencyStart[a]!; i < p.adjacencyStart[a + 1]!; i++) {
      const gb = g.groupOf(s, p.adjacency[i]!);
      if (gb < 0 || gb === ga) continue;
      sets[k]!.add(ga < gb ? ga * g.groups + gb : gb * g.groups + ga);
    }
  };
  for (const s of h.snapshots) {
    for (let a = 0; a < p.provinces.length; a++) {
      for (let k = 0; k < groupings.length; k++) around(s, a, k);
    }
  }
  const state = stateAt(h, 0);
  for (const e of h.events) {
    if (e.year <= 0) continue;
    applyEffects(state, e.effects);
    for (const x of e.effects) {
      if (!("province" in x)) continue;
      for (let k = 0; k < groupings.length; k++) {
        if (x.kind === groupings[k]!.effect) around(state, x.province, k);
      }
    }
  }
  return sets;
}

/**
 * DSatur colouring of the realm graph with `colours` colours: always the realm whose neighbours
 * use the most different colours (ties: more neighbours, then lower id), given the colour that
 * is free for it and least used so far (ties: the lowest). If no colour is free the least used
 * among its neighbours' is taken and counted as a conflict.
 */
export function colourRealms(
  realms: number,
  pairs: ReadonlySet<number>,
  colours: number,
): { tint: Uint8Array; conflicts: number } {
  const neighbours: number[][] = Array.from({ length: realms }, () => []);
  for (const k of pairs) {
    const a = Math.floor(k / realms);
    const b = k % realms;
    neighbours[a]!.push(b);
    neighbours[b]!.push(a);
  }
  const tint = new Uint8Array(realms);
  const done = new Uint8Array(realms);
  const used = new Int32Array(colours);
  // Per realm, how many of its neighbours wear each colour.
  const around = Array.from({ length: realms }, () => new Int32Array(colours));
  const saturation = new Int32Array(realms);
  let conflicts = 0;
  for (let step = 0; step < realms; step++) {
    let pick = -1;
    for (let r = 0; r < realms; r++) {
      if (done[r] === 1) continue;
      if (
        pick < 0 ||
        saturation[r]! > saturation[pick]! ||
        (saturation[r] === saturation[pick] && neighbours[r]!.length > neighbours[pick]!.length)
      )
        pick = r;
    }
    let best = -1;
    for (let c = 0; c < colours; c++) {
      if (around[pick]![c]! > 0) continue;
      if (best < 0 || used[c]! < used[best]!) best = c;
    }
    if (best < 0) {
      for (let c = 0; c < colours; c++) {
        if (best < 0 || around[pick]![c]! < around[pick]![best]!) best = c;
      }
      conflicts += around[pick]![best]!;
    }
    tint[pick] = best;
    done[pick] = 1;
    used[best]!++;
    for (const n of neighbours[pick]!) {
      if (around[n]![best]!++ === 0) saturation[n]!++;
    }
  }
  return { tint, conflicts };
}

/**
 * Everything the political layer needs that does not depend on the year, built once per world
 * (in the worker): the border chains, where each settlement stands, a tint per realm, the
 * lines of the trade routes and the map views' palettes. With the atlas scene it also knows the
 * drawn shores, for the harbours and the borders along a coast, and the level each river first
 * appears at, for the labels.
 */
export function buildOverlayScene(
  world: World,
  atlas?: Pick<AtlasScene, "rivers" | "coastlines" | "lakeShores">,
  borders?: BorderSet,
): OverlayScene {
  const mesh = world.geography.mesh;
  const shores = atlas === undefined ? [] : [...atlas.coastlines, ...atlas.lakeShores];
  const set = borders ?? buildBorderChains(world, shores);
  const h = world.society.history;
  const spotXY = placeSpots(world, shores);
  const settlementXY = Float32Array.from(
    h.settlements.flatMap(({ cell }) => [spotXY[2 * cell]!, spotXY[2 * cell + 1]!]),
  );
  const realmGrouping = REALM_GROUPING(world);
  const [realmPairs, faithPairs, peoplePairs] = touchingGroups(world, [
    realmGrouping,
    {
      groupOf: (s, p) => s.provinceReligion[p]!,
      groups: h.religions.length,
      effect: "province-religion",
    },
    {
      groupOf: (s, p) => s.provincePeople[p]!,
      groups: world.society.peoples.length,
      effect: "people",
    },
  ]);
  const { tint, conflicts } = colourRealms(realmGrouping.groups, realmPairs!, TINTS.length);
  return {
    chains: set.chains,
    chainBounds: set.bounds,
    chainsOfProvince: set.chainsOfProvince,
    spotXY,
    settlementXY,
    riverLevel:
      atlas === undefined
        ? new Uint8Array(world.geography.hydrology.rivers.length)
        : riverFirstLevels(atlas.rivers, { width: mesh.width, height: mesh.height }),
    labelSites: buildLabelSites(world),
    realmTint: tint,
    tintConflicts: conflicts,
    routes: buildRouteLayer(world, spotXY),
    palettes: {
      faith: colourRealms(h.religions.length, faithPairs!, TINTS.length).tint,
      people: colourRealms(world.society.peoples.length, peoplePairs!, TINTS.length).tint,
      densitySteps: densityEdges(world),
    },
  };
}
