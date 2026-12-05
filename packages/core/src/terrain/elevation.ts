import type { Mesh } from "../geometry/mesh";
import { dexp, dpow } from "../math/dmath";
import { fbm, ridged } from "../noise/fbm";
import { createNoise2D } from "../noise/gradient-noise";
import type { Prng } from "../rng/prng";
import { MinHeap } from "../util/min-heap";
import type { ResolvedSettings } from "../world/settings";
import {
  crustDistance,
  distanceFromSea,
  fillSmallSeas,
  labelContinents,
  seaLevel,
  straitDistance,
  type SeaLevel,
} from "./coastline";
import { knownWorld, type KnownWorld } from "./known-world";
import { CRUST_LAND_SHARE, type PlateMap } from "./plates";

const CONTINENTAL_BASE = 0.35;
const OCEANIC_BASE = -0.45;
// The continental margin: the base rises from the ocean floor MARGIN_FROM km outside the crust
// border to the continental plateau MARGIN_TO km inside it. The sea floods about a fifth of the
// continental crust, about 110 km in, midway up the margin: ridge swells stay submerged, and
// rifts and lows in the plateau stay well above the sea.
const MARGIN_FROM = -100;
const MARGIN_TO = 320;
const EDGE_FORCE_M = -50;

// The open-ocean frame along the map edges is the outside of the known world
// (terrain/known-world.ts). Its inner border acts as one more crust border, and the sea floor drops
// by FRAME_DROP within RIM (a share of min(width, height)) beyond it.
const FRAME_DROP = 0.35;
const RIM = 0.03;
/**
 * Coast noise on the crust border: amplitude and scale, km, with COAST_OCTAVES octaves of gain
 * COAST_GAIN (rougher than plain fbm, so coasts have capes and bays down to a few tens of km).
 */
const COAST_KM = 450;
const COAST_SCALE_KM = 700;
const COAST_OCTAVES = 5;
const COAST_GAIN = 0.6;
/**
 * Gulfs and inland seas: where a broad noise (scale GULF_SCALE_KM, GULF_OCTAVES octaves) rises from
 * GULF_FROM to GULF_TO, the crust border moves up to GULF_KM inward, never outward.
 */
const GULF_KM = 300;
const GULF_SCALE_KM = 800;
const GULF_OCTAVES = 3;
const GULF_FROM = 0.1;
const GULF_TO = 0.35;
/**
 * Continents are kept apart: the crust border stays at least STRAIT_KM (before the coast noise) on
 * its own side of the line halfway between two continents, so the sea between them stays open.
 */
const STRAIT_KM = 120;
/** Extra raw depth of the open ocean: beyond a smoother copy of the frame border, and at the edge. */
const RIM_DEPTH = 1.2;
// Interior relief, in shares of maxPeak: uplands and plateaus (noise scale UPLAND_KM) and worn
// hills (HILLS_KM), reaching full height INLAND_KM from the coast.
const UPLAND = 0.1;
const UPLAND_KM = 700;
const HILLS = 0.04;
const HILLS_KM = 150;
const INLAND_KM = 120;
/**
 * The crust border moves by at most this many km (outward or inward) so that the known world holds
 * exactly the continental crust the land needs; the choice of continental plates gets it close.
 */
const CRUST_SHIFT = 150;
const STRESS_SMOOTHING_PASSES = 12;
/** The uplift field is blurred to about this standard deviation, km. */
const UPLIFT_BLUR_KM = 40;

// Boundary types, indexing the tables below.
const NONE = 0;
const CONTINENT_COLLISION = 1;
const OCEAN_CONTINENT_LAND = 2;
const OCEAN_CONTINENT_TRENCH = 3;
const ISLAND_ARC = 4;
const RIFT = 5;
const RIDGE = 6;

