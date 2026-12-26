import { ink, type Point } from "./sheet.js";

export const SHADOW = ink(0.28);
/** How far a shadow falls for each metre of height: to the east and to the south. */
const EAST = 0.62;
const SOUTH = 0.78;

/** Where the shadow of a point so many metres high falls, from its foot. */
export const castBy = (height: number): Point => [EAST * height, SOUTH * height];

/** The outline of what a thing with a convex outline hides from the light, itself included. */
export function shadowOf(points: readonly Point[], height: number): Point[] {
  const all = points.flatMap(([x, y]): Point[] => [
    [x, y],
    [x + EAST * height, y + SOUTH * height],
  ]);
  all.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  // The convex outline of them all, its upper side and then its lower one.
  const half = (from: readonly Point[]): Point[] => {
    const out: Point[] = [];
    for (const p of from) {
      while (out.length > 1) {
        const [a, b] = [out.at(-2)!, out.at(-1)!];
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
        out.pop();
      }
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return [...half(all), ...half([...all].reverse())];
}
