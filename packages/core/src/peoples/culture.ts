import { Biome } from "../biomes/biomes";
import type { SimState } from "../history/simulate";
import { CULTURE_TRAITS, type Culture, type People } from "../history/types";
import type { Prng } from "../rng/prng";
import type { World } from "../world/types";
import { clamp01 } from "../math/clamp";
import { WAYS, feedsOwn, waysOfLand } from "./ways";

export type { Culture } from "../history/types";

/** The part of a world the founding code reads. */
export type FoundingWorld = Pick<World, "geography" | "provinces" | "land">;

/** Provinces within this many steps (land borders and sea links) count for seafaring. */
export const SEAFARING_STEPS = 3;
/** The most seafaring a people with no coast can have. */
export const INLAND_SEAFARING_CAP = 0.5;
/** Added to martial for a homeland of open land or hills, and to mercantile for a coastal one. */
export const CULTURE_BONUS = 0.2;

/** How far apart the natures of peoples lie: the mean of three draws, this many times as far from the middle. */
const APART = 1.8;

/** The biomes that make a martial people: grassland and savanna, and the steppe of shrubland. */
const MARTIAL_BIOMES: readonly number[] = [
  Biome.TemperateGrassland,
  Biome.Savanna,
  Biome.Shrubland,
];

/** People per km² the province's land can feed when they live as it suits them. */
export function provinceDensity(province: number, world: FoundingWorld): number {
  const p = world.provinces.provinces[province]!;
  return p.areaKm2 > 0 ? feedsOwn(province, world) / p.areaKm2 : 0;
}

/** The biome covering most of the province's area; ties go to the lower `Biome` value. */
export function homelandBiome(province: number, world: FoundingWorld): number {
  const g = world.geography;
  const area = new Map<number, number>();
  for (const c of world.provinces.provinces[province]!.cells) {
    const b = g.biome[c]!;
    area.set(b, (area.get(b) ?? 0) + g.mesh.area[c]!);
  }
  let best = -1;
  let bestArea = -1;
  for (const [b, a] of area) {
    if (a > bestArea || (a === bestArea && b < best)) {
      best = b;
      bestArea = a;
    }
  }
  return best;
}

/** The share of provinces within `SEAFARING_STEPS` steps of `province` (itself included) that are coastal. */
function coastalShare(province: number, world: FoundingWorld): number {
  const pm = world.provinces;
  const depth = new Map<number, number>([[province, 0]]);
  const queue = [province];
  for (let head = 0; head < queue.length; head++) {
    const p = queue[head]!;
    const d = depth.get(p)!;
    if (d === SEAFARING_STEPS) continue;
    const visit = (q: number): void => {
      if (depth.has(q)) return;
      depth.set(q, d + 1);
      queue.push(q);
    };
    for (let i = pm.adjacencyStart[p]!; i < pm.adjacencyStart[p + 1]!; i++) visit(pm.adjacency[i]!);
    for (let i = pm.seaLinkStart[p]!; i < pm.seaLinkStart[p + 1]!; i++) visit(pm.seaLinks[i]!);
  }
  let coastal = 0;
  for (const p of queue) if (pm.provinces[p]!.coastal) coastal++;
  return coastal / queue.length;
}

/**
 * The culture of a people whose homeland is `province`. It lives as that land lets it
 * (`waysOfLand`). Seafaring is the coastal share of the provinces within 3
 * steps times U(0.6, 1.2), clamped to [0, 1] and to at most 0.5 when the homeland is not
 * coastal. Martial and mercantile are each the mean of three uniforms, stretched to 1.8 times its
 * distance from 0.5, plus 0.2 martial for a homeland of open land or hills and 0.2 mercantile for a
 * coastal one, clamped. Draws, in order:
 * the seafaring factor, three for martial, three for mercantile.
 */
export function cultureFor(province: number, world: FoundingWorld, rng: Prng): Culture {
  const coastal = world.provinces.provinces[province]!.coastal;
  const biome = homelandBiome(province, world);
  let seafaring = clamp01(coastalShare(province, world) * rng.range(0.6, 1.2));
  if (!coastal && seafaring > INLAND_SEAFARING_CAP) seafaring = INLAND_SEAFARING_CAP;
  const mean3 = (): number => 0.5 + APART * ((rng.next() + rng.next() + rng.next()) / 3 - 0.5);
  const subsistence = WAYS[waysOfLand(world)[province]!]!;
  const warlike = subsistence === "hills" || MARTIAL_BIOMES.includes(biome);
  const martial = clamp01(mean3() + (warlike ? CULTURE_BONUS : 0));
  const mercantile = clamp01(mean3() + (coastal ? CULTURE_BONUS : 0));
  return { subsistence, seafaring, martial, mercantile };
}

/**
 * A people's culture as it stands in the run: its way of life, which never changes, and its
 * traits as they have drifted (`SimState.peopleCulture`), else as it was founded.
 */
export function cultureNow(
  ctx: {
    society: { peoples: readonly People[] };
    state: { peopleCulture: ArrayLike<number> };
  },
  people: number,
): Culture {
  const founded = ctx.society.peoples[people]!.culture;
  const at = people * CULTURE_TRAITS.length;
  const values = ctx.state.peopleCulture;
  if (at + CULTURE_TRAITS.length > values.length) return founded;
  return {
    subsistence: founded.subsistence,
    seafaring: values[at]!,
    martial: values[at + 1]!,
    mercantile: values[at + 2]!,
  };
}

/** Starts the drifting traits of a new people (pushed in people order). */
export function addCulture(state: Pick<SimState, "peopleCulture">, culture: Culture): void {
  for (const t of CULTURE_TRAITS) state.peopleCulture.push(culture[t]);
}
