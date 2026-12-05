/*
 * Vendored from delaunator 5.1.0 (https://github.com/mapbox/delaunator),
 * ported to TypeScript and trimmed to the Float64Array constructor.
 * The only change in behaviour-relevant code: `Math.pow(2, -52)` (banned in
 * packages/core/src, see ARCHITECTURE.md) is written as its exact value.
 *
 * ISC License
 *
 * Copyright (c) 2026, Mapbox
 *
 * Permission to use, copy, modify, and/or distribute this software for any purpose
 * with or without fee is hereby granted, provided that the above copyright notice
 * and this permission notice appear in all copies.
 *
 * THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
 * REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND
 * FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
 * INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS
 * OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER
 * TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF
 * THIS SOFTWARE.
 */
import { orient2d } from "robust-predicates";

const EPSILON = 2.220446049250313e-16; // 2^-52, exactly
const EDGE_STACK = new Uint32Array(512);

/** Delaunay triangulation of `[x0, y0, x1, y1, ...]`. Duplicate points are skipped. */
export default class Delaunator {
  readonly coords: Float64Array;
  /** Indices of the convex hull points, counter-clockwise. */
  hull: Uint32Array;
  /** Triangle vertex indices; each group of three is a counter-clockwise triangle. */
  triangles: Uint32Array;
  /** Twin half-edge of each half-edge, or -1 on the convex hull. */
  halfedges: Int32Array;

  private readonly _triangles: Uint32Array;
  private readonly _halfedges: Int32Array;
  private readonly _hashSize: number;
  private readonly _hullPrev: Uint32Array;
  private readonly _hullNext: Uint32Array;
  private readonly _hullTri: Uint32Array;
  private readonly _hullHash: Int32Array;
  private readonly _ids: Uint32Array;
  private readonly _dists: Float64Array;
  private trianglesLen = 0;
  private _cx = 0;
  private _cy = 0;
  private _hullStart = 0;

  constructor(coords: Float64Array) {
    const n = coords.length >> 1;
    this.coords = coords;

    const maxTriangles = Math.max(2 * n - 5, 0);
    this._triangles = new Uint32Array(maxTriangles * 3);
    this._halfedges = new Int32Array(maxTriangles * 3);

    this._hashSize = Math.ceil(Math.sqrt(n));
    this._hullPrev = new Uint32Array(n);
    this._hullNext = new Uint32Array(n);
    this._hullTri = new Uint32Array(n);
    this._hullHash = new Int32Array(this._hashSize);

    this._ids = new Uint32Array(n);
    this._dists = new Float64Array(n);

    this.hull = this._triangles;
    this.triangles = this._triangles;
    this.halfedges = this._halfedges;

    this.update();
  }

