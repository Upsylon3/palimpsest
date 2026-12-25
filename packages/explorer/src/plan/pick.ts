import { cropAt, plotAt, type Plan, type PlanPlace } from "@palimpsest/core";
import { distanceTo } from "./draw/sheet.js";

export const isThere = (place: PlanPlace, year: number): boolean =>
  place.from <= year && year < place.until;

/** How far a point is from a line, m. */
function toLine(line: readonly (readonly [number, number])[], x: number, y: number): number {
  let least = Infinity;
  for (let i = 1; i < line.length; i++)
    least = Math.min(least, distanceTo(x, y, line[i - 1]!, line[i]!));
  return least;
}

/** The nearest of the places within reach of a point; what has a spot before a wall or a road. */
function nearest(
  places: readonly PlanPlace[],
  x: number,
  y: number,
  slack: number,
): PlanPlace | null {
  let best: PlanPlace | null = null;
  let least = Infinity;
  for (const place of places) {
    const { at, line, near } = place;
    const far = line === null ? Math.hypot(at[0] - x, at[1] - y) : toLine(line, x, y);
    if (far > Math.max(near, slack)) continue;
    const rank = line === null ? far : far + 1e6;
    if (rank < least) [best, least] = [place, rank];
  }
  return best;
}

/**
 * What a click on a point of a plan (m) is meant for in a year: something with a name of its own
 * within `slack` metres, then the plot under it, then the market or the quarter it lies in, then a
 * field of vines or of something else to sell.
 */
export function pick(
  plan: Plan,
  places: readonly PlanPlace[],
  at: { x: number; y: number; year: number; slack: number },
): PlanPlace | null {
  const { x, y, year, slack } = at;
  const there = places.filter((p) => isThere(p, year));
  return (
    nearest(
      there.filter((p) => !p.isGround),
      x,
      y,
      slack,
    ) ??
    plotAt(plan, x, y, year) ??
    nearest(
      there.filter((p) => p.isGround),
      x,
      y,
      0,
    ) ??
    cropAt(plan, x, y, year)
  );
}
