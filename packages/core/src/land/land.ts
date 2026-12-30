import { Biome } from "../biomes/biomes";
import type { Mesh } from "../geometry/mesh";
import { RIVER_MIN_DISCHARGE } from "../hydrology/rivers";
import type { Prng } from "../rng/prng";
import type { Geography } from "../world/types";
import { computeSiteQuality } from "./site";

/** Resource bits of `Land.resources`. */
export const Resource = {
  Ore: 1,
  Timber: 2,
  Salt: 4,
  Stone: 8,
  Fish: 16,
  Floodplain: 32,
} as const;

/** What a cell offers people. All arrays have one entry per cell; water cells are all 0. */
export interface Land {
  /** 0..1, density / 40. */
  fertility: Float32Array;
  /** People the cell feeds with pre-modern farming, herding and fishing. */
  capacity: Float32Array;
  /** `Resource` bitmask. */
  resources: Uint8Array;
  /** 0..1, how good a place for a settlement. */
  siteQuality: Float32Array;
}

/** Density that gives fertility 1, people per km². */
export const FULL_DENSITY = 40;

/**
 * People per km² at full pre-modern use, by biome (docs/CALIBRATION.md has the sources).
 * Indexed by `Biome`.
 */
export const BIOME_DENSITY: readonly number[] = (() => {
  const d = new Array<number>(Object.keys(Biome).length).fill(0);
  d[Biome.TemperateForest] = 30;
  d[Biome.TemperateGrassland] = 25;
  d[Biome.Shrubland] = 20;
  d[Biome.TropicalForest] = 15;
  d[Biome.Savanna] = 12;
  d[Biome.Wetland] = 8;
  d[Biome.Taiga] = 3;
  d[Biome.Alpine] = 2;
  d[Biome.Tundra] = 0.5;
  d[Biome.Desert] = 0.5;
  return d;
})();

/**
 * On a planet only the best land feeds all of that, `full` people per km² or more. Thinner land
 * feeds its share of it (half as good land a quarter as many), at least the `least` share. Used to
 * the full everywhere, a planet would have twice as many people as the Earth in 1500, and
 * hardly a country much richer than the next.
 */
const PLANET_USE = { full: 30, least: 0.25 };

/** The forest biomes: temperate, tropical and boreal (Taiga). */
export const FOREST_BIOMES: readonly number[] = [
  Biome.TemperateForest,
  Biome.TropicalForest,
  Biome.Taiga,
];

/** True when `biome` is a forest biome. */
export function isForest(biome: number): boolean {
  return FOREST_BIOMES.includes(biome);
}

const FLOODPLAIN_MAX_ELEVATION = 500;
const FISH_BONUS = 3;
const HIGH_ELEVATION = 1500;
const HIGH_FACTOR = 0.5;
const COLD_FACTOR = 0.3;

const ORE_MIN = 500;
const ORE_MAX = 2500;
const ORE_AT_BOUNDARY = 0.08;
const ORE_ELSEWHERE = 0.02;
const SALT_ON_COAST = 0.3;
const STONE_MIN = 200;
const STONE_MAX = 1500;
const STONE_CHANCE = 0.15;

function isSeaCell(g: Geography, c: number): boolean {
  return g.elevation[c]! < 0;
}

function isLakeCell(g: Geography, c: number): boolean {
  return g.hydrology.lakeOf[c]! >= 0 && !isSeaCell(g, c);
}

/** True when `c` or a land neighbour of `c` carries a river's worth of water. */
function hasRiver(mesh: Mesh, g: Geography, c: number): boolean {
  const q = g.hydrology.discharge;
  if (q[c]! >= RIVER_MIN_DISCHARGE) return true;
  for (let i = mesh.neighborStart[c]!; i < mesh.neighborStart[c + 1]!; i++) {
    const nb = mesh.neighborList[i]!;
    if (g.isLand[nb] === 1 && q[nb]! >= RIVER_MIN_DISCHARGE) return true;
  }
  return false;
}