  private update(): void {
    const { coords, _hullPrev: hullPrev, _hullNext: hullNext, _hullTri: hullTri } = this;
    const hullHash = this._hullHash;
    const n = coords.length >> 1;
    const at = (k: number): number => coords[k]!;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (let i = 0; i < n; i++) {
      const x = at(2 * i);
      const y = at(2 * i + 1);
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      this._ids[i] = i;
    }
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;

    let i0 = 0;
    let i1 = 0;
    let i2 = 0;

    // pick a seed point close to the center
    for (let i = 0, minDist = Infinity; i < n; i++) {
      const d = dist(cx, cy, at(2 * i), at(2 * i + 1));
      if (d < minDist) {
        i0 = i;
        minDist = d;
      }
    }
    const i0x = at(2 * i0);
    const i0y = at(2 * i0 + 1);

    // find the point closest to the seed
    for (let i = 0, minDist = Infinity; i < n; i++) {
      if (i === i0) continue;
      const d = dist(i0x, i0y, at(2 * i), at(2 * i + 1));
      if (d < minDist && d > 0) {
        i1 = i;
        minDist = d;
      }
    }
    let i1x = at(2 * i1);
    let i1y = at(2 * i1 + 1);

    let minRadius = Infinity;

    // find the third point which forms the smallest circumcircle with the first two
    for (let i = 0; i < n; i++) {
      if (i === i0 || i === i1) continue;
      const r = circumradius(i0x, i0y, i1x, i1y, at(2 * i), at(2 * i + 1));
      if (r < minRadius) {
        i2 = i;
        minRadius = r;
      }
    }
    let i2x = at(2 * i2);
    let i2y = at(2 * i2 + 1);

    if (minRadius === Infinity) {
      // collinear points: order by dx (or dy if all x are identical) and return them as the hull
      for (let i = 0; i < n; i++) {
        this._dists[i] = at(2 * i) - at(0) || at(2 * i + 1) - at(1);
      }
      quicksort(this._ids, this._dists, 0, n - 1);
      const hull = new Uint32Array(n);
      let j = 0;
      for (let i = 0, d0 = -Infinity; i < n; i++) {
        const id = this._ids[i]!;
        const d = this._dists[id]!;
        if (d > d0) {
          hull[j++] = id;
          d0 = d;
        }
      }
      this.hull = hull.subarray(0, j);
      this.triangles = new Uint32Array(0);
      this.halfedges = new Int32Array(0);
      return;
    }

    // swap the order of the seed points for counter-clockwise orientation
    if (orient2d(i0x, i0y, i1x, i1y, i2x, i2y) < 0) {
      const i = i1;
      const x = i1x;
      const y = i1y;
      i1 = i2;
      i1x = i2x;
      i1y = i2y;
      i2 = i;
      i2x = x;
      i2y = y;
    }

    const center = circumcenter(i0x, i0y, i1x, i1y, i2x, i2y);
    this._cx = center.x;
    this._cy = center.y;

    for (let i = 0; i < n; i++) {
      this._dists[i] = dist(at(2 * i), at(2 * i + 1), center.x, center.y);
    }

    // sort the points by distance from the seed triangle circumcenter
    quicksort(this._ids, this._dists, 0, n - 1);

    // set up the seed triangle as the starting hull
    this._hullStart = i0;
    let hullSize = 3;

    hullNext[i0] = hullPrev[i2] = i1;
    hullNext[i1] = hullPrev[i0] = i2;
    hullNext[i2] = hullPrev[i1] = i0;

    hullTri[i0] = 0;
    hullTri[i1] = 1;
    hullTri[i2] = 2;

    hullHash.fill(-1);
    hullHash[this._hashKey(i0x, i0y)] = i0;
    hullHash[this._hashKey(i1x, i1y)] = i1;
    hullHash[this._hashKey(i2x, i2y)] = i2;

    this.trianglesLen = 0;
    this._addTriangle(i0, i1, i2, -1, -1, -1);

    for (let k = 0, xp = 0, yp = 0; k < this._ids.length; k++) {
      const i = this._ids[k]!;
      const x = at(2 * i);
      const y = at(2 * i + 1);

      // skip near-duplicate points
      if (k > 0 && Math.abs(x - xp) <= EPSILON && Math.abs(y - yp) <= EPSILON) continue;
      xp = x;
      yp = y;

      // skip seed triangle points
      if (i === i0 || i === i1 || i === i2) continue;

      // find a visible edge on the convex hull using edge hash
      let start = 0;
      for (let j = 0, key = this._hashKey(x, y); j < this._hashSize; j++) {
        start = hullHash[(key + j) % this._hashSize]!;
        if (start !== -1 && start !== hullNext[start]) break;
      }

      start = hullPrev[start]!;
      let e = start;
      let q = hullNext[e]!;
      while (orient2d(x, y, at(2 * e), at(2 * e + 1), at(2 * q), at(2 * q + 1)) >= 0) {
        e = q;
        if (e === start) {
          e = -1;
          break;
        }
        q = hullNext[e]!;
      }
      if (e === -1) continue; // likely a near-duplicate point; skip it

      // add the first triangle from the point
      let t = this._addTriangle(e, i, hullNext[e]!, -1, -1, hullTri[e]!);

      // recursively flip triangles from the point until they satisfy the Delaunay condition
      hullTri[i] = this._legalize(t + 2);
      hullTri[e] = t; // keep track of boundary triangles on the hull
      hullSize++;

      // walk forward through the hull, adding more triangles and flipping recursively
      let nx = hullNext[e]!;
      q = hullNext[nx]!;
      while (orient2d(x, y, at(2 * nx), at(2 * nx + 1), at(2 * q), at(2 * q + 1)) < 0) {
        t = this._addTriangle(nx, i, q, hullTri[i]!, -1, hullTri[nx]!);
        hullTri[i] = this._legalize(t + 2);
        hullNext[nx] = nx; // mark as removed
        hullSize--;
        nx = q;
        q = hullNext[nx]!;
      }

      // walk backward from the other side, adding more triangles and flipping
      if (e === start) {
        q = hullPrev[e]!;
        while (orient2d(x, y, at(2 * q), at(2 * q + 1), at(2 * e), at(2 * e + 1)) < 0) {
          t = this._addTriangle(q, i, e, -1, hullTri[e]!, hullTri[q]!);
          this._legalize(t + 2);
          hullTri[q] = t;
          hullNext[e] = e; // mark as removed
          hullSize--;
          e = q;
          q = hullPrev[e]!;
        }
      }

      // update the hull indices
      this._hullStart = hullPrev[i] = e;
      hullNext[e] = hullPrev[nx] = i;
      hullNext[i] = nx;

      // save the two new edges in the hash table
      hullHash[this._hashKey(x, y)] = i;
      hullHash[this._hashKey(at(2 * e), at(2 * e + 1))] = e;
    }

    this.hull = new Uint32Array(hullSize);
    for (let i = 0, e = this._hullStart; i < hullSize; i++) {
      this.hull[i] = e;
      e = hullNext[e]!;
    }

    // trim typed triangle mesh arrays
    this.triangles = this._triangles.subarray(0, this.trianglesLen);
    this.halfedges = this._halfedges.subarray(0, this.trianglesLen);
  }

