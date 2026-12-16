import { applyEffects, stateAt, type World } from "@palimpsest/core";
import type { Csr } from "../../worker/index-build.js";
import { riverFirstLevels } from "../atlas/level-view.js";
import type { AtlasScene } from "../atlas/scene.js";
import { buildBorderChains, type BorderChain } from "./borders.js";
import { buildLabelSites, type LabelSites } from "../labels/sites.js";
import { TINTS } from "./palette.js";
import { buildRouteLayer, type RouteLayer } from "./routes.js";

export interface OverlayScene {
  /** Every province-province and province-coast boundary, smoothed, ends fixed at the junctions. */
  chains: BorderChain[];
  /** minX, minY, maxX, maxY per chain, km. */
  chainBounds: Float32Array;
  /** Chain ids per province. */
  chainsOfProvince: Csr;
  /** x, y in km per settlement (indexed by settlement id). */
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
}

/**
 * The pairs of realms that touch while both live, as `a * realms + b` with a < b. Provinces
 * border each other as in `world.provinces`; ownership comes from every snapshot (a full scan) and
 * from the log (after each event that changes an owner, the provinces it changed are checked
 * against their neighbours), so a border that lasted a single event still counts.
 */
export function touchingRealms(world: World): { pairs: Set<number>; realms: number } {
  const h = world.society.history;
  const p = world.provinces;
  const realms = h.realms.length;
  const pairs = new Set<number>();
  const meet = (ra: number, rb: number, alive: Uint8Array): void => {
    if (ra < 0 || rb < 0 || ra === rb || alive[ra] !== 1 || alive[rb] !== 1) return;
    pairs.add(ra < rb ? ra * realms + rb : rb * realms + ra);
  };
  const around = (owner: Int32Array, alive: Uint8Array, a: number): void => {
    for (let i = p.adjacencyStart[a]!; i < p.adjacencyStart[a + 1]!; i++) {
      meet(owner[a]!, owner[p.adjacency[i]!]!, alive);
    }
  };
  for (const s of h.snapshots) {
    for (let a = 0; a < p.provinces.length; a++) around(s.provinceOwner, s.realmAlive, a);
  }
  const state = stateAt(h, 0);
  for (const e of h.events) {
    if (e.year <= 0) continue;
    applyEffects(state, e.effects);
    for (const x of e.effects) {
      if (x.kind === "owner") around(state.provinceOwner, state.realmAlive, x.province);
    }
  }
  return { pairs, realms };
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
 * (in the worker): the border chains, where each settlement stands, a tint per realm and the
 * lines of the trade routes. With
 * the atlas scene it also knows the level each river first appears at, for the labels.
 */
export function buildOverlayScene(world: World, atlas?: Pick<AtlasScene, "rivers">): OverlayScene {
  const set = buildBorderChains(world);
  const mesh = world.geography.mesh;
  const settlements = world.society.history.settlements;
  const settlementXY = new Float32Array(2 * settlements.length);
  settlements.forEach((s, i) => {
    settlementXY[2 * i] = mesh.x[s.cell]!;
    settlementXY[2 * i + 1] = mesh.y[s.cell]!;
  });
  const { pairs, realms } = touchingRealms(world);
  const { tint, conflicts } = colourRealms(realms, pairs, TINTS.length);
  return {
    chains: set.chains,
    chainBounds: set.bounds,
    chainsOfProvince: set.chainsOfProvince,
    settlementXY,
    riverLevel:
      atlas === undefined
        ? new Uint8Array(world.geography.hydrology.rivers.length)
        : riverFirstLevels(atlas.rivers, { width: mesh.width, height: mesh.height }),
    labelSites: buildLabelSites(world),
    realmTint: tint,
    tintConflicts: conflicts,
    routes: buildRouteLayer(world, settlementXY),
  };
}
