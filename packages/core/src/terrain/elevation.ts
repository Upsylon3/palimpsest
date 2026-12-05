import type { Mesh } from "../geometry/mesh";
import { dexp, dpow } from "../math/dmath";
import { fbm, ridged } from "../noise/fbm";
import { createNoise2D } from "../noise/gradient-noise";
import type { Prng } from "../rng/prng";
import { MinHeap } from "../util/min-heap";
import type { ResolvedSettings } from "../world/settings";
import type { PlateMap } from "./plates";

const CONTINENTAL_BASE = 0.35;
const OCEANIC_BASE = -0.45;
const EDGE_FORCE_M = -50;

// The open-ocean frame along the map edges, in shares of min(width, height). Its inner border lies
// FRAME_WIDTH from the edge plus FRAME_WANDER times a noise of scale FRAME_SCALE: steep enough that
// coasts along it bend into capes and gulfs instead of following the edge. Where that would come
// closer than FRAME_MIN it is reflected back (smoothly, over FRAME_SOFT), so the border touches the
// minimum only at points and never runs along it. The wander tapers off from FRAME_WIDTH to 2.5
// FRAME_WIDTH from the edge, so the frame cannot open pockets of open ocean deep inside a continent.
// Corners are rounded with radius FRAME_CORNER. The frame acts as one more crust border, and the sea
// floor drops by FRAME_DROP within RIM beyond it.
const FRAME_WIDTH = 0.09;
const FRAME_WANDER = 0.3;
const FRAME_SCALE = 0.1;
const FRAME_MIN = 0.04;
const FRAME_SOFT = 0.005;
const FRAME_CORNER = 0.4;
const FRAME_DROP = 0.35;
const RIM = 0.03;
/** Extra raw depth of the open ocean: beyond a smoother copy of the frame border, and at the edge. */
const RIM_DEPTH = 1.2;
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

const AMPLITUDE = [0, 1.0, 0.6, -0.3, 0.8, -0.25, 0.15];
/** E-folding length, km. */
const LENGTH = [1, 250, 150, 100, 150, 150, 200];
/** Influence reaches zero at this many e-folding lengths of its own type. */
const CUTOFF_LENGTHS = 4;
/** No influence is spread further than this, km (four times the longest length). */
const SPREAD_LIMIT = 1000;
const CUTOFF_FLOOR = dexp(-CUTOFF_LENGTHS);

/** Frame width from its unbounded value, both in shares of min(width, height): reflected at FRAME_MIN. */
function frameWidth(w: number): number {
  const below = w - FRAME_MIN;
  return FRAME_MIN - FRAME_SOFT + Math.sqrt(below * below + FRAME_SOFT * FRAME_SOFT);
}