/** Trenches, rifts and ridges: amplitude and e-folding length (km) of an exponential falloff. */
const AMPLITUDE = [0, 0, 0, -0.3, 0, -0.25, 0.15];
const LENGTH = [1, 1, 1, 100, 1, 150, 200];
// Island arcs: a narrow submarine ridge (a Gaussian of half-width ARC_WIDTH km on the boundary)
// that only breaks the surface where an island noise of scale ARC_ISLAND_KM rises from
// ARC_ISLAND_FROM to ARC_ISLAND_TO, so arcs become chains of separate islands instead of long
// plateaus.
const ARC = 2.0;
const ARC_WIDTH = 50;
const ARC_ISLAND_KM = 110;
const ARC_ISLAND_FROM = 0.15;
const ARC_ISLAND_TO = 0.4;
// Mountain belts (continent collisions, and the land side of ocean-continent boundaries): a narrow
// crest, a Gaussian of half-width CREST_WIDTH km centred CREST_OFFSET km inland of the boundary,
// over a broad, lower belt of hills falling off exponentially (BELT_LENGTH km) on both sides of it.
// The edge of a continental plate lies on the margin, below the sea, so a coastal range stands well
// inland of its ocean-continent boundary.
const CREST = [0, 1.0, 0.8, 0, 0, 0, 0];
const CREST_OFFSET = [0, 0, 220, 0, 0, 0, 0];
const CREST_WIDTH = [1, 80, 70, 1, 1, 1, 1];
const BELT = [0, 0.3, 0.25, 0, 0, 0, 0];
const BELT_LENGTH = [1, 250, 200, 1, 1, 1, 1];
/**
 * Mountain belts saturate with the convergence speed v as v (1 + STRESS_HALF) / (v + STRESS_HALF):
 * full height at speed 1, and still most of it at slow boundaries, so a range keeps its height
 * along the boundary instead of peaking where the plates meet fastest.
 */
const STRESS_HALF = 0.25;
/** Influence reaches zero at this many e-folding lengths of its own type. */
const CUTOFF_LENGTHS = 4;
/** No influence is spread further than this, km (four times the longest length). */
const SPREAD_LIMIT = 1000;
const CUTOFF_FLOOR = dexp(-CUTOFF_LENGTHS);

/** Exponential falloff with e-folding length `length`, reaching zero at CUTOFF_LENGTHS lengths. */
function falloff(d: number, length: number): number {
  return Math.max(0, (dexp(-d / length) - CUTOFF_FLOOR) / (1 - CUTOFF_FLOOR));
}

