import type { Prng } from "../rng/prng";
import { clamp, span, type Point } from "./geometry";
import type { Ground } from "./ground";
import { streamBy } from "./rivers";
import { seaward } from "./shore";

/** Where ships lie: a paved stretch of the shore (empty for a mere landing) and the piers that leave it. */
export interface Quay {
  line: Point[];
  piers: [Point, Point][];
  from: number;
  event: number;
}

/** A kind of water: how far in it a point lies, metres (negative on land), and the way there. */
export interface Water {
  depth(x: number, y: number): number;
  way(x: number, y: number): Point;
}

/** A quarter that was built for the ships, and how far it reaches. */
interface HarbourQuarter {
  at: Point;
  reach: number;
  year: number;
  event: number;
}

/** How far from the water's edge a quay runs, metres. */
const INLAND = 4;
const STRIDE = 8;
/** How far from the middle of a place its ships land at the most, metres; a large town goes farther. */
const TO_LANDING = 420;
/** People from whom on a place paves its landing. */
const PAVED_FROM = 2500;
/** The narrowest river that barges come up, metres. */
const BARGES_FROM = 18;
/** How far apart two piers stand at the least, metres. */
const PIERS_APART = 16;
/** How far along the shore room for ships is looked for, metres: first close by, then farther off. */
const ALONG = [0, 40, -40, 80, -80, 130, -130, 190, -190];

/** The sea or the lake by a place, without its rivers. */
export const seaBy = ({ offshore }: Ground): Water => ({
  depth: offshore,
  way: (x, y) => seaward(offshore, x, y),
});

/**
 * Where the ships of a place land: at a pier by the sea or the lake since it was founded, at a quay
 * there and on a wide river once it is a town, and at one more for each harbour quarter. `people`
 * are those of each year since it was founded.
 */
export function quaysOf(
  ground: Ground,
  founded: number,
  people: Float32Array,
  quarters: readonly HarbourQuarter[],
  rng: Prng,
): Quay[] {
  const most = Math.max(...people);
  // Paved for what the town was in its good years, not for the few it began with.
  const grown = people.findIndex((p) => p >= Math.max(PAVED_FROM, 0.4 * most));
  const reach = clamp(36 + most / 260, 40, 150);
  const out: Quay[] = [];
  const add = (
    water: Water,
    at: Point,
    long: number,
    piers: number,
    since: { year: number; event: number },
  ): void => {
    let best: Quay | null = null;
    let most = 0;
    for (const off of ALONG) {
      const start = shoreFrom(water, at, off);
      const quay = start && quayAt(ground, water, start, long, piers, since, rng);
      if (!quay) continue;
      // What stands stays: a later pier keeps clear of it.
      quay.piers = quay.piers.filter(([a]) =>
        out.every((q) => q.piers.every(([b]) => span(a[0] - b[0], a[1] - b[1]) > PIERS_APART)),
      );
      // Where a river comes in or a cove is shallow there may be more room a little farther on.
      const worth = STRIDE * quay.line.length + 30 * quay.piers.length - 0.4 * Math.abs(off);
      if ((quay.line.length > 3 || quay.piers.length > 0) && (best === null || worth > most))
        [best, most] = [quay, worth];
      if (long === 0 && best !== null) break;
    }
    if (best !== null) out.push(best);
  };
  const { core } = ground;
  const nearest: Water = { depth: ground.water, way: ground.toWater };
  const sea = seaBy(ground);
  const farthest = Math.max(TO_LANDING, 4 * Math.sqrt(most));
  const isBySea = ground.shore && sea.depth(core[0], core[1]) > -farthest;
  if (isBySea) add(sea, core, 0, 1, { year: founded, event: -1 });
  if (grown >= 0) {
    const since = { year: founded + grown, event: -1 };
    if (isBySea) add(sea, core, reach, Math.round(2 + most / 9000), since);
    if (streamBy(ground.rivers, core) >= BARGES_FROM) add(nearest, core, reach, 0, since);
  }
  for (const h of quarters) {
    const long = clamp(h.reach * 0.9, 48, 260);
    add(nearest, h.at, long, Math.round(2 + long / 45), h);
  }
  return out;
}

/** Onto the line `inland` metres from the edge of a water, from a point near it; null when it leads nowhere. */
export function ashore(
  { depth, way }: Water,
  x: number,
  y: number,
  inland: number = INLAND,
): Point | null {
  for (let i = 0; i < 16; i++) {
    const [u, v] = way(x, y);
    if (span(u, v) < 0.3) return null;
    const off = -inland - depth(x, y);
    if (Math.abs(off) < 1.2) return [x, y];
    x += u * clamp(off, -90, 90);
    y += v * clamp(off, -90, 90);
  }
  return null;
}

/** The point of the shore nearest to another, or `off` metres on from it, to one side or the other. */
function shoreFrom(water: Water, at: Point, off: number): Point | null {
  let p = ashore(water, at[0], at[1]);
  for (let left = Math.abs(off); p !== null && left > 0; left -= STRIDE) {
    const [u, v] = water.way(p[0], p[1]);
    const by = Math.sign(off) * Math.min(STRIDE, left);
    p = ashore(water, p[0] - v * by, p[1] + u * by);
  }
  return p;
}

/** The line along the shore through a point of it, up to `reach` metres to each side. */
export function alongShore(
  ground: Ground,
  water: Water,
  start: Point,
  reach: number,
  inland: number = INLAND,
): Point[] {
  const sides = [1, -1].map((side) => {
    const out: Point[] = [];
    let [x, y] = start;
    let way: Point | null = null;
    for (let d = STRIDE; d <= reach; d += STRIDE) {
      const [u, v] = water.way(x, y);
      const next = ashore(water, x - v * side * STRIDE, y + u * side * STRIDE, inland);
      // It ends where another water comes in, such as a river that runs out into the sea.
      if (next === null || ground.water(next[0], next[1]) > 2 - inland) break;
      const l = span(next[0] - x, next[1] - y);
      const now: Point = [(next[0] - x) / (l || 1), (next[1] - y) / (l || 1)];
      // A shore that turns back on itself ends it.
      if (l < 3 || l > 3 * STRIDE || (way !== null && now[0] * way[0] + now[1] * way[1] < 0.5))
        break;
      way = now;
      [x, y] = next;
      out.push(next);
    }
    return out;
  });
  return [...sides[1]!.reverse(), start, ...sides[0]!];
}

/** The quay round a point of the shore, up to `reach` metres to each side; null when there is no room. */
function quayAt(
  ground: Ground,
  water: Water,
  start: Point,
  reach: number,
  piers: number,
  since: { year: number; event: number },
  rng: Prng,
): Quay | null {
  const line = alongShore(ground, water, start, reach);
  const quay: Quay = {
    line: reach > 0 ? line : [],
    piers: [],
    from: since.year,
    event: since.event,
  };
  const spacing = Math.max(3, line.length / piers);
  for (let i = 0; i < piers; i++) {
    const k = Math.floor((i + 0.5) * spacing + rng.range(-1, 1));
    // A landing is a single point of the shore.
    const p = line.length === 1 && i === 0 ? start : line[k];
    if (p === undefined) continue;
    const [u, v] = water.way(p[0], p[1]);
    const long = rng.range(17, 27) + 5 * Math.sqrt(piers);
    const end: Point = [p[0] + u * (long + INLAND), p[1] + v * (long + INLAND)];
    if (ground.shore && ground.offshore(end[0], end[1]) > long * 0.55) quay.piers.push([p, end]);
  }
  return quay.line.length > 3 || quay.piers.length > 0 ? quay : null;
}
