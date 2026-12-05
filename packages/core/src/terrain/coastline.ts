import type { Mesh } from "../geometry/mesh";
import { MinHeap } from "../util/min-heap";
import type { PlateMap } from "./plates";

/**
 * Self-contained graph passes behind elevation's coasts: which continent a cell of crust belongs
 * to, how far every cell lies from the crust border and from the line between continents, the sea
 * level, small enclosed seas and the distance from the sea. Each reads and returns plain arrays;
 * elevation.ts decides what to do with them.
 */

/** The line between continents is looked for this far from each, km. */
const STRAIT_REACH = 800;
/**
 * Enclosed seas smaller than this, km², are filled to their lowest shore: the coast noise leaves
 * pockmarks and lagoon rings, real inland seas are larger.
 */
const INLAND_SEA_KM2 = 50000;

/**
 * Continental crust inside the known world, labelled by continent (the lowest plate id of its
 * group of adjacent continental plates), -1 elsewhere: the frame cuts the rest. plates.ts keeps
 * different continents from sharing a plate boundary.
 */
export function labelContinents(
  mesh: Mesh,
  plates: PlateMap,
  isContinental: Uint8Array,
  inKnown: Uint8Array,
): Int32Array {
  const n = mesh.cellCount;
  const { plateOf } = plates;
  const { neighborStart, neighborList } = mesh;
  const plateCount = plates.plates.length;
  const parent = new Int32Array(plateCount);
  for (let p = 0; p < plateCount; p++) parent[p] = p;
  const root = (p: number): number => {
    let r = p;
    while (parent[r] !== r) r = parent[r]!;
    return r;
  };
  for (let c = 0; c < n; c++) {
    if (isContinental[c] === 0) continue;
    for (let k = neighborStart[c]!; k < neighborStart[c + 1]!; k++) {
      const nb = neighborList[k]!;
      if (isContinental[nb] === 1) {
        const a = root(plateOf[c]!);
        const b = root(plateOf[nb]!);
        if (a !== b) parent[Math.max(a, b)] = Math.min(a, b);
      }
    }
  }

  const owner = new Int32Array(n).fill(-1);
  for (let c = 0; c < n; c++) {
    if (isContinental[c] === 1 && inKnown[c] === 1) owner[c] = root(plateOf[c]!);
  }
  return owner;
}

/** Distance to the crust border, and the continent whose border is nearest. */
export interface CrustDistance {
  /** Distance to the continental/oceanic border, km (Infinity everywhere if there is none). */
  crust: Float64Array;
  /** Nearest continent per cell; continental cells belong to their own. -1 if there is none. */
  nearest: Int32Array;
  hasBorder: boolean;
}

/** Dijkstra in km from the cells on the border between labelled crust and the rest. */
export function crustDistance(mesh: Mesh, owner: Int32Array): CrustDistance {
  const n = mesh.cellCount;
  const { neighborStart, neighborList } = mesh;
  const heap = new MinHeap(neighborList.length + n);
  const crust = new Float64Array(n).fill(Infinity);
  const nearest = new Int32Array(n).fill(-1);
  const crustDone = new Uint8Array(n);
  for (let c = 0; c < n; c++) {
    for (let k = neighborStart[c]!; k < neighborStart[c + 1]!; k++) {
      const nb = neighborList[k]!;
      if (owner[nb]! >= 0 !== owner[c]! >= 0) {
        const o = owner[c]! >= 0 ? owner[c]! : owner[nb]!;
        if (crust[c] !== 0 || o < nearest[c]!) nearest[c] = o;
        crust[c] = 0;
      }
    }
    if (crust[c] === 0) heap.push(0, c);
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
        nearest[nb] = nearest[c]!;
        heap.push(nd, nb);
      }
    }
  }
  // Continental cells belong to their own continent.
  for (let c = 0; c < n; c++) if (owner[c]! >= 0) nearest[c] = owner[c]!;
  return { crust, nearest, hasBorder };
}

/**
 * Straits: distance to the line halfway between two continents (where the nearest continent
 * changes), out to STRAIT_REACH; Infinity beyond.
 */
export function straitDistance(mesh: Mesh, nearest: Int32Array): Float64Array {
  const n = mesh.cellCount;
  const { neighborStart, neighborList } = mesh;
  const heap = new MinHeap(neighborList.length + n);
  const strait = new Float64Array(n).fill(Infinity);
  for (let c = 0; c < n; c++) {
    if (nearest[c]! < 0) continue;
    for (let k = neighborStart[c]!; k < neighborStart[c + 1]!; k++) {
      const nb = neighborList[k]!;
      if (nearest[nb]! >= 0 && nearest[nb] !== nearest[c]) {
        const half = 0.5 * mesh.distance(c, nb);
        if (half < strait[c]!) strait[c] = half;
      }
    }
    if (strait[c]! < Infinity) heap.push(strait[c]!, c);
  }
  while (heap.size > 0) {
    const c = heap.peekValue();
    const d = heap.peekKey();
    heap.pop();
    if (d > strait[c]!) continue;
    for (let k = neighborStart[c]!; k < neighborStart[c + 1]!; k++) {
      const nb = neighborList[k]!;
      const nd = d + mesh.distance(c, nb);
      if (nd < strait[nb]! && nd <= STRAIT_REACH) {
        strait[nb] = nd;
        heap.push(nd, nb);
      }
    }
  }
  return strait;
}