function smoothstep(e0: number, e1: number, v: number): number {
  const t = Math.max(0, Math.min(1, (v - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/**
 * Elevation in metres (sea level 0) for every cell. Plate boundaries push the
 * terrain up or down by type (mountain belts, trenches, island arcs, rifts,
 * ridges), a warped crust border shapes the coasts, noise adds detail, and the
 * result is mapped so that `landFraction` of the area is above sea level. The
 * map edges are open ocean: a strongly warped frame along them is one more
 * crust border, so continents that reach it end in capes and gulfs instead of
 * being cut along the edge.
 */
export function computeElevation(
  mesh: Mesh,
  plates: PlateMap,
  s: ResolvedSettings,
  rng: Prng,
): Float32Array {
  const n = mesh.cellCount;
  const { plateOf } = plates;
  const { neighborStart, neighborList } = mesh;
  const isContinental = new Uint8Array(n);
  for (let c = 0; c < n; c++) isContinental[c] = plates.plates[plateOf[c]!]!.continental ? 1 : 0;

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

  // Dijkstra in km from each plate's boundary cells, inside the plate only.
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

  // Uplift with a warped distance, then a blur to hide the seams (same width at every world size).
  const warp = createNoise2D(rng.fork("warp"));
  const islands = createNoise2D(rng.fork("islands"));
  let uplift = new Float64Array(n);
  for (let c = 0; c < n; c++) {
    if (done[c] === 0) continue;
    const t = srcType[c]!;
    const w = 1 + 0.35 * fbm(warp, mesh.x[c]! / 400, mesh.y[c]! / 400, 3);
    const dw = Math.max(0, dist[c]! * w);
    const falloff = Math.max(0, (dexp(-dw / LENGTH[t]!) - CUTOFF_FLOOR) / (1 - CUTOFF_FLOOR));
    let value = AMPLITUDE[t]! * Math.abs(srcStress[c]!) * falloff;
    // Island arcs break into chains of separate islands.
    if (t === ISLAND_ARC) {
      value *= 0.6 + 0.8 * Math.max(0, fbm(islands, mesh.x[c]! / 120, mesh.y[c]! / 120, 3));
    }
    uplift[c] = value;
  }
  let spare = new Float64Array(n);
  const blurRatio = (2 * UPLIFT_BLUR_KM) / s.spacing;
  const blurPasses = Math.ceil(blurRatio * blurRatio);
  for (let pass = 0; pass < blurPasses; pass++) {
    for (let c = 0; c < n; c++) {
      const from = neighborStart[c]!;
      const to = neighborStart[c + 1]!;
      if (to === from) {
        spare[c] = uplift[c]!;
        continue;
      }
      let sum = 0;
      for (let k = from; k < to; k++) sum += uplift[neighborList[k]!]!;
      spare[c] = 0.5 * uplift[c]! + (0.5 * sum) / (to - from);
    }
    [uplift, spare] = [spare, uplift];
  }

  // Crust: signed distance to the continental/oceanic border, perturbed, then smoothed into a base.
  const crust = new Float64Array(n).fill(Infinity);
  const crustDone = new Uint8Array(n);
  heap.clear();
  for (let c = 0; c < n; c++) {
    for (let k = neighborStart[c]!; k < neighborStart[c + 1]!; k++) {
      if (isContinental[neighborList[k]!] !== isContinental[c]) {
        crust[c] = 0;
        heap.push(0, c);
        break;
      }
    }
  }
  const hasBorder = heap.size > 0;
  while (heap.size > 0) {
    const c = heap.peekValue();
    const d = heap.peekKey();
    heap.pop();
    if (crustDone[c] === 1) continue;
    crustDone[c] = 1;
    for (let k = neighborStart[c]!; k < neighborStart[c + 1]!; k++) {
      const nb = neighborList[k]!;
      if (crustDone[nb] === 1) continue;
      const nd = d + mesh.distance(c, nb);
      if (nd < crust[nb]!) {
        crust[nb] = nd;
        heap.push(nd, nb);
      }
    }
  }

  const coast = createNoise2D(rng.fork("coast"));
  const detail = createNoise2D(rng.fork("detail"));
  const ridges = createNoise2D(rng.fork("ridges"));
  const ridgeWarp = createNoise2D(rng.fork("ridgewarp"));
  const edge = createNoise2D(rng.fork("edge"));
  const frame = createNoise2D(rng.fork("frame"));
  const side = Math.min(mesh.width, mesh.height);
  const corner = FRAME_CORNER * side;
  const frameScale = FRAME_SCALE * side;
  const rim = RIM * side;

  // Signed distances, km: to the crust border (perturbed, positive on continental crust) and to
  // the frame's inner border (positive inside the known world).
  const signed = new Float64Array(n);
  const inside = new Float64Array(n);
  const dFrame = new Float64Array(n);
  const taper = new Float64Array(n);
  let totalArea = 0;
  for (let c = 0; c < n; c++) {
    const x = mesh.x[c]!;
    const y = mesh.y[c]!;
    totalArea += mesh.area[c]!;
    // Distance to the map edge, with corners rounded (constant beyond `corner`).
    const fx = Math.max(0, corner - x, x - (mesh.width - corner));
    const fy = Math.max(0, corner - y, y - (mesh.height - corner));
    const d = corner - Math.sqrt(fx * fx + fy * fy);
    const t = FRAME_WANDER * (1 - smoothstep(FRAME_WIDTH * side, 2.5 * FRAME_WIDTH * side, d));
    dFrame[c] = d;
    taper[c] = t;
    inside[c] =
      d - side * frameWidth(FRAME_WIDTH + t * fbm(frame, x / frameScale, y / frameScale, 4));
    if (hasBorder) {
      signed[c] =
        (isContinental[c] === 1 ? crust[c]! : -crust[c]!) + 220 * fbm(coast, x / 700, y / 700, 5);
    } else {
      signed[c] = isContinental[c] === 1 ? Infinity : -Infinity;
    }
  }

  const raw = new Float64Array(n);
  for (let c = 0; c < n; c++) {
    const x = mesh.x[c]!;
    const y = mesh.y[c]!;
    const ds = Math.min(signed[c]!, inside[c]!);
    const base = OCEANIC_BASE + (CONTINENTAL_BASE - OCEANIC_BASE) * smoothstep(-180, 180, ds);
    // Plate-boundary relief fades out before the frame, so ranges end in capes, not at the rim.
    const u = uplift[c]! * smoothstep(-50, 150, inside[c]!);
    let h = base + u + 0.25 * fbm(detail, x / 600, y / 600, 7);
    if (u > 0) {
      const rx = x / 300 + 0.6 * fbm(ridgeWarp, x / 250, y / 250, 3);
      const ry = y / 300 + 0.6 * fbm(ridgeWarp, x / 250 + 31.7, y / 250 + 47.3, 3);
      h += 0.5 * u * smoothstep(-0.2, 0.2, base) * ridged(ridges, rx, ry, 4);
    }
    // Beyond the frame border the floor drops, so a low sea level cannot bring land towards the
    // edge; the open ocean deepens outward from a smoother copy of the border (no isolated deeps in
    // the shelf), and always within RIM of the edge.
    const smoothFrame =
      side * frameWidth(FRAME_WIDTH + taper[c]! * fbm(frame, x / frameScale, y / frameScale, 2));
    const rimEdge = dFrame[c]! + 0.5 * rim * fbm(edge, x / 500, y / 500, 4);
    h -= FRAME_DROP * smoothstep(0, rim, -inside[c]!);
    h -=
      RIM_DEPTH *
      Math.max(smoothstep(0, 3 * rim, smoothFrame - dFrame[c]!), 1 - smoothstep(0, rim, rimEdge));
    raw[c] = h;
  }

  // Sea level: the area-weighted (1 - landFraction) quantile of the raw height.
  const order = new Uint32Array(n);
  let lo = Infinity;
  let hi = -Infinity;
  for (let c = 0; c < n; c++) {
    order[c] = c;
    if (raw[c]! < lo) lo = raw[c]!;
    if (raw[c]! > hi) hi = raw[c]!;
  }
  order.sort((a, b) => raw[a]! - raw[b]! || a - b);
  const target = (1 - s.landFraction) * totalArea;
  let acc = 0;
  let sea = raw[order[n - 1]!]!;
  for (let i = 0; i < n; i++) {
    acc += mesh.area[order[i]!]!;
    if (acc >= target) {
      sea = raw[order[i]!]!;
      break;
    }
  }

  const landSpan = hi - sea;
  const seaSpan = sea - lo;
  const out = new Float32Array(n);
  for (let c = 0; c < n; c++) {
    const h = raw[c]!;
    let e: number;
    if (h >= sea) {
      e = landSpan > 0 ? s.maxPeak * dpow((h - sea) / landSpan, 1.6) : 0;
    } else {
      e = seaSpan > 0 ? -s.maxDepth * dpow((sea - h) / seaSpan, 0.7) : -s.maxDepth;
    }
    if (mesh.isMapEdge[c] === 1) e = Math.min(e, EDGE_FORCE_M);
    out[c] = e;
  }
  return out;
}
