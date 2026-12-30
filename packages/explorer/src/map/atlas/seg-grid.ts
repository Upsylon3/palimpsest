/**
 * A uniform grid over line segments, for the glyph placement: does one lie near a point, and does
 * a short segment cross one. Km throughout.
 */
export class SegmentGrid {
  private readonly nx: number;
  private readonly ny: number;
  private readonly buckets: Array<number[] | undefined>;
  private readonly seg: number[] = []; // ax, ay, bx, by per segment
  /** Chebyshev distance in buckets to the nearest occupied bucket, built on first use. */
  private reach: Uint16Array | null = null;

  constructor(
    private readonly cell: number,
    width: number,
    height: number,
  ) {
    this.nx = Math.max(1, Math.ceil(width / cell) + 1);
    this.ny = Math.max(1, Math.ceil(height / cell) + 1);
    this.buckets = new Array<number[] | undefined>(this.nx * this.ny);
  }

  private bx(x: number): number {
    return Math.max(0, Math.min(this.nx - 1, Math.floor(x / this.cell)));
  }
  private by(y: number): number {
    return Math.max(0, Math.min(this.ny - 1, Math.floor(y / this.cell)));
  }

  /** Adds the segments of an x,y polyline; a closed one of a single point is that point. */
  addPolyline(points: Float64Array, closed: boolean): void {
    const n = points.length / 2;
    const count = closed ? n : n - 1;
    for (let i = 0; i < count; i++) {
      const j = (i + 1) % n;
      this.addSegment(points[2 * i]!, points[2 * i + 1]!, points[2 * j]!, points[2 * j + 1]!);
    }
  }

  private addSegment(ax: number, ay: number, bx: number, by: number): void {
    const id = this.seg.length / 4;
    this.seg.push(ax, ay, bx, by);
    // Walk the buckets of the segment's bounding box that the segment actually meets.
    const x0 = this.bx(Math.min(ax, bx));
    const x1 = this.bx(Math.max(ax, bx));
    const y0 = this.by(Math.min(ay, by));
    const y1 = this.by(Math.max(ay, by));
    for (let gy = y0; gy <= y1; gy++) {
      for (let gx = x0; gx <= x1; gx++) {
        if (x1 > x0 && y1 > y0 && !this.segmentMeetsBucket(ax, ay, bx, by, gx, gy)) continue;
        const k = gy * this.nx + gx;
        const list = this.buckets[k];
        if (list === undefined) this.buckets[k] = [id];
        else list.push(id);
      }
    }
    this.reach = null;
  }

  private segmentMeetsBucket(
    ax: number,
    ay: number,
    bx: number,
    by: number,
    gx: number,
    gy: number,
  ): boolean {
    const c = this.cell;
    const minX = gx * c;
    const minY = gy * c;
    // Slab test of the segment against the bucket's square (ends of the grid are open).
    let t0 = 0;
    let t1 = 1;
    const dx = bx - ax;
    const dy = by - ay;
    const lo = [gx === 0 ? -Infinity : minX, gy === 0 ? -Infinity : minY];
    const hi = [gx === this.nx - 1 ? Infinity : minX + c, gy === this.ny - 1 ? Infinity : minY + c];
    const p = [ax, ay];
    const d = [dx, dy];
    for (let k = 0; k < 2; k++) {
      if (d[k] === 0) {
        if (p[k]! < lo[k]! || p[k]! > hi[k]!) return false;
      } else {
        let ta = (lo[k]! - p[k]!) / d[k]!;
        let tb = (hi[k]! - p[k]!) / d[k]!;
        if (ta > tb) [ta, tb] = [tb, ta];
        t0 = Math.max(t0, ta);
        t1 = Math.min(t1, tb);
        if (t0 > t1) return false;
      }
    }
    return true;
  }