/** The sea level, and the lowest and highest raw height. */
export interface SeaLevel {
  sea: number;
  lo: number;
  hi: number;
}

/**
 * Sea level: the area-weighted quantile of the raw height that leaves `landArea` (km²) of the
 * map above it.
 */
export function seaLevel(mesh: Mesh, raw: Float64Array, landArea: number): SeaLevel {
  const n = mesh.cellCount;
  const order = new Uint32Array(n);
  let lo = Infinity;
  let hi = -Infinity;
  let totalArea = 0;
  for (let c = 0; c < n; c++) {
    order[c] = c;
    totalArea += mesh.area[c]!;
    if (raw[c]! < lo) lo = raw[c]!;
    if (raw[c]! > hi) hi = raw[c]!;
  }
  order.sort((a, b) => raw[a]! - raw[b]! || a - b);
  const target = totalArea - landArea;
  let acc = 0;
  let sea = raw[order[n - 1]!]!;
  for (let i = 0; i < n; i++) {
    acc += mesh.area[order[i]!]!;
    if (acc >= target) {
      sea = raw[order[i]!]!;
      break;
    }
  }
  return { sea, lo, hi };
}

/**
 * Small enclosed seas (sea cut off from the open ocean, under INLAND_SEA_KM2) become low land at
 * the height of their lowest shore, so coasts have no pockmarks or lagoon rings; larger ones stay
 * as inland seas. Changes `raw` in place.
 */
export function fillSmallSeas(mesh: Mesh, raw: Float64Array, sea: number): void {
  const n = mesh.cellCount;
  const { neighborStart, neighborList } = mesh;
  const reached = new Uint8Array(n);
  const stack: number[] = [];
  for (let c = 0; c < n; c++) {
    if (mesh.isMapEdge[c] === 1 && raw[c]! < sea) {
      reached[c] = 1;
      stack.push(c);
    }
  }
  while (stack.length > 0) {
    const c = stack.pop()!;
    for (let k = neighborStart[c]!; k < neighborStart[c + 1]!; k++) {
      const nb = neighborList[k]!;
      if (reached[nb] === 0 && raw[nb]! < sea) {
        reached[nb] = 1;
        stack.push(nb);
      }
    }
  }
  for (let start = 0; start < n; start++) {
    if (reached[start] === 1 || raw[start]! >= sea) continue;
    const pocket = [start];
    reached[start] = 1;
    let area = 0;
    let shore = Infinity;
    for (let i = 0; i < pocket.length; i++) {
      const c = pocket[i]!;
      area += mesh.area[c]!;
      for (let k = neighborStart[c]!; k < neighborStart[c + 1]!; k++) {
        const nb = neighborList[k]!;
        if (raw[nb]! >= sea) {
          if (raw[nb]! < shore) shore = raw[nb]!;
        } else if (reached[nb] === 0) {
          reached[nb] = 1;
          pocket.push(nb);
        }
      }
    }
    if (area < INLAND_SEA_KM2) for (const c of pocket) raw[c] = shore;
  }
}

/**
 * Distance from the sea over land, km: 0 on the sea cells next to land, growing inland. Infinity
 * on sea cells away from the coast.
 */
export function distanceFromSea(mesh: Mesh, raw: Float64Array, sea: number): Float64Array {
  const n = mesh.cellCount;
  const { neighborStart, neighborList } = mesh;
  const heap = new MinHeap(neighborList.length + n);
  const inland = new Float64Array(n).fill(Infinity);
  for (let c = 0; c < n; c++) {
    if (raw[c]! >= sea) continue;
    for (let k = neighborStart[c]!; k < neighborStart[c + 1]!; k++) {
      if (raw[neighborList[k]!]! >= sea) {
        inland[c] = 0;
        heap.push(0, c);
        break;
      }
    }
  }
  while (heap.size > 0) {
    const c = heap.peekValue();
    const d = heap.peekKey();
    heap.pop();
    if (d > inland[c]!) continue;
    for (let k = neighborStart[c]!; k < neighborStart[c + 1]!; k++) {
      const nb = neighborList[k]!;
      if (raw[nb]! < sea) continue;
      const nd = d + mesh.distance(c, nb);
      if (nd < inland[nb]!) {
        inland[nb] = nd;
        heap.push(nd, nb);
      }
    }
  }
  return inland;
}
