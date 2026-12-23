import type { Prng } from "../rng/prng";
import { clamp, span, type Point } from "./geometry";
import type { Ground } from "./ground";

/** Where ships lie: a paved stretch of the shore (empty for a mere landing) and the piers that leave it. */
export interface Quay {
  line: Point[];
  piers: [Point, Point][];
  from: number;
  event: number;
}

/** How far from the water's edge a quay runs, metres. */
const INLAND = 4;
const STRIDE = 8;

/** Onto the water's edge, from a point near it; null when it leads nowhere. */
function ashore(ground: Ground, x: number, y: number): Point | null {
  for (let i = 0; i < 12; i++) {
    const w = ground.water(x, y);
    const [u, v] = ground.toWater(x, y);
    if (span(u, v) < 0.3) return null;
    const off = -INLAND - w;
    if (Math.abs(off) < 1.2) return [x, y];
    x += u * clamp(off, -90, 90);
    y += v * clamp(off, -90, 90);
  }
  return null;
}

/** The quay nearest to a point, up to `reach` metres to each side; null when the sea is too far. */
export function quayAt(
  ground: Ground,
  at: Point,
  reach: number,
  piers: number,
  since: { year: number; event: number },
  rng: Prng,
): Quay | null {
  const start = ashore(ground, at[0], at[1]);
  if (start === null) return null;
  const sides = [1, -1].map((side) => {
    const out: Point[] = [];
    let [x, y] = start;
    let way: Point | null = null;
    for (let d = STRIDE; d <= reach; d += STRIDE) {
      const [u, v] = ground.toWater(x, y);
      const next = ashore(ground, x - v * side * STRIDE, y + u * side * STRIDE);
      if (next === null) break;
      const l = span(next[0] - x, next[1] - y);
      const now: Point = [(next[0] - x) / (l || 1), (next[1] - y) / (l || 1)];
      // A shore that turns back on itself ends the quay.
      if (l < 3 || l > 3 * STRIDE || (way !== null && now[0] * way[0] + now[1] * way[1] < 0.5))
        break;
      way = now;
      [x, y] = next;
      out.push(next);
    }
    return out;
  });
  const line = [...sides[1]!.reverse(), start, ...sides[0]!];
  const quay: Quay = {
    line: reach > 0 ? line : [],
    piers: [],
    from: since.year,
    event: since.event,
  };
  const spacing = Math.max(3, line.length / piers);
  for (let i = 0; i < piers; i++) {
    const p = line[Math.floor((i + 0.5) * spacing + rng.range(-1, 1))];
    if (p === undefined) continue;
    const [u, v] = ground.toWater(p[0], p[1]);
    const long = rng.range(17, 27) + 5 * Math.sqrt(piers);
    const end: Point = [p[0] + u * (long + INLAND), p[1] + v * (long + INLAND)];
    if (ground.inSea(end[0], end[1]) && ground.water(end[0], end[1]) > long * 0.55)
      quay.piers.push([p, end]);
  }
  return quay.line.length > 3 || quay.piers.length > 0 ? quay : null;
}