function smoothstep(e0: number, e1: number, v: number): number {
  const t = Math.max(0, Math.min(1, (v - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/**
 * Elevation in metres (sea level 0) for every cell. Plate boundaries push the
 * terrain up or down by type (mountain belts, trenches, island arcs, rifts,
 * ridges), a noisy crust border cut by gulfs shapes the coasts, noise adds
 * detail, and the result is mapped so that `landFraction` of the known world's
 * area (terrain/known-world.ts) is above sea level.
 * Land is built from continental crust: the crust border is moved so that the
 * known world holds the crust the land needs, and coasts run through the
 * continental margins, not across the ocean floor. Continents (groups of
 * adjacent continental plates) keep open sea between them. The map edges are
 * open ocean: the frame along them is one more crust border, with the same
 * coast noise, so continents that reach it end in capes and gulfs instead of
 * being cut along the edge. Small enclosed seas are filled. Inland, broad
 * uplands and worn hills are added on top of the mapped land heights, fading
 * out towards the coast.
 */
export function computeElevation(
  mesh: Mesh,
  plates: PlateMap,
  s: ResolvedSettings,
  rng: Prng,
): Float32Array {
  const n = mesh.cellCount;
  const isContinental = new Uint8Array(n);
  for (let c = 0; c < n; c++) {
    isContinental[c] = plates.plates[plates.plateOf[c]!]!.continental ? 1 : 0;
  }

  // Plate-boundary relief: boundary types, influence spread inside each plate, uplift, blur.
  const boundaries = classifyBoundaries(mesh, plates, isContinental);
  const spread = spreadFromBoundaries(mesh, plates, boundaries);
  const { uplift, arc } = blurRelief(mesh, s, boundaryRelief(mesh, rng, spread));

  // Continents and the crust border.
  const world = knownWorld(mesh, s);
  const owner = labelContinents(mesh, plates, isContinental, world.inKnown);
  const { crust, nearest, hasBorder } = crustDistance(mesh, owner);
  const strait = straitDistance(mesh, nearest);
  const { signed, wobble } = crustBorder(mesh, s, rng, world, owner, crust, strait, hasBorder);

  // Heights, sea level, small seas, interior relief.
  const raw = rawHeights(mesh, rng, world, signed, wobble, uplift, arc);
  const level = seaLevel(mesh, raw, s.landFraction * world.area);
  fillSmallSeas(mesh, raw, level.sea);
  const inland = distanceFromSea(mesh, raw, level.sea);
  return finalHeights(mesh, s, rng, raw, level, inland);
}

interface Boundaries {
  /** Boundary type of each cell (NONE away from boundaries). */
  type: Uint8Array;
  /** Signed convergence speed of the strongest neighbour pair, smoothed along the boundary. */
  smooth: Float64Array;
}

/** Boundary cells, their type and their smoothed convergence speed. */
function classifyBoundaries(mesh: Mesh, plates: PlateMap, isContinental: Uint8Array): Boundaries {
  const n = mesh.cellCount;
  const { plateOf } = plates;
  const { neighborStart, neighborList } = mesh;

  // Boundary cells: the neighbour pair with the strongest relative motion decides.
  const pair = new Int32Array(n).fill(-1);
  const stress = new Float64Array(n);
  for (let c = 0; c < n; c++) {
    const pa = plates.plates[plateOf[c]!]!;
    let bestAbs = -1;
    for (let k = neighborStart[c]!; k < neighborStart[c + 1]!; k++) {
      const nb = neighborList[k]!;
      if (plateOf[nb] === plateOf[c]) continue;
      const pb = plates.plates[plateOf[nb]!]!;
      const dx = mesh.x[nb]! - mesh.x[c]!;
      const dy = mesh.y[nb]! - mesh.y[c]!;
      const len = Math.sqrt(dx * dx + dy * dy);
      const st = ((pa.driftX - pb.driftX) * dx + (pa.driftY - pb.driftY) * dy) / len;
      const a = Math.abs(st);
      if (a > bestAbs || (a === bestAbs && nb < pair[c]!)) {
        bestAbs = a;
        pair[c] = nb;
        stress[c] = st;
      }
    }
  }

  // Smooth the signed stress along each boundary (same-plate boundary neighbours).
  let prev = new Float64Array(stress);
  let next = new Float64Array(n);
  for (let pass = 0; pass < STRESS_SMOOTHING_PASSES; pass++) {
    for (let c = 0; c < n; c++) {
      if (pair[c]! < 0) continue;
      let sum = prev[c]!;
      let cnt = 1;
      for (let k = neighborStart[c]!; k < neighborStart[c + 1]!; k++) {
        const nb = neighborList[k]!;
        if (pair[nb]! >= 0 && plateOf[nb] === plateOf[c]) {
          sum += prev[nb]!;
          cnt++;
        }
      }
      next[c] = sum / cnt;
    }
    [prev, next] = [next, prev];
  }
  const smooth = prev;

  const type = new Uint8Array(n);
  for (let c = 0; c < n; c++) {
    if (pair[c]! < 0) continue;
    const a = isContinental[c] === 1;
    const b = isContinental[pair[c]!] === 1;
    if (smooth[c]! > 0) {
      if (a && b) type[c] = CONTINENT_COLLISION;
      else if (a) type[c] = OCEAN_CONTINENT_LAND;
      else if (b) type[c] = OCEAN_CONTINENT_TRENCH;
      else type[c] = ISLAND_ARC;
    } else {
      type[c] = a ? RIFT : RIDGE;
    }
  }
  return { type, smooth };
}

/** The boundary each cell inherits its relief from, and how far it lies from it. */
interface Spread {
  /** Distance to the boundary cell, km; meaningful where `done` is 1. */
  dist: Float64Array;
  /** 1 where a boundary's influence reaches the cell. */
  done: Uint8Array;
  /** Smoothed convergence speed and boundary type of that boundary cell. */
  srcStress: Float64Array;
  srcType: Uint8Array;
}

/** Dijkstra in km from each plate's boundary cells, inside the plate only. */
function spreadFromBoundaries(mesh: Mesh, plates: PlateMap, boundaries: Boundaries): Spread {
  const n = mesh.cellCount;
  const { plateOf } = plates;
  const { neighborStart, neighborList } = mesh;
  const { type, smooth } = boundaries;
  const heap = new MinHeap(neighborList.length + n);
  const dist = new Float64Array(n).fill(Infinity);
  const srcStress = new Float64Array(n);
  const srcType = new Uint8Array(n);
  const done = new Uint8Array(n);
  const inherit = new Int32Array(n);
  for (let c = 0; c < n; c++) {
    if (type[c] === NONE) continue;
    dist[c] = 0;
    inherit[c] = c;
    heap.push(0, c);
  }
  while (heap.size > 0) {
    const c = heap.peekValue();
    const d = heap.peekKey();
    heap.pop();
    if (done[c] === 1) continue;
    done[c] = 1;
    const src = inherit[c]!;
    for (let k = neighborStart[c]!; k < neighborStart[c + 1]!; k++) {
      const nb = neighborList[k]!;
      if (done[nb] === 1 || plateOf[nb] !== plateOf[c]) continue;
      const nd = d + mesh.distance(c, nb);
      if (nd > SPREAD_LIMIT || nd >= dist[nb]!) continue;
      dist[nb] = nd;
      inherit[nb] = src;
      heap.push(nd, nb);
    }
  }
  for (let c = 0; c < n; c++) {
    if (done[c] === 1) {
      srcStress[c] = smooth[inherit[c]!]!;
      srcType[c] = type[inherit[c]!]!;
    }
  }
  return { dist, done, srcStress, srcType };
}

/** Plate-boundary relief: `uplift` for belts, trenches, rifts and ridges, `arc` for island arcs. */
interface Relief {
  uplift: Float64Array;
  arc: Float64Array;
}

/** Uplift with a warped distance (not yet blurred). */
function boundaryRelief(mesh: Mesh, rng: Prng, spread: Spread): Relief {
  const n = mesh.cellCount;
  const { dist, done, srcStress, srcType } = spread;
  const warp = createNoise2D(rng.fork("warp"));
  const massif = createNoise2D(rng.fork("massif"));
  const uplift = new Float64Array(n);
  const arc = new Float64Array(n);
  for (let c = 0; c < n; c++) {
    if (done[c] === 0) continue;
    const t = srcType[c]!;
    const w = 1 + 0.35 * fbm(warp, mesh.x[c]! / 400, mesh.y[c]! / 400, 3);
    const dw = Math.max(0, dist[c]! * w);
    const strength = Math.abs(srcStress[c]!);
    let value: number;
    if (t === CONTINENT_COLLISION || t === OCEAN_CONTINENT_LAND) {
      const off = dw - CREST_OFFSET[t]!;
      const q = off / CREST_WIDTH[t]!;
      // Peaks and saddles along the crest.
      const along = 0.7 + 0.6 * fbm(massif, mesh.x[c]! / 350, mesh.y[c]! / 350, 3);
      const height =
        CREST[t]! * along * dexp(-q * q) + BELT[t]! * falloff(Math.abs(off), BELT_LENGTH[t]!);
      value = ((strength * (1 + STRESS_HALF)) / (strength + STRESS_HALF)) * height;
    } else if (t === ISLAND_ARC) {
      const q = dw / ARC_WIDTH;
      arc[c] = ((ARC * strength * (1 + STRESS_HALF)) / (strength + STRESS_HALF)) * dexp(-q * q);
      value = 0;
    } else {
      value = AMPLITUDE[t]! * strength * falloff(dw, LENGTH[t]!);
    }
    uplift[c] = value;
  }
  return { uplift, arc };
}

/** Blur both relief fields in the same passes, to hide the seams (same width at every world size). */
function blurRelief(mesh: Mesh, s: ResolvedSettings, relief: Relief): Relief {
  const n = mesh.cellCount;
  const { neighborStart, neighborList } = mesh;
  let { uplift, arc } = relief;
  let spare: Float64Array = new Float64Array(n);
  let arcSpare: Float64Array = new Float64Array(n);
  const blurRatio = (2 * UPLIFT_BLUR_KM) / s.spacing;
  const blurPasses = Math.ceil(blurRatio * blurRatio);
  for (let pass = 0; pass < blurPasses; pass++) {
    for (let c = 0; c < n; c++) {
      const from = neighborStart[c]!;
      const to = neighborStart[c + 1]!;
      if (to === from) {
        spare[c] = uplift[c]!;
        arcSpare[c] = arc[c]!;
        continue;
      }
      let sum = 0;
      let arcSum = 0;
      for (let k = from; k < to; k++) {
        sum += uplift[neighborList[k]!]!;
        arcSum += arc[neighborList[k]!]!;
      }
      spare[c] = 0.5 * uplift[c]! + (0.5 * sum) / (to - from);
      arcSpare[c] = 0.5 * arc[c]! + (0.5 * arcSum) / (to - from);
    }
    [uplift, spare] = [spare, uplift];
    [arc, arcSpare] = [arcSpare, arc];
  }
  return { uplift, arc };
}

/**
 * Signed distance to the crust border, km, positive on continental crust, with the coast noise
 * (which also cuts gulfs and inland seas into the continents, never outward) and the border moved
 * so that the known world holds the continental crust the land needs. `wobble` is the coast noise
 * alone.
 *
 * Land is built from continental crust: inside the known world, continental crust covers
 * landFraction / CRUST_LAND_SHARE of the known world's area, so the sea floods about a fifth of it
 * as shelf and the coast runs through the continental margin, never across the ocean floor. The
 * border is moved (within CRUST_SHIFT) to the area quantile that gives that. Straits between
 * continents do not move with it.
 */
function crustBorder(
  mesh: Mesh,
  s: ResolvedSettings,
  rng: Prng,
  world: KnownWorld,
  owner: Int32Array,
  crust: Float64Array,
  strait: Float64Array,
  hasBorder: boolean,
): { signed: Float64Array; wobble: Float64Array } {
  const n = mesh.cellCount;
  const coast = createNoise2D(rng.fork("coast"));
  const gulfs = createNoise2D(rng.fork("gulfs"));
  const signed = new Float64Array(n);
  const wobble = new Float64Array(n);
  for (let c = 0; c < n; c++) {
    const x = mesh.x[c]!;
    const y = mesh.y[c]!;
    const gulf = smoothstep(
      GULF_FROM,
      GULF_TO,
      fbm(gulfs, x / GULF_SCALE_KM, y / GULF_SCALE_KM, GULF_OCTAVES),
    );
    wobble[c] =
      COAST_KM * fbm(coast, x / COAST_SCALE_KM, y / COAST_SCALE_KM, COAST_OCTAVES, 2, COAST_GAIN) -
      GULF_KM * gulf;
    if (hasBorder) {
      signed[c] = (owner[c]! >= 0 ? crust[c]! : -crust[c]!) + wobble[c]!;
    } else {
      signed[c] = owner[c]! >= 0 ? Infinity : -Infinity;
    }
  }

  if (hasBorder) {
    const knownCells: number[] = [];
    for (let c = 0; c < n; c++) if (world.inKnown[c] === 1) knownCells.push(c);
    knownCells.sort((a, b) => signed[b]! - signed[a]! || a - b);
    const want = (s.landFraction * world.area) / CRUST_LAND_SHARE;
    let acc = 0;
    // Too little crust even with every known cell counted: move outward as far as allowed.
    let shift = CRUST_SHIFT;
    for (const c of knownCells) {
      acc += mesh.area[c]!;
      if (acc >= want) {
        shift = Math.max(-CRUST_SHIFT, Math.min(CRUST_SHIFT, -signed[c]!));
        break;
      }
    }
    for (let c = 0; c < n; c++) {
      signed[c] = Math.min(signed[c]! - wobble[c]! + shift, strait[c]! - STRAIT_KM) + wobble[c]!;
    }
  }
  return { signed, wobble };
}

/** Raw heights, before the sea level maps them to metres: crust base, relief, noise and the frame. */
function rawHeights(
  mesh: Mesh,
  rng: Prng,
  world: KnownWorld,
  signed: Float64Array,
  wobble: Float64Array,
  uplift: Float64Array,
  arc: Float64Array,
): Float64Array {
  const n = mesh.cellCount;
  const { inside } = world;
  const islands = createNoise2D(rng.fork("islands"));
  const detail = createNoise2D(rng.fork("detail"));
  const ridges = createNoise2D(rng.fork("ridges"));
  const ridgeWarp = createNoise2D(rng.fork("ridgewarp"));
  const edge = createNoise2D(rng.fork("edge"));
  const rim = RIM * Math.min(mesh.width, mesh.height);
  const raw = new Float64Array(n);
  for (let c = 0; c < n; c++) {
    const x = mesh.x[c]!;
    const y = mesh.y[c]!;
    // The frame border is one more crust border, with the same coast noise and gulfs.
    const ds = Math.min(signed[c]!, inside[c]! + wobble[c]!);
    const base =
      OCEANIC_BASE + (CONTINENTAL_BASE - OCEANIC_BASE) * smoothstep(MARGIN_FROM, MARGIN_TO, ds);
    // Plate-boundary relief fades out before the frame, so ranges end in capes, not at the rim.
    const u = uplift[c]! * smoothstep(-50, 150, inside[c]!);
    const isle = smoothstep(
      ARC_ISLAND_FROM,
      ARC_ISLAND_TO,
      fbm(islands, x / ARC_ISLAND_KM, y / ARC_ISLAND_KM, 3),
    );
    let h = base + u + arc[c]! * isle * smoothstep(-50, 150, inside[c]!);
    h += 0.25 * fbm(detail, x / 600, y / 600, 7);
    if (u > 0) {
      const rx = x / 150 + 0.6 * fbm(ridgeWarp, x / 150, y / 150, 3);
      const ry = y / 150 + 0.6 * fbm(ridgeWarp, x / 150 + 31.7, y / 150 + 47.3, 3);
      h += 0.8 * u * smoothstep(-0.2, 0.2, base) * ridged(ridges, rx, ry, 5);
    }
    // Beyond the frame border the floor drops, so a low sea level cannot bring land towards the
    // edge; the open ocean deepens outward from a smoother copy of the border (no isolated deeps in
    // the shelf), only once past the border itself, and always within RIM of the edge.
    const beyond = smoothstep(0, rim, -inside[c]!);
    const rimEdge = world.edge[c]! + 0.5 * rim * fbm(edge, x / 500, y / 500, 4);
    h -= FRAME_DROP * beyond;
    h -=
      RIM_DEPTH *
      Math.max(
        beyond * smoothstep(0, 3 * rim, world.swell[c]! - world.edge[c]!),
        1 - smoothstep(0, rim, rimEdge),
      );
    raw[c] = h;
  }
  return raw;
}

/**
 * Metres from raw heights: land above `sea` is mapped to [0, maxPeak] and the sea floor to
 * [-maxDepth, 0]. Interior relief goes on top: broad uplands and plateaus with worn hills, fading
 * out towards the coast (`inland`, km from the sea) and towards the peaks (so it never lifts land
 * above maxPeak). It is added after sea level is set, so it never moves a coast.
 */
function finalHeights(
  mesh: Mesh,
  s: ResolvedSettings,
  rng: Prng,
  raw: Float64Array,
  level: SeaLevel,
  inland: Float64Array,
): Float32Array {
  const n = mesh.cellCount;
  const { sea, lo, hi } = level;
  const upland = createNoise2D(rng.fork("upland"));
  const hills = createNoise2D(rng.fork("hills"));
  const landSpan = hi - sea;
  const seaSpan = sea - lo;
  const out = new Float32Array(n);
  for (let c = 0; c < n; c++) {
    const h = raw[c]!;
    let e: number;
    if (h >= sea) {
      const t = landSpan > 0 ? dpow((h - sea) / landSpan, 1.6) : 0;
      const x = mesh.x[c]!;
      const y = mesh.y[c]!;
      const plateau = smoothstep(-0.1, 0.3, fbm(upland, x / UPLAND_KM, y / UPLAND_KM, 4));
      const worn = 0.5 + 0.5 * fbm(hills, x / HILLS_KM, y / HILLS_KM, 2);
      const relief = UPLAND * plateau + HILLS * worn;
      e = s.maxPeak * (t + relief * smoothstep(0, INLAND_KM, inland[c]!) * (1 - t));
    } else {
      e = seaSpan > 0 ? -s.maxDepth * dpow((sea - h) / seaSpan, 0.7) : -s.maxDepth;
    }
    if (mesh.isMapEdge[c] === 1) e = Math.min(e, EDGE_FORCE_M);
    out[c] = e;
  }
  return out;
}
