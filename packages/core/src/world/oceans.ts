/** The oceans of a planet: the open sea is one, and is parted in its straits. */
import type { RoundMesh } from "../geometry/mesh";
import { kmToNearest } from "../geometry/nearest";
import { kmApart, surfaceKm2 } from "../geometry/place";
import { MinHeap } from "../util/min-heap";

/** A strait parts two oceans when it is at most this wide, beside the narrower of the two. */
const STRAIT = 0.85;
/** An ocean behind a strait covers at least this share of the planet. */
const SMALLEST = 0.015;
const FEWEST = 3;
const MOST = 6;

/**
 * Which ocean each cell of the open sea belongs to, a number for each; -1 elsewhere. Each has its
 * middle where the sea lies farthest from any continent, and reaches from there as far as the way
 * to the middle leads away from land. So two of them meet where the lands on both sides come
 * closest. One great sea around a single land is parted in the open.
 */
export function divideOcean(
  mesh: RoundMesh,
  isOpen: Uint8Array,
  isContinent: Uint8Array,
): Int32Array {
  const { cellCount, neighborStart, neighborList, area } = mesh;
  const km = kmToNearest(mesh, (c) => isContinent[c] === 1, { isOpen: (c) => isOpen[c] === 1 });
  // The farthest from land comes first.
  const sea: number[] = [];
  for (let c = 0; c < cellCount; c++) if (isOpen[c] === 1) sea.push(c);
  sea.sort((a, b) => km[b]! - km[a]! || a - b);

  const ocean = new Int32Array(cellCount);
  const heap = new MinHeap(cellCount);
  /** Oceans grow from their middles, all at once, over the cells that have none: the cheapest first. */
  const grow = (
    middles: readonly (readonly [id: number, cell: number])[],
    cost: (sum: number, from: number, to: number) => number,
  ): void => {
    for (const [id, c] of middles) {
      ocean[c] = id;
      heap.push(cost(0, c, c), c);
    }
    while (heap.size > 0) {
      const sum = heap.peekKey();
      const c = heap.peekValue();
      heap.pop();
      for (let k = neighborStart[c]!; k < neighborStart[c + 1]!; k++) {
        const nb = neighborList[k]!;
        if (isOpen[nb] !== 1 || ocean[nb] !== -1) continue;
        ocean[nb] = ocean[c]!;
        heap.push(cost(sum, c, nb), nb);
      }
    }
  };
  const sizes = (count: number): Float64Array => {
    const km2 = new Float64Array(count);
    for (const c of sea) km2[ocean[c]!]! += area[c]!;
    return km2;
  };

  // A sea that no water joins to another (its strait is 0) is an ocean of its own, whatever its
  // size. After those come the parts that a strait sets off the most.
  const depth = (b: Basin): number => (b.strait === 0 ? Infinity : km[b.middle]! - b.strait);
  const parts = basins(mesh, sea, km)
    .filter((b) => b.strait <= STRAIT * km[b.middle]!)
    .sort((a, b) => (depth(a) === depth(b) ? a.middle - b.middle : depth(b) - depth(a)))
    .filter((b, i) => b.strait === 0 || i < MOST);
  let km2: Float64Array;
  for (;;) {
    ocean.fill(-1);
    grow(
      parts.map((b, id) => [id, b.middle]),
      (_sum, _from, to) => -km[to]!,
    );
    km2 = sizes(parts.length);
    let least = -1;
    parts.forEach((b, i) => {
      if (b.strait > 0 && (least < 0 || km2[i]! < km2[least]!)) least = i;
    });
    if (least < 0 || km2[least]! >= SMALLEST * surfaceKm2(mesh)) break;
    parts.splice(least, 1);
  }

  for (let count = parts.length; count < FEWEST; count++) {
    // The widest is parted between its middle and what lies farthest from that, off any coast.
    const widest = km2.indexOf(Math.max(...km2));
    const cells = sea.filter((c) => ocean[c] === widest);
    const middle = cells[0]!;
    const off = (c: number): number => Math.min(kmApart(mesh, middle, c), 3 * km[c]!);
    const other = cells.reduce((best, c) => (off(c) > off(best) ? c : best), middle);
    for (const c of cells) ocean[c] = -1;
    grow(
      [
        [widest, middle],
        [count, other],
      ],
      (sum, from, to) => sum + kmApart(mesh, from, to),
    );
    km2 = sizes(count + 1);
  }
  return ocean;
}

/** A wide part of the sea. */
interface Basin {
  /** The cell farthest from land. */
  middle: number;
  /** How far from land the widest strait is that leads to a wider part, km; 0 when none does. */
  strait: number;
}

/** The wide parts of the sea with these cells, the farthest from land first. */
function basins(
  { cellCount, neighborStart, neighborList }: RoundMesh,
  sea: readonly number[],
  km: ArrayLike<number>,
): Basin[] {
  const found: Basin[] = [];
  const joined: number[] = [];
  const whole = (basin: number): number => {
    let b = basin;
    while (joined[b] !== b) b = joined[b] = joined[joined[b]!]!;
    return b;
  };
  const basinOf = new Int32Array(cellCount).fill(-1);
  for (const c of sea) {
    let own = -1;
    for (let k = neighborStart[c]!; k < neighborStart[c + 1]!; k++) {
      const nb = neighborList[k]!;
      if (basinOf[nb] === -1) continue;
      const other = whole(basinOf[nb]!);
      if (own !== -1 && own !== other) {
        // Two parts meet here. The later one is the narrower.
        const narrower = Math.max(own, other);
        found[narrower]!.strait = km[c]!;
        joined[narrower] = Math.min(own, other);
      }
      own = own === -1 ? other : Math.min(own, other);
    }
    if (own === -1) {
      own = found.length;
      found.push({ middle: c, strait: 0 });
      joined.push(own);
    }
    basinOf[c] = own;
  }
  return found;
}