/** True when a cell within two neighbour rings of `c` lies on a different plate. */
function nearPlateBoundary(mesh: Mesh, plateOf: Uint16Array, c: number): boolean {
  const p = plateOf[c]!;
  for (let i = mesh.neighborStart[c]!; i < mesh.neighborStart[c + 1]!; i++) {
    const a = mesh.neighborList[i]!;
    if (plateOf[a] !== p) return true;
    for (let j = mesh.neighborStart[a]!; j < mesh.neighborStart[a + 1]!; j++) {
      if (plateOf[mesh.neighborList[j]!] !== p) return true;
    }
  }
  return false;
}

/**
 * Fertility, carrying capacity, resources and site quality of every cell, from the geography.
 * Draws from `rng` (the "land" stream) in a fixed pattern: three numbers per land cell (ore, salt,
 * stone), whatever the cell's terrain, so a rule change never moves other cells' draws.
 */
export function computeLand(mesh: Mesh, g: Geography, rng: Prng): Land {
  const n = mesh.cellCount;
  const fertility = new Float32Array(n);
  const capacity = new Float32Array(n);
  const resources = new Uint8Array(n);

  const endorheicShore = new Uint8Array(n);
  for (const lake of g.hydrology.lakes) {
    if (!lake.endorheic) continue;
    for (const lc of lake.cells) {
      for (let i = mesh.neighborStart[lc]!; i < mesh.neighborStart[lc + 1]!; i++) {
        endorheicShore[mesh.neighborList[i]!] = 1;
      }
    }
  }

  for (let c = 0; c < n; c++) {
    if (g.isLand[c] !== 1) continue;
    const biome = g.biome[c]!;
    const elevation = g.elevation[c]!;

    let nearSea = false;
    let nearLake = false;
    for (let i = mesh.neighborStart[c]!; i < mesh.neighborStart[c + 1]!; i++) {
      const nb = mesh.neighborList[i]!;
      if (isSeaCell(g, nb)) nearSea = true;
      else if (isLakeCell(g, nb)) nearLake = true;
    }
    const wet = nearSea || nearLake;

    const floodplain = elevation < FLOODPLAIN_MAX_ELEVATION && hasRiver(mesh, g, c);
    const base = BIOME_DENSITY[biome] ?? 0;
    let density = base;
    // The modifiers only change a biome that can feed people at all: Ice stays at 0.
    if (base > 0) {
      if (floodplain) density = biome === Biome.Desert ? 40 : density * 2;
      if (wet) density += FISH_BONUS;
      if (elevation > HIGH_ELEVATION) density *= HIGH_FACTOR;
      if (g.temperature[c]! < 0) density *= COLD_FACTOR;
    }

    fertility[c] = Math.min(1, density / FULL_DENSITY);
    capacity[c] = density * mesh.area[c]!;
    if (mesh.kind === "round")
      capacity[c]! *= Math.min(1, Math.max(PLANET_USE.least, density / PLANET_USE.full));

    const oreDraw = rng.next();
    const saltDraw = rng.next();
    const stoneDraw = rng.next();
    let r = 0;
    if (elevation >= ORE_MIN && elevation <= ORE_MAX) {
      const p = nearPlateBoundary(mesh, g.plateOf, c) ? ORE_AT_BOUNDARY : ORE_ELSEWHERE;
      if (oreDraw < p) r |= Resource.Ore;
    }
    if (isForest(biome)) r |= Resource.Timber;
    const dryCoast =
      nearSea && (biome === Biome.Desert || biome === Biome.Shrubland || biome === Biome.Savanna);
    if ((dryCoast && saltDraw < SALT_ON_COAST) || endorheicShore[c] === 1) r |= Resource.Salt;
    if (elevation >= STONE_MIN && elevation <= STONE_MAX && stoneDraw < STONE_CHANCE) {
      r |= Resource.Stone;
    }
    if (wet) r |= Resource.Fish;
    if (floodplain) r |= Resource.Floodplain;
    resources[c] = r;
  }

  const partial = { fertility, capacity, resources };
  return { ...partial, siteQuality: computeSiteQuality(mesh, g, partial) };
}

/** True when cell `c` touches the sea. */
export function touchesSea(
  g: Pick<Geography, "mesh" | "isLand" | "elevation">,
  c: number,
): boolean {
  const m = g.mesh;
  for (let k = m.neighborStart[c]!; k < m.neighborStart[c + 1]!; k++) {
    const nb = m.neighborList[k]!;
    if (g.isLand[nb] !== 1 && g.elevation[nb]! < 0) return true;
  }
  return false;
}
