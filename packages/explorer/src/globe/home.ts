import type { Atlas, Place, World } from "@palimpsest/core";
import type { GlobeFaces } from "./faces.js";

/** What a globe opens with in its middle, on the unit sphere: the sheet with the most people. */
export function homeOf(world: World, { plans }: Atlas, { radius }: GlobeFaces): Place {
  const { provincePopulation } = world.society.history.snapshots.at(-1)!;
  let [home, most] = [plans[0]!, 0];
  for (const plan of plans) {
    const people = plan.provinces.reduce((sum, p) => sum + provincePopulation[p]!, 0);
    if (people > most) [home, most] = [plan, people];
  }
  const { x, y, z } = home.middle;
  return { x: x / radius, y: y / radius, z: z / radius };
}
