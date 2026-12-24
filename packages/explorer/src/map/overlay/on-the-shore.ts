import type { World } from "@palimpsest/core";
import type { Polyline } from "../atlas/scene.js";

/** How far from the drawn shore a place by the water stands, km. */
const INLAND = 0.8;

/** The neighbour of a cell that lies most to the side its water is on; -1 when none of them is wet. */
export function waterside(
  { mesh }: World["geography"],
  cell: number,
  isWet: (cell: number) => boolean,
): number {
  const wet = [
    ...mesh.neighborList.subarray(mesh.neighborStart[cell], mesh.neighborStart[cell + 1]),
  ]
    .filter(isWet)
    .map((id) => {
      const [dx, dy] = [mesh.x[id]! - mesh.x[cell]!, mesh.y[id]! - mesh.y[cell]!];
      const far = Math.hypot(dx, dy);
      return { id, x: dx / far, y: dy / far };
    });
  const facing = (o: { x: number; y: number }): number =>
    wet.reduce((sum, w) => sum + w.x * o.x + w.y * o.y, 0);
  return wet.reduce((a, b) => (a.id < 0 || facing(b) > facing(a) ? b : a), { id: -1, x: 0, y: 0 })
    .id;
}

/**
 * Where what each cell holds stands on the map, x and y in km: in the middle of the cell, or, for
 * a settlement by the sea or a lake, on the drawn shore, on the side its plan has the water too.
 */
export function placeSpots(world: World, shores: readonly Polyline[]): Float32Array {
  const { mesh, isLand, elevation, hydrology } = world.geography;
  const xy = Float32Array.from({ length: 2 * mesh.cellCount }, (_, i) =>
    i % 2 === 0 ? mesh.x[i / 2]! : mesh.y[(i - 1) / 2]!,
  );
  const size = Math.sqrt((mesh.width * mesh.height) / mesh.x.length);
  const isWet = (cell: number): boolean =>
    (isLand[cell] !== 1 && elevation[cell]! < 0) || hydrology.lakeOf[cell]! >= 0;

  /** For a place by the water: the middle of its wettest side, and the point of the shore nearest to that. */
  interface Shore {
    cell: number;
    x: number;
    y: number;
    best: number;
    at: readonly [number, number] | null;
  }
  const waiting = new Map<number, Shore[]>();
  const columns = Math.ceil(mesh.width / size) + 3;
  const box = (x: number, y: number): number =>
    (Math.floor(y / size) + 1) * columns + Math.floor(x / size) + 1;
  const found: Shore[] = [];
  for (const cell of new Set(world.society.history.settlements.map((s) => s.cell))) {
    const lead = shores.length === 0 ? -1 : waterside(world.geography, cell, isWet);
    if (lead < 0) continue;
    const x = (mesh.x[cell]! + mesh.x[lead]!) / 2;
    const y = (mesh.y[cell]! + mesh.y[lead]!) / 2;
    const shore: Shore = { cell, x, y, best: size * size, at: null };
    found.push(shore);
    for (const dx of [-size, 0, size])
      for (const dy of [-size, 0, size]) {
        const key = box(x + dx, y + dy);
        waiting.set(key, [...(waiting.get(key) ?? []), shore]);
      }
  }
  for (const { points } of shores)
    for (let i = 0; i < points.length; i += 2) {
      const [x, y] = [points[i]!, points[i + 1]!];
      for (const shore of waiting.get(box(x, y)) ?? []) {
        const d = (x - shore.x) ** 2 + (y - shore.y) ** 2;
        if (d < shore.best) [shore.best, shore.at] = [d, [x, y]];
      }
    }
  for (const { cell, at } of found) {
    if (at === null) continue;
    const [dx, dy] = [mesh.x[cell]! - at[0], mesh.y[cell]! - at[1]];
    const t = Math.min(0.5, INLAND / Math.hypot(dx, dy));
    xy[2 * cell] = at[0] + dx * t;
    xy[2 * cell + 1] = at[1] + dy * t;
  }
  return xy;
}
