import { span } from "../math/span";
import type { Polyline } from "./waters";

const INDEX_CELL = 40; // km

/** A uniform grid over the segments of polylines, for crossing and nearest-point queries. */
export class ShoreIndex {
  private readonly cells = new Map<number, number[]>();
  private readonly seg: number[] = []; // ax, ay, bx, by per segment

  constructor(lines: Polyline[]) {
    for (const l of lines) {
      const p = l.points;
      const n = p.length / 2;
      const count = l.closed ? n : n - 1;
      for (let i = 0; i < count; i++) {
        const j = (i + 1) % n;
        this.add(p[2 * i]!, p[2 * i + 1]!, p[2 * j]!, p[2 * j + 1]!);
      }
    }
  }

  private add(ax: number, ay: number, bx: number, by: number): void {
    const id = this.seg.length / 4;
    this.seg.push(ax, ay, bx, by);
    const gx0 = Math.floor(Math.min(ax, bx) / INDEX_CELL);
    const gx1 = Math.floor(Math.max(ax, bx) / INDEX_CELL);
    const gy0 = Math.floor(Math.min(ay, by) / INDEX_CELL);
    const gy1 = Math.floor(Math.max(ay, by) / INDEX_CELL);
    for (let gy = gy0; gy <= gy1; gy++) {
      for (let gx = gx0; gx <= gx1; gx++) {
        const key = gx + gy * 8192;
        const list = this.cells.get(key);
        if (list === undefined) this.cells.set(key, [id]);
        else list.push(id);
      }
    }
  }

  /** The largest t in [0, 1] at which the segment P→Q crosses a stored segment, or -1. */
  lastCrossing(px: number, py: number, qx: number, qy: number): number {
    const gx0 = Math.floor(Math.min(px, qx) / INDEX_CELL);
    const gx1 = Math.floor(Math.max(px, qx) / INDEX_CELL);
    const gy0 = Math.floor(Math.min(py, qy) / INDEX_CELL);
    const gy1 = Math.floor(Math.max(py, qy) / INDEX_CELL);
    let best = -1;
    const rx = qx - px;
    const ry = qy - py;
    for (let gy = gy0; gy <= gy1; gy++) {
      for (let gx = gx0; gx <= gx1; gx++) {
        const list = this.cells.get(gx + gy * 8192);
        if (list === undefined) continue;
        for (const id of list) {
          const ax = this.seg[4 * id]!;
          const ay = this.seg[4 * id + 1]!;
          const sx = this.seg[4 * id + 2]! - ax;
          const sy = this.seg[4 * id + 3]! - ay;
          const den = rx * sy - ry * sx;
          if (den === 0) continue;
          const t = ((ax - px) * sy - (ay - py) * sx) / den;
          const u = ((ax - px) * ry - (ay - py) * rx) / den;
          if (t >= 0 && t <= 1 && u >= 0 && u <= 1 && t > best) best = t;
        }
      }
    }
    return best;
  }

  /** The stored point nearest to (x, y), or null when nothing is stored. */
  nearest(x: number, y: number): { x: number; y: number } | null {
    if (this.seg.length === 0) return null;
    const cx = Math.floor(x / INDEX_CELL);
    const cy = Math.floor(y / INDEX_CELL);
    let best = Infinity;
    let bx = 0;
    let by = 0;
    const visit = (gx: number, gy: number): void => {
      for (const id of this.cells.get(gx + gy * 8192) ?? []) {
        const ax = this.seg[4 * id]!;
        const ay = this.seg[4 * id + 1]!;
        const dx = this.seg[4 * id + 2]! - ax;
        const dy = this.seg[4 * id + 3]! - ay;
        const len2 = dx * dx + dy * dy;
        const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2));
        const qx = ax + t * dx;
        const qy = ay + t * dy;
        const d = span(qx - x, qy - y);
        if (d < best) {
          best = d;
          bx = qx;
          by = qy;
        }
      }
    };
    // Rings of cells outwards; a cell in ring r + 1 is at least r cells away.
    for (let r = 0; r < 100000; r++) {
      if (best < Infinity && (r - 1) * INDEX_CELL > best) break;
      for (let gx = cx - r; gx <= cx + r; gx++) {
        if (r === 0) visit(gx, cy);
        else {
          visit(gx, cy - r);
          visit(gx, cy + r);
        }
      }
      for (let gy = cy - r + 1; gy <= cy + r - 1; gy++) {
        if (r === 0) break;
        visit(cx - r, gy);
        visit(cx + r, gy);
      }
    }
    return { x: bx, y: by };
  }
}

/**
 * Ends an x,y,w river line on a shore. The river was drawn on to the site of the water cell it
 * flows into, so it is cut at the crossing nearest its real end (searching its whole length
 * backwards, so an earlier wiggle over the shore does not shorten it). If no crossing exists
 * the last vertex is moved to the nearest point of the shore.
 */
export function endAtShore(line: Float64Array, shores: ShoreIndex): Float64Array {
  const n = line.length / 3;
  for (let i = n - 2; i >= 0; i--) {
    const t = shores.lastCrossing(
      line[3 * i]!,
      line[3 * i + 1]!,
      line[3 * i + 3]!,
      line[3 * i + 4]!,
    );
    if (t < 0) continue;
    const out = new Float64Array(3 * (i + 2));
    out.set(line.subarray(0, 3 * (i + 1)));
    for (let k = 0; k < 3; k++) {
      out[3 * (i + 1) + k] = line[3 * i + k]! * (1 - t) + line[3 * i + 3 + k]! * t;
    }
    return out;
  }
  const near = n > 0 ? shores.nearest(line[3 * (n - 1)]!, line[3 * (n - 1) + 1]!) : null;
  if (!near) return line;
  const out = line.slice();
  out[3 * (n - 1)] = near.x;
  out[3 * (n - 1) + 1] = near.y;
  return out;
}
