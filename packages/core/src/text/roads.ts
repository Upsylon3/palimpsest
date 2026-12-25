import type { Good } from "../history/goods";
import { mostlyBySea } from "../history/roads";
import type { World } from "../world/types";
import { settlementNameAt } from "./entity";

/** What a great road is called by, where it is not the good itself. */
const ROAD_WORDS: Partial<Record<Good, string>> = {
  furs: "Fur",
  dyes: "Dye",
  spices: "Spice",
  pearls: "Pearl",
  gems: "Jewel",
};

/**
 * The name of a great road: "Silk Road" for the first of its good, "Spice Way" where it goes mostly
 * by sea. A later one has the town at its far end before it, "Ashford Silk Road", or the next town
 * back along it that no earlier road of the good is called by.
 */
export function roadName(world: World, id: number): string {
  const { history } = world.society;
  const road = history.roads[id];
  if (road === undefined) return `Road ${id}`;
  const word = ROAD_WORDS[road.good] ?? road.good.replace(/^./, (c) => c.toUpperCase());
  const name = `${word} ${mostlyBySea(history, road.courses[0]!.stops, road.begun) ? "Way" : "Road"}`;
  const taken = new Set<number>();
  for (const r of history.roads) {
    if (r.good !== road.good) continue;
    const first = taken.size === 0;
    const back = [...r.courses[0]!.stops].reverse();
    const by = first ? -1 : (back.find((s) => !taken.has(s)) ?? back[0]!);
    if (r.id === id) {
      const town = by < 0 ? undefined : world.society.names[settlementNameAt(history, by, r.begun)];
      return town === undefined ? name : `${town.text} ${name}`;
    }
    taken.add(by);
  }
  return name;
}
