import { createMapNoise } from "../geometry/map-noise";
import type { FlatMesh, Mesh } from "../geometry/mesh";
import { surfaceKm2 } from "../geometry/place";
import { createStreams } from "../rng/streams";
import { MinHeap } from "../util/min-heap";
import type { ResolvedSettings } from "../world/settings";

// The open-ocean frame along the map edges, in shares of min(width, height). Its inner border lies
// FRAME_WIDTH from the edge plus FRAME_WANDER times a broad noise of scale FRAME_SCALE, so the known
// world is no rounded rectangle, and it carries a coast noise (FRAME_COAST_KM at
// FRAME_COAST_SCALE_KM) like any other coast. Where it would come closer than FRAME_MIN it is reflected back (smoothly, over
// FRAME_SOFT), so it touches the minimum only at points; it never goes deeper than FRAME_MAX.
// Corners are rounded with radius FRAME_CORNER. Only open ocean connected to the edge counts: the
// known world measures its distance to it, so the frame leaves no enclosed pockets.
const FRAME_WIDTH = 0.09;
const FRAME_WANDER = 0.45;
const FRAME_SCALE = 0.25;
const FRAME_OCTAVES = 3;
const FRAME_MIN = 0.04;
const FRAME_MAX = 0.26;
const FRAME_SOFT = 0.005;
const FRAME_CORNER = 0.4;
const FRAME_COAST_KM = 220;
const FRAME_COAST_SCALE_KM = 700;

/**
 * The known world: the part of the map inside the open-ocean frame along its edges, and all of a
 * planet, which has none. Plates choose their continental crust inside it, elevation keeps the land
 * inside it, and `landFraction` is a share of its area.
 */
export interface KnownWorld {
  /** 1 for the cells of the known world, else 0. */
  inKnown: Uint8Array;
  /** Area of the known world, km². */
  area: number;
  /** The open-ocean frame of a flat map. */
  frame: Frame | null;
}

export interface Frame {
  /** Signed distance to its inner border, km: positive inside the known world. */
  inside: Float64Array;
  /** Distance to the map edge, km, with corners rounded (constant beyond the corner radius). */
  edge: Float64Array;
  /**
   * Width of a smoother copy of the frame, km (from the edge): the open ocean deepens beyond it, so
   * the shelves along the frame have no isolated deeps.
   */
  swell: Float64Array;
}

/**
 * Frame width from its unbounded value, both in shares of min(width, height): reflected (smoothly)
 * at FRAME_MAX and then at FRAME_MIN.
 */
function frameWidth(w: number): number {
  const above = FRAME_MAX - w;
  const r = FRAME_MAX + FRAME_SOFT - Math.sqrt(above * above + FRAME_SOFT * FRAME_SOFT);
  const below = r - FRAME_MIN;
  return FRAME_MIN - FRAME_SOFT + Math.sqrt(below * below + FRAME_SOFT * FRAME_SOFT);
}

/**
 * The known world of `s`'s world. It is drawn from its own stream, "known-world", so plates,
 * elevation and anything that measures the land derive the same one from the seed.
 */
export function knownWorld(mesh: Mesh, s: ResolvedSettings): KnownWorld {
  if (mesh.kind === "flat") return insideFrame(mesh, s);
  return {
    inKnown: new Uint8Array(mesh.cellCount).fill(1),
    area: surfaceKm2(mesh),
    frame: null,
  };
}

function insideFrame(mesh: FlatMesh, s: ResolvedSettings): KnownWorld {
  const n = mesh.cellCount;
  const { neighborStart, neighborList } = mesh;
  const rng = createStreams(s.seed)("known-world");
  const frame = createMapNoise(mesh, rng.fork("frame"));
  const coast = createMapNoise(mesh, rng.fork("coast"));
  const side = Math.min(mesh.width, mesh.height);
  const corner = FRAME_CORNER * side;
  const frameScale = FRAME_SCALE * side;

  const inside = new Float64Array(n);
  const edge = new Float64Array(n);
  const swell = new Float64Array(n);
  const coastNoise = new Float64Array(n);
  for (let c = 0; c < n; c++) {
    const x = mesh.x[c]!;
    const y = mesh.y[c]!;
    const fx = Math.max(0, corner - x, x - (mesh.width - corner));
    const fy = Math.max(0, corner - y, y - (mesh.height - corner));
    const d = corner - Math.sqrt(fx * fx + fy * fy);
    const wander = frame.at(c, frameScale, FRAME_OCTAVES);
    edge[c] = d;
    swell[c] = side * frameWidth(FRAME_WIDTH + FRAME_WANDER * frame.at(c, frameScale, 1));
    coastNoise[c] = FRAME_COAST_KM * coast.at(c, FRAME_COAST_SCALE_KM, 5);
    inside[c] = d - side * frameWidth(FRAME_WIDTH + FRAME_WANDER * wander);
  }

  // Only open ocean connected to the map edge is frame: the known world (everything else) takes
  // its distance to it, which leaves no enclosed pockets and is continuous across the border.
  const open = new Uint8Array(n);
  const stack: number[] = [];
  for (let c = 0; c < n; c++) {
    if (mesh.isMapEdge[c] === 1 && inside[c]! <= 0) {
      open[c] = 1;
      stack.push(c);
    }
  }
  while (stack.length > 0) {
    const c = stack.pop()!;
    for (let k = neighborStart[c]!; k < neighborStart[c + 1]!; k++) {
      const nb = neighborList[k]!;
      if (open[nb] === 0 && inside[nb]! <= 0) {
        open[nb] = 1;
        stack.push(nb);
      }
    }
  }
  const known = new Float64Array(n).fill(Infinity);
  const heap = new MinHeap(neighborList.length + n);
  for (let c = 0; c < n; c++) {
    if (open[c] === 1) continue;
    for (let k = neighborStart[c]!; k < neighborStart[c + 1]!; k++) {
      const nb = neighborList[k]!;
      if (open[nb] === 0) continue;
      // The border crosses this link where the noise border lies, between the two cells.
      const at = (inside[c]! / (inside[c]! - inside[nb]!)) * mesh.distance(c, nb);
      if (at < known[c]!) known[c] = at;
    }
    if (known[c]! < Infinity) heap.push(known[c]!, c);
  }
  while (heap.size > 0) {
    const c = heap.peekValue();
    const d = heap.peekKey();
    heap.pop();
    if (d > known[c]!) continue;
    for (let k = neighborStart[c]!; k < neighborStart[c + 1]!; k++) {
      const nb = neighborList[k]!;
      if (open[nb] === 1) continue;
      const nd = d + mesh.distance(c, nb);
      if (nd < known[nb]!) {
        known[nb] = nd;
        heap.push(nd, nb);
      }
    }
  }
  const inKnown = new Uint8Array(n);
  let area = 0;
  for (let c = 0; c < n; c++) {
    inside[c] = (open[c] === 1 ? inside[c]! : known[c]!) + coastNoise[c]!;
    if (inside[c]! > 0) {
      inKnown[c] = 1;
      area += mesh.area[c]!;
    }
  }
  return { inKnown, area, frame: { inside, edge, swell } };
}
