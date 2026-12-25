import { Biome } from "../biomes/biomes";
import type { YearState } from "../history/state";
import { WAYS } from "../peoples/ways";
import type { World } from "../world/types";
import { LIVES_AS } from "./ways";

/** The mean year over the land, °C, from which a world counts as so warm. */
const WARMTH = [
  [22, "hot"],
  [14, "warm"],
  [6, "mild"],
] as const;
/** The share of the land that is open, grass, scrub or desert, from which a world is dry... */
const DRY_FROM = 0.4;
/** ...and below which it is wet. */
const WET_BELOW = 0.1;

const OPEN: readonly number[] = [
  Biome.TemperateGrassland,
  Biome.Shrubland,
  Biome.Savanna,
  Biome.Desert,
];

const known = new WeakMap<World["geography"], string>();

/** The climate of a world in a word or two, from the warmth of its land and what grows there: "hot and dry". */
export function climateOf({ geography: g }: Pick<World, "geography">): string {
  const before = known.get(g);
  if (before !== undefined) return before;
  let all = 0;
  let warmth = 0;
  let open = 0;
  g.isLand.forEach((land, c) => {
    if (land !== 1) return;
    const area = g.mesh.area[c]!;
    all += area;
    warmth += area * g.temperature[c]!;
    if (OPEN.includes(g.biome[c]!)) open += area;
  });
  const degrees = warmth / Math.max(1, all);
  const share = open / Math.max(1, all);
  const warm = WARMTH.find(([from]) => degrees >= from)?.[1] ?? "cold";
  const rain = share >= DRY_FROM ? "dry" : share < WET_BELOW ? "wet" : undefined;
  const said = rain === undefined ? warm : `${warm} and ${rain}`;
  known.set(g, said);
  return said;
}

/** Below this share of the settled land, %, a way of life is not worth a word. */
const HARDLY = 3;

/**
 * What a world is like in a year, before anything that happened in it: "A hot and dry world.
 * Herders hold 64% of the settled land, farmers 28% and hill people 8%."
 */
export function worldLead(world: World, state: Pick<YearState, "provincePeople">): string {
  const held = WAYS.map(() => 0);
  let all = 0;
  for (const p of state.provincePeople) {
    if (p < 0) continue;
    held[WAYS.indexOf(world.society.peoples[p]!.culture.subsistence)]!++;
    all++;
  }
  const shares = WAYS.map((way, i) => ({
    who: LIVES_AS[way],
    share: Math.round((100 * held[i]!) / Math.max(1, all)),
  }))
    .filter(({ share }) => share >= HARDLY)
    .sort((a, b) => b.share - a.share);
  const lead = `A ${climateOf(world)} world.`;
  const [first, ...rest] = shares;
  if (first === undefined) return lead;
  const most = `${first.who[0]!.toUpperCase()}${first.who.slice(1)} hold ${first.share}% of the settled land`;
  const others = rest.map(({ who, share }) => `${who} ${share}%`);
  const last = others.pop();
  if (last === undefined) return `${lead} ${most}.`;
  return `${lead} ${[most, ...others].join(", ")} and ${last}.`;
}
