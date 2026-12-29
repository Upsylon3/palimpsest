import { dcos, dsin } from "../math/dmath";
import type { Prng } from "../rng/prng";
import Delaunator from "../vendor/delaunator";
import { arcKm } from "./arc";
import type { RoundMesh, RoundMeshData } from "./mesh";
import type { Place } from "./place";

export const EARTH_RADIUS_KM = 6371;

/** The angle that spreads the points of a spiral evenly, radians. */
const GOLDEN_ANGLE = 2.399963229728653;
const TURN = 6.283185307179586;
const HEX = Math.sqrt(3) / 2;
/** How far a site is shaken from its place on the spiral, in cells. */
const JITTER = 0.3;

/** What a round map is made from: all else follows from where its cells lie. */
export type RoundSites = Pick<RoundMeshData, "radius" | "spaceX" | "spaceY" | "spaceZ">;

/** Cells about `spacing` km apart, everywhere. */
export function createRoundMesh(o: { radius: number; spacing: number }, rng: Prng): RoundMesh {
  return createGradedMesh(o.radius, [o.spacing], () => 0, rng);
}

/**
 * Cells as wide as each place asks for: `spacings[levelOf(place)]` km. The coarsest comes last,
 * because the map is unfolded from its last cell and wants few of them close to that.
 */
export function createGradedMesh(
  radius: number,
  spacings: readonly number[],
  levelOf: (p: Place) => number,
  rng: Prng,
): RoundMesh {
  if (!(Number.isFinite(radius) && radius > 0)) throw new RangeError(`Invalid radius: ${radius}`);
  const parts = spacings.map((spacing, level) => {
    if (!(spacing > 0 && spacing < radius)) throw new RangeError(`Invalid spacing: ${spacing}`);
    return spiral(radius, spacing, rng, (p) => levelOf(p) === level);
  });
  const joined = (axis: 0 | 1 | 2): Float64Array => {
    const all = new Float64Array(parts.reduce((sum, p) => sum + p[axis].length, 0));
    let at = 0;
    for (const p of parts) {
      all.set(p[axis], at);
      at += p[axis].length;
    }
    return all;
  };
  return roundMeshOf({ radius, spaceX: joined(0), spaceY: joined(1), spaceZ: joined(2) });
}

/** The points of a spiral from pole to pole, about `spacing` km apart and shaken, where `keep` holds. */
function spiral(
  radius: number,
  spacing: number,
  rng: Prng,
  keep: (p: Place) => boolean,
): [Float64Array, Float64Array, Float64Array] {
  const n = Math.round((2 * TURN * radius * radius) / (HEX * spacing * spacing));
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  const z = new Float64Array(n);
  const shake = (JITTER * spacing) / radius;
  let count = 0;
  for (let i = 0; i < n; i++) {
    const up = 1 - (2 * i + 1) / n;
    const out = Math.sqrt(1 - up * up);
    const angle = (i * GOLDEN_ANGLE) % TURN;
    const c = dcos(angle);
    const s = dsin(angle);
    // East of this point is (-s, c, 0), north of it (-up c, -up s, out).
    const east = rng.range(-shake, shake);
    const north = rng.range(-shake, shake);
    const px = out * c - east * s - north * up * c;
    const py = out * s + east * c - north * up * s;
    const pz = up + north * out;
    const k = radius / Math.sqrt(px * px + py * py + pz * pz);
    const p = { x: px * k, y: py * k, z: pz * k };
    if (!keep(p)) continue;
    x[count] = p.x;
    y[count] = p.y;
    z[count] = p.z;
    count++;
  }
  return count === n ? [x, y, z] : [x.slice(0, count), y.slice(0, count), z.slice(0, count)];
}