  private _hashKey(x: number, y: number): number {
    return Math.floor(pseudoAngle(x - this._cx, y - this._cy) * this._hashSize) % this._hashSize;
  }

  /** Flip an edge in a pair of triangles if it doesn't satisfy the Delaunay condition. */
  private _legalize(start: number): number {
    const { _triangles: triangles, _halfedges: halfedges, coords } = this;
    const at = (k: number): number => coords[k]!;

    let a = start;
    let i = 0;
    let ar: number;

    // recursion eliminated with a fixed-size stack
    for (;;) {
      const b = halfedges[a]!;

      const a0 = a - (a % 3);
      ar = a0 + ((a + 2) % 3);

      if (b === -1) {
        // convex hull edge
        if (i === 0) break;
        a = EDGE_STACK[--i]!;
        continue;
      }

      const b0 = b - (b % 3);
      const al = a0 + ((a + 1) % 3);
      const bl = b0 + ((b + 2) % 3);

      const p0 = triangles[ar]!;
      const pr = triangles[a]!;
      const pl = triangles[al]!;
      const p1 = triangles[bl]!;

      const illegal = inCircle(
        at(2 * p0),
        at(2 * p0 + 1),
        at(2 * pr),
        at(2 * pr + 1),
        at(2 * pl),
        at(2 * pl + 1),
        at(2 * p1),
        at(2 * p1 + 1),
      );

      if (illegal) {
        triangles[a] = p1;
        triangles[b] = p0;

        const hbl = halfedges[bl]!;

        // edge swapped on the other side of the hull (rare); fix the half-edge reference
        if (hbl === -1) {
          let e = this._hullStart;
          do {
            if (this._hullTri[e] === bl) {
              this._hullTri[e] = a;
              break;
            }
            e = this._hullPrev[e]!;
          } while (e !== this._hullStart);
        }
        this._link(a, hbl);
        this._link(b, halfedges[ar]!);
        this._link(ar, bl);

        const br = b0 + ((b + 1) % 3);

        // don't worry about hitting the cap: it can only happen on extremely degenerate input
        if (i < EDGE_STACK.length) {
          EDGE_STACK[i++] = br;
        }
      } else {
        if (i === 0) break;
        a = EDGE_STACK[--i]!;
      }
    }

    return ar;
  }

