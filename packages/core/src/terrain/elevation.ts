import type { Mesh } from "../geometry/mesh";
import { dpow } from "../math/dmath";
import { fbm, ridged } from "../noise/fbm";
import { createNoise2D } from "../noise/gradient-noise";
import type { Prng } from "../rng/prng";
import type { ResolvedSettings } from "../world/settings";
import { blurRelief } from "./blur";
import { classifyBoundaries } from "./boundary-stress";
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
import { ARC_ISLAND_FROM, ARC_ISLAND_KM, ARC_ISLAND_TO, boundaryRelief } from "./relief";
import { spreadFromBoundaries } from "./spread";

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