  /** The square of the distance: enough to compare, and `Math.hypot` is slow. */
  private squareToSegment(id: number, x: number, y: number): number {
    const ax = this.seg[4 * id]!;
    const ay = this.seg[4 * id + 1]!;
    const dx = this.seg[4 * id + 2]! - ax;
    const dy = this.seg[4 * id + 3]! - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2));
    const ex = ax + t * dx - x;
    const ey = ay + t * dy - y;
    return ex * ex + ey * ey;
  }

  /** How far a coordinate is from a bucket's row or column, of `n`; those at the ends are open. */
  private gapTo(v: number, bucket: number, n: number): number {
    const { cell } = this;
    if (bucket > 0 && v < bucket * cell) return bucket * cell - v;
    if (bucket < n - 1 && v > (bucket + 1) * cell) return v - (bucket + 1) * cell;
    return 0;
  }

  /** Whether a segment lies less than `km` from the point. */
  isNear(x: number, y: number, km: number): boolean {
    const { cell, nx, ny } = this;
    const gx = this.bx(x);
    const gy = this.by(y);
    const reach = (this.reach ??= this.buildReach());
    // The buckets nearer than `reach` are empty; one in ring r is at least (r - 1) buckets away.
    for (let r = reach[gy * nx + gx]!; (r - 1) * cell < km; r++) {
      for (let yy = Math.max(0, gy - r); yy <= Math.min(ny - 1, gy + r); yy++) {
        const dy = this.gapTo(y, yy, ny);
        const isWhole = r === 0 || yy === gy - r || yy === gy + r;
        for (let xx = gx - r; xx <= gx + r; xx += isWhole ? 1 : 2 * r) {
          const bucket = xx < 0 || xx >= nx ? undefined : this.buckets[yy * nx + xx];
          if (bucket === undefined) continue;
          const dx = this.gapTo(x, xx, nx);
          if (dx * dx + dy * dy > km * km) continue;
          for (const id of bucket) if (Math.sqrt(this.squareToSegment(id, x, y)) < km) return true;
        }
      }
    }
    return false;
  }

  /** Whether the segment A-B crosses a stored segment. */
  crosses(ax: number, ay: number, bx: number, by: number): boolean {
    const x0 = this.bx(Math.min(ax, bx));
    const x1 = this.bx(Math.max(ax, bx));
    const y0 = this.by(Math.min(ay, by));
    const y1 = this.by(Math.max(ay, by));
    const rx = bx - ax;
    const ry = by - ay;
    for (let gy = y0; gy <= y1; gy++) {
      for (let gx = x0; gx <= x1; gx++) {
        for (const id of this.buckets[gy * this.nx + gx] ?? []) {
          const cx = this.seg[4 * id]!;
          const cy = this.seg[4 * id + 1]!;
          const sx = this.seg[4 * id + 2]! - cx;
          const sy = this.seg[4 * id + 3]! - cy;
          const den = rx * sy - ry * sx;
          if (den === 0) continue;
          const t = ((cx - ax) * sy - (cy - ay) * sx) / den;
          const u = ((cx - ax) * ry - (cy - ay) * rx) / den;
          if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return true;
        }
      }
    }
    return false;
  }

  /** Two-pass Chebyshev distance transform from the occupied buckets. */
  private buildReach(): Uint16Array {
    const { nx, ny } = this;
    const INF = 65535;
    const d = new Uint16Array(nx * ny);
    for (let i = 0; i < d.length; i++) d[i] = this.buckets[i] === undefined ? INF : 0;
    const at = (x: number, y: number): number =>
      x < 0 || y < 0 || x >= nx || y >= ny ? INF : d[y * nx + x]!;
    for (let y = 0; y < ny; y++) {
      for (let x = 0; x < nx; x++) {
        const m = Math.min(at(x - 1, y), at(x - 1, y - 1), at(x, y - 1), at(x + 1, y - 1));
        if (m + 1 < d[y * nx + x]!) d[y * nx + x] = m + 1;
      }
    }
    for (let y = ny - 1; y >= 0; y--) {
      for (let x = nx - 1; x >= 0; x--) {
        const m = Math.min(at(x + 1, y), at(x + 1, y + 1), at(x, y + 1), at(x - 1, y + 1));
        if (m + 1 < d[y * nx + x]!) d[y * nx + x] = m + 1;
      }
    }
    return d;
  }
}