/** Everything but the sites, worked out from them: a kept planet holds only its sites. */
export function roundMeshOf(sites: RoundSites): RoundMesh {
  const { radius, spaceX, spaceY, spaceZ } = sites;
  const { ends, twins } = triangles(sites);
  const n = spaceX.length;

  const corners = ends.length / 3;
  const cornerX = new Float32Array(corners);
  const cornerY = new Float32Array(corners);
  const cornerZ = new Float32Array(corners);
  for (let t = 0; t < corners; t++) {
    // The point as far from all three cells: straight out from the middle of their plane.
    const a = ends[3 * t]!;
    const b = ends[3 * t + 1]!;
    const c = ends[3 * t + 2]!;
    const ex = spaceX[b]! - spaceX[a]!;
    const ey = spaceY[b]! - spaceY[a]!;
    const ez = spaceZ[b]! - spaceZ[a]!;
    const fx = spaceX[c]! - spaceX[a]!;
    const fy = spaceY[c]! - spaceY[a]!;
    const fz = spaceZ[c]! - spaceZ[a]!;
    const nx = ey * fz - ez * fy;
    const ny = ez * fx - ex * fz;
    const nz = ex * fy - ey * fx;
    const k = radius / Math.sqrt(nx * nx + ny * ny + nz * nz);
    cornerX[t] = nx * k;
    cornerY[t] = ny * k;
    cornerZ[t] = nz * k;
  }

  const leaves = new Int32Array(n).fill(-1);
  for (let e = 0; e < ends.length; e++) if (leaves[ends[e]!] === -1) leaves[ends[e]!] = e;
  const neighborStart = new Int32Array(n + 1);
  const neighborList = new Int32Array(ends.length);
  const corner = new Int32Array(ends.length);
  const area = new Float64Array(n);
  let m = 0;
  for (let i = 0; i < n; i++) {
    const from = m;
    const first = leaves[i]!;
    if (first < 0) throw new Error(`Cell ${i} of a round map has no neighbours`);
    let e = first;
    do {
      neighborList[m] = ends[nextEdge(e)]!;
      corner[m] = (e / 3) | 0;
      m++;
      e = twins[lastEdge(e)]!;
    } while (e !== first);
    neighborStart[i + 1] = m;
    for (let k = from; k < m; k++) {
      const p = corner[k]!;
      const q = corner[k + 1 === m ? from : k + 1]!;
      const ex = cornerX[p]! - spaceX[i]!;
      const ey = cornerY[p]! - spaceY[i]!;
      const ez = cornerZ[p]! - spaceZ[i]!;
      const fx = cornerX[q]! - spaceX[i]!;
      const fy = cornerY[q]! - spaceY[i]!;
      const fz = cornerZ[q]! - spaceZ[i]!;
      const cx = ey * fz - ez * fy;
      const cy = ez * fx - ex * fz;
      const cz = ex * fy - ey * fx;
      area[i] = area[i]! + Math.sqrt(cx * cx + cy * cy + cz * cz) / 2;
    }
  }
  return roundMeshFromData({
    kind: "round",
    radius,
    cellCount: n,
    spaceX,
    spaceY,
    spaceZ,
    area,
    neighborStart,
    neighborList,
    corner,
    cornerX,
    cornerY,
    cornerZ,
  });
}

const nextEdge = (e: number): number => (e % 3 === 2 ? e - 2 : e + 1);
const lastEdge = (e: number): number => (e % 3 === 0 ? e + 2 : e - 1);

/**
 * The triangles between neighbouring cells, counter-clockwise seen from outside: where each of
 * their edges starts, and for each edge the one that runs along it the other way.
 */
function triangles({ radius, spaceX, spaceY, spaceZ }: RoundSites): {
  ends: Uint32Array;
  twins: Int32Array;
} {
  const n = spaceX.length;
  if (n < 4) throw new RangeError(`A round map needs at least 4 cells, got ${n}`);
  // Seen from the last cell on a plane, circles stay circles: the triangles of the plane are those
  // of the sphere. Two directions span that plane, (a) and (b).
  const pole = n - 1;
  const px = spaceX[pole]! / radius;
  const py = spaceY[pole]! / radius;
  const pz = spaceZ[pole]! / radius;
  const isAlongX = Math.abs(px) >= 0.9;
  const lean = isAlongX ? py : px;
  let ax = (isAlongX ? 0 : 1) - lean * px;
  let ay = (isAlongX ? 1 : 0) - lean * py;
  let az = -lean * pz;
  const k = 1 / Math.sqrt(ax * ax + ay * ay + az * az);
  ax *= k;
  ay *= k;
  az *= k;
  const bx = py * az - pz * ay;
  const by = pz * ax - px * az;
  const bz = px * ay - py * ax;
  const flat = new Float64Array(2 * pole);
  for (let i = 0; i < pole; i++) {
    const x = spaceX[i]! / radius;
    const y = spaceY[i]! / radius;
    const z = spaceZ[i]! / radius;
    const spread = 1 / (1 - (x * px + y * py + z * pz));
    flat[2 * i] = (x * ax + y * ay + z * az) * spread;
    flat[2 * i + 1] = (x * bx + y * by + z * bz) * spread;
  }
  const inPlane = new Delaunator(flat);

  // What lies open around them all closes over the last cell.
  const inner = inPlane.triangles.length;
  const rim: number[] = [];
  for (let e = 0; e < inner; e++) if (inPlane.halfedges[e] === -1) rim.push(e);
  const ends = new Uint32Array(inner + 3 * rim.length);
  const twins = new Int32Array(ends.length);
  ends.set(inPlane.triangles);
  twins.set(inPlane.halfedges);
  const startingAt = new Map<number, number>();
  rim.forEach((e, i) => startingAt.set(ends[e]!, inner + 3 * i));
  rim.forEach((e, i) => {
    const t = inner + 3 * i;
    const to = ends[nextEdge(e)]!;
    ends.set([to, ends[e]!, pole], t);
    twins[t] = e;
    twins[e] = t;
    // From the last cell to `to` this triangle meets the one of the rim's edge that starts there.
    const beside = startingAt.get(to)! + 1;
    twins[t + 2] = beside;
    twins[beside] = t + 2;
  });
  return { ends, twins };
}

