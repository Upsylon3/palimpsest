import { cellKm } from "../geometry/place";
import { RIVER_MIN_DISCHARGE } from "../hydrology/rivers";
import { span } from "../math/span";
import type { FlatGeography, FlatWorld, Geography } from "../world/types";
import type { Waters } from "./waters";

/** How far from the drawn shore the map puts the sign of a place by the water, km. */
const INLAND = 0.8;

/** Where a place stands on the drawn map: on a river, a shore, at a river's mouth, or on open land. */
export interface Spot {
  /** The point of the river or the shore it stands at, else the middle of its cell, km. */
  x: number;
  y: number;
  /** The river it stands at, by its number; -1. */
  river: number;
  /** Whether it stands at the sea or a lake: with a river, where that ends or begins. */
  shore: boolean;
}

const isWater = ({ isLand, elevation, hydrology }: Geography, cell: number): boolean =>
  (isLand[cell] !== 1 && elevation[cell]! < 0) || hydrology.lakeOf[cell]! >= 0;

/**
 * The neighbour of a cell where a place there has its water: the one its river flows out into, else
 * the one that lies most to the side its water is on; -1 when none of them is wet.
 */
export function waterside(
  { mesh, hydrology }: FlatGeography,
  cell: number,
  isWet: (cell: number) => boolean,
): number {
  const out = hydrology.downhill[cell]!;
  if (out >= 0 && isWet(out) && hydrology.discharge[cell]! >= RIVER_MIN_DISCHARGE) return out;
  const wet = [
    ...mesh.neighborList.subarray(mesh.neighborStart[cell], mesh.neighborStart[cell + 1]),
  ]
    .filter(isWet)
    .map((id) => {
      const [dx, dy] = [mesh.x[id]! - mesh.x[cell]!, mesh.y[id]! - mesh.y[cell]!];
      const far = span(dx, dy);
      return { id, x: dx / far, y: dy / far };
    });
  const facing = (o: { x: number; y: number }): number =>
    wet.reduce((sum, w) => sum + w.x * o.x + w.y * o.y, 0);
  return wet.reduce((a, b) => (a.id < 0 || facing(b) > facing(a) ? b : a), { id: -1, x: 0, y: 0 })
    .id;
}

/** The point of a line of x, y pairs nearest to another. */
function nearestOn(points: Float64Array, x: number, y: number): readonly [number, number] {
  let best: readonly [number, number] = [points[0]!, points[1]!];
  let least = Infinity;
  for (let i = 0; i + 3 < points.length; i += 2) {
    const [ax, ay] = [points[i]!, points[i + 1]!];
    const [dx, dy] = [points[i + 2]! - ax, points[i + 3]! - ay];
    const l = dx * dx + dy * dy;
    const t = l === 0 ? 0 : Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l));
    const at = [ax + t * dx, ay + t * dy] as const;
    const far = span(at[0] - x, at[1] - y);
    if (far < least) [best, least] = [at, far];
  }
  return best;
}

/**
 * Where the places of some cells stand on the drawn map. A river that ends in the sea or a lake has
 * its town at the mouth, one that leaves a lake where it does so; a river that passes has it on its
 * bank, and any other place by the water stands at the shore on the side where most of it is.
 */
export function spotsOf(
  g: FlatGeography,
  waters: Waters,
  cells: Iterable<number>,
): Map<number, Spot> {
  const { mesh, hydrology } = g;
  const size = cellKm(mesh);
  const asked = new Set(cells);
  const rivers = new Map<number, { id: number; begins: boolean; ends: boolean }>();
  for (const { id, cells: line, endsIn } of hydrology.rivers) {
    const own = endsIn === "river" ? line.length - 1 : line.length;
    for (let i = 0; i < own; i++) {
      if (!asked.has(line[i]!)) continue;
      const ends = i === own - 1 && (endsIn === "sea" || endsIn === "lake");
      rivers.set(line[i]!, { id, begins: i === 0 && waters.rivers[id]!.leavesLake, ends });
    }
  }

  /** For a place on the shore: the middle of its wet side, and the point of the shore nearest to that. */
  interface Search {
    spot: Spot;
    x: number;
    y: number;
    least: number;
  }
  const waiting = new Map<number, Search[]>();
  const columns = Math.ceil(mesh.width / size) + 3;
  const box = (x: number, y: number): number =>
    (Math.floor(y / size) + 1) * columns + Math.floor(x / size) + 1;

  const out = new Map<number, Spot>();
  for (const cell of asked) {
    const spot: Spot = { x: mesh.x[cell]!, y: mesh.y[cell]!, river: -1, shore: false };
    out.set(cell, spot);
    const river = rivers.get(cell);
    const beside = waterside(g, cell, (c) => isWater(g, c));
    if (river !== undefined && (river.begins || river.ends || beside < 0)) {
      const { points } = waters.rivers[river.id]!;
      const end = river.ends ? points.length - 2 : 0;
      [spot.x, spot.y] =
        river.begins || river.ends
          ? [points[end]!, points[end + 1]!]
          : nearestOn(points, spot.x, spot.y);
      spot.river = river.id;
      spot.shore = river.begins || river.ends;
    } else if (beside >= 0) {
      const x = (mesh.x[cell]! + mesh.x[beside]!) / 2;
      const y = (mesh.y[cell]! + mesh.y[beside]!) / 2;
      const search: Search = { spot, x, y, least: size };
      for (const dx of [-size, 0, size])
        for (const dy of [-size, 0, size]) {
          const key = box(x + dx, y + dy);
          waiting.set(key, [...(waiting.get(key) ?? []), search]);
        }
    }
  }
  if (waiting.size > 0)
    for (const { points } of [...waters.coastlines, ...waters.lakeShores])
      for (let i = 0; i < points.length; i += 2) {
        const [x, y] = [points[i]!, points[i + 1]!];
        for (const search of waiting.get(box(x, y)) ?? []) {
          const far = span(x - search.x, y - search.y);
          if (far >= search.least) continue;
          search.least = far;
          Object.assign(search.spot, { x, y, shore: true });
        }
      }
  return out;
}

/**
 * Where the map draws what each cell holds, x and y in km: in the middle of the cell, or, for a
 * settlement by the drawn water, at its spot, a little inland of the shore.
 */
export function placeSpots(world: FlatWorld, waters: Waters | null): Float32Array {
  const g = world.geography;
  const { mesh } = g;
  const xy = Float32Array.from({ length: 2 * mesh.cellCount }, (_, i) =>
    i % 2 === 0 ? mesh.x[i / 2]! : mesh.y[(i - 1) / 2]!,
  );
  if (waters === null) return xy;
  const cells = world.society.history.settlements.map((s) => s.cell);
  for (const [cell, { x, y, shore }] of spotsOf(g, waters, cells)) {
    const [dx, dy] = [mesh.x[cell]! - x, mesh.y[cell]! - y];
    const t = shore ? Math.min(0.5, INLAND / span(dx, dy)) : 0;
    xy[2 * cell] = x + dx * t;
    xy[2 * cell + 1] = y + dy * t;
  }
  return xy;
}
