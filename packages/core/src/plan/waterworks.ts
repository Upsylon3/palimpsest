import { span, type Point } from "./geometry";
import type { Ground } from "./ground";
import { alongShore, ashore, seaBy } from "./quays";

/** How far from the water's edge the middle of a dike runs, and how wide its foot is, metres. */
const INLAND = 7;
export const DIKE_WIDE = 9;
/** Strides of the shore in one straight stretch of a dike. */
const STRIDES = 3;
/** How far apart the points of a way are at which it must be dry, metres. */
const STEP = 25;

/** The straight stretches of a dike along the shore before a place, `reach` metres to each side of it. */
export function dikeOf(ground: Ground, reach: number): [Point, Point][] {
  if (!ground.shore) return [];
  const sea = seaBy(ground);
  const start = ashore(sea, ground.core[0], ground.core[1], INLAND);
  if (start === null) return [];
  const line = alongShore(ground, sea, start, reach, INLAND);
  const out: [Point, Point][] = [];
  for (let i = 0; i + 1 < line.length; i += STRIDES)
    out.push([line[i]!, line[Math.min(i + STRIDES, line.length - 1)]!]);
  return out;
}

/** How far beyond the last house the water tower stands, metres: the nearest that is free. */
const BEYOND = [26, 42, 60, 80];
/** How wide a side of a place is when its last house is looked for, metres. */
const SIDE = 40;

/**
 * Where an aqueduct ends and which way it runs from there: from behind the last houses of one side
 * straight out to the edge of the sheet, over dry land and up to the highest ground there is.
 */
export function fromHills(
  ground: Ground,
  houses: readonly { mx: number; my: number }[],
  isFree: (at: Point) => boolean,
): { at: Point; dir: Point; long: number } | null {
  const { core, half } = ground;
  const [cx, cy] = core;
  let best: { at: Point; dir: Point; long: number } | null = null;
  let top = -Infinity;
  const ways: Point[] = [];
  for (let k = -4; k < 4; k++) ways.push([k, -4], [4, k], [-k, 4], [-4, -k]);
  for (const [a, b] of ways) {
    const l = span(a, b);
    const [u, v] = [a / l, b / l];
    let last = 0;
    for (const { mx, my } of houses) {
      const [dx, dy] = [mx - cx, my - cy];
      if (Math.abs(dx * v - dy * u) < SIDE) last = Math.max(last, dx * u + dy * v);
    }
    const at = BEYOND.map((d): Point => [cx + u * (last + d), cy + v * (last + d)]).find(isFree);
    if (last === 0 || at === undefined) continue;
    const toEdge = (from: number, by: number): number =>
      by === 0 ? Infinity : (Math.sign(by) * half - from) / by;
    const long = Math.min(toEdge(at[0], u), toEdge(at[1], v));
    let high = 0;
    let isDry = true;
    for (let d = STEP; d < long && isDry; d += STEP) {
      const [x, y] = [at[0] + u * d, at[1] + v * d];
      isDry = !ground.inSea(x, y);
      high = Math.max(high, ground.height(x, y));
    }
    if (!isDry || high <= top) continue;
    top = high;
    best = { at, dir: [u, v], long };
  }
  return best;
}