/** The methods for the data of a round map, say after it crossed a worker boundary. */
export function roundMeshFromData(d: RoundMeshData): RoundMesh {
  const { radius, spaceX, spaceY, spaceZ, neighborStart, neighborList, cellCount } = d;
  // Where the walk to the nearest cell sets out: a cell for each box of some height and direction.
  const rows = Math.max(8, Math.floor(Math.sqrt(cellCount / 16)));
  const columns = 2 * rows;
  const boxOf = (x: number, y: number, z: number): number => {
    const size = Math.sqrt(x * x + y * y + z * z);
    const row = Math.min(rows - 1, Math.floor(((z / size + 1) / 2) * rows));
    // Goes round once from 0 to 4 as an angle does, though not as evenly.
    const across = x / (Math.abs(x) + Math.abs(y) || 1);
    const turn = y >= 0 ? 1 - across : 3 + across;
    return row * columns + Math.min(columns - 1, Math.floor((turn / 4) * columns));
  };
  let starts: Int32Array | undefined;
  const makeStarts = (): Int32Array => {
    const made = new Int32Array(rows * columns).fill(-1);
    for (let c = 0; c < cellCount; c++) made[boxOf(spaceX[c]!, spaceY[c]!, spaceZ[c]!)] = c;
    let last = 0;
    for (let b = 0; b < made.length; b++) {
      if (made[b]! < 0) made[b] = last;
      else last = made[b]!;
    }
    return made;
  };
  return {
    ...d,
    distance(a, b) {
      const dx = spaceX[a]! - spaceX[b]!;
      const dy = spaceY[a]! - spaceY[b]!;
      const dz = spaceZ[a]! - spaceZ[b]!;
      return arcKm(Math.sqrt(dx * dx + dy * dy + dz * dz), radius);
    },
    cellAt({ x, y, z }, hint = -1) {
      let c = hint >= 0 ? hint : (starts ??= makeStarts())[boxOf(x, y, z)]!;
      // Whoever always steps to a nearer neighbour ends at the nearest cell of all.
      let near = spaceX[c]! * x + spaceY[c]! * y + spaceZ[c]! * z;
      for (;;) {
        let to = -1;
        for (let k = neighborStart[c]!; k < neighborStart[c + 1]!; k++) {
          const q = neighborList[k]!;
          const nearer = spaceX[q]! * x + spaceY[q]! * y + spaceZ[q]! * z;
          if (nearer > near) {
            near = nearer;
            to = q;
          }
        }
        if (to < 0) return c;
        c = to;
      }
    },
  };
}

/** The plain data of a round map, without its methods. The arrays are shared, not copied. */
export function roundMeshToData(m: RoundMeshData): RoundMeshData {
  return {
    kind: m.kind,
    radius: m.radius,
    cellCount: m.cellCount,
    spaceX: m.spaceX,
    spaceY: m.spaceY,
    spaceZ: m.spaceZ,
    area: m.area,
    neighborStart: m.neighborStart,
    neighborList: m.neighborList,
    corner: m.corner,
    cornerX: m.cornerX,
    cornerY: m.cornerY,
    cornerZ: m.cornerZ,
  };
}
