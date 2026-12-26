import { RIVER_MIN_DISCHARGE } from "../hydrology/rivers";
import { touchesSea } from "../land/land";
import type { World } from "../world/types";
import { countryGraph, MODE } from "./trade-graph";

export const CANAL_RULES = {
  /** A river carries boats from this flow on, m³/s: three times that of the smallest on the map. */
  flow: 3 * RIVER_MIN_DISCHARGE,
  /** A canal is at most so many cells long, its ends included... */
  cells: 16,
  /** ...lies nowhere higher than this (m), and climbs at most so far above the higher of its ends. */
  high: 500,
  rise: 150,
} as const;

type Land = Pick<World, "geography" | "provinces">;

/** Per world, the course found for each pair of provinces that was asked for. */
const found = new WeakMap<object, Map<number, number[] | null>>();

/**
 * Where a canal between two neighbouring provinces would run: the cells from a water of `a` that
 * carries boats (a river, the sea or a lake) to one of `b` by the shortest way over low land.
 * Null where water joins them already, where one has none, or where the land is too high or the
 * way too long.
 */
export function canalCourse(world: Land, a: number, b: number): number[] | null {
  let known = found.get(world.provinces);
  if (known === undefined) found.set(world.provinces, (known = new Map()));
  const key = a * world.provinces.provinces.length + b;
  let course = known.get(key);
  if (course === undefined) known.set(key, (course = search(world, a, b)));
  return course;
}

function search(world: Land, a: number, b: number): number[] | null {
  const { mesh, elevation, hydrology } = world.geography;
  const { provinces, provinceOf } = world.provinces;
  const g = countryGraph(world);
  let isNeighbour = false;
  for (let leg = g.start[a]!; leg < g.start[a + 1]!; leg++) {
    if (g.to[leg] !== b) continue;
    if (g.mode[leg] !== MODE.land) return null;
    isNeighbour = true;
  }
  if (!isNeighbour) return null;
  const hasWater = (c: number): boolean =>
    hydrology.discharge[c]! >= CANAL_RULES.flow || touchesSea(world.geography, c);
  const isLow = (c: number): boolean => elevation[c]! <= CANAL_RULES.high;
  // Outwards from all waters of the first at once, to the first water of the other.
  let ring = [...provinces[a]!.cells].filter((c) => hasWater(c) && isLow(c));
  const from = new Map<number, number>(ring.map((c) => [c, -1]));
  for (let long = 2; long <= CANAL_RULES.cells && ring.length > 0; long++) {
    const next: number[] = [];
    for (const c of ring)
      for (let i = mesh.neighborStart[c]!; i < mesh.neighborStart[c + 1]!; i++) {
        const d = mesh.neighborList[i]!;
        const at = provinceOf[d]!;
        if ((at !== a && at !== b) || from.has(d) || !isLow(d)) continue;
        from.set(d, c);
        next.push(d);
        if (at !== b || !hasWater(d)) continue;
        const course: number[] = [];
        for (let e = d; e >= 0; e = from.get(e)!) course.unshift(e);
        const top = Math.max(...course.map((e) => elevation[e]!));
        const ends = Math.max(elevation[course[0]!]!, elevation[d]!);
        return top - ends <= CANAL_RULES.rise ? course : null;
      }
    ring = next;
  }
  return null;
}