  private _link(a: number, b: number): void {
    this._halfedges[a] = b;
    if (b !== -1) this._halfedges[b] = a;
  }

  private _addTriangle(
    i0: number,
    i1: number,
    i2: number,
    a: number,
    b: number,
    c: number,
  ): number {
    const t = this.trianglesLen;

    this._triangles[t] = i0;
    this._triangles[t + 1] = i1;
    this._triangles[t + 2] = i2;

    this._link(t, a);
    this._link(t + 1, b);
    this._link(t + 2, c);

    this.trianglesLen += 3;

    return t;
  }
}

/** Monotonically increases with real angle, but doesn't need trigonometry. */
function pseudoAngle(dx: number, dy: number): number {
  const p = dx / (Math.abs(dx) + Math.abs(dy));
  return (dy > 0 ? 3 - p : 1 + p) / 4; // [0..1]
}

function dist(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

function inCircle(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  px: number,
  py: number,
): boolean {
  const dx = ax - px;
  const dy = ay - py;
  const ex = bx - px;
  const ey = by - py;
  const fx = cx - px;
  const fy = cy - py;

  const ap = dx * dx + dy * dy;
  const bp = ex * ex + ey * ey;
  const cp = fx * fx + fy * fy;

  return dx * (ey * cp - bp * fy) - dy * (ex * cp - bp * fx) + ap * (ex * fy - ey * fx) < 0;
}

function circumradius(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const ex = cx - ax;
  const ey = cy - ay;

  const bl = dx * dx + dy * dy;
  const cl = ex * ex + ey * ey;
  const d = 0.5 / (dx * ey - dy * ex);

  const x = (ey * bl - dy * cl) * d;
  const y = (dx * cl - ex * bl) * d;

  return x * x + y * y;
}

function circumcenter(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
): { x: number; y: number } {
  const dx = bx - ax;
  const dy = by - ay;
  const ex = cx - ax;
  const ey = cy - ay;

  const bl = dx * dx + dy * dy;
  const cl = ex * ex + ey * ey;
  const d = 0.5 / (dx * ey - dy * ex);

  const x = ax + (ey * bl - dy * cl) * d;
  const y = ay + (dx * cl - ex * bl) * d;

  return { x, y };
}

function quicksort(ids: Uint32Array, dists: Float64Array, left: number, right: number): void {
  const d = (k: number): number => dists[ids[k]!]!;
  if (right - left <= 20) {
    for (let i = left + 1; i <= right; i++) {
      const temp = ids[i]!;
      const tempDist = dists[temp]!;
      let j = i - 1;
      while (j >= left && d(j) > tempDist) ids[j + 1] = ids[j--]!;
      ids[j + 1] = temp;
    }
  } else {
    const median = (left + right) >> 1;
    let i = left + 1;
    let j = right;
    swap(ids, median, i);
    if (d(left) > d(right)) swap(ids, left, right);
    if (d(i) > d(right)) swap(ids, i, right);
    if (d(left) > d(i)) swap(ids, left, i);

    const temp = ids[i]!;
    const tempDist = dists[temp]!;
    for (;;) {
      do i++;
      while (d(i) < tempDist);
      do j--;
      while (d(j) > tempDist);
      if (j < i) break;
      swap(ids, i, j);
    }
    ids[left + 1] = ids[j]!;
    ids[j] = temp;

    if (right - i + 1 >= j - left) {
      quicksort(ids, dists, i, right);
      quicksort(ids, dists, left, j - 1);
    } else {
      quicksort(ids, dists, left, j - 1);
      quicksort(ids, dists, i, right);
    }
  }
}

function swap(arr: Uint32Array, i: number, j: number): void {
  const tmp = arr[i]!;
  arr[i] = arr[j]!;
  arr[j] = tmp;
}
