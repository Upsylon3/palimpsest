import type { FlatMeshData, MeshData } from "../geometry/mesh";
import type { Hydrology } from "../hydrology/hydrology";
import type { Plate } from "../terrain/plates";
import type { Land } from "../land/land";
import type { SimState } from "../history/simulate";
import type { Society } from "../history/types";
import type { ProvinceMap } from "../provinces/provinces";
import type { Landmass, WaterBody } from "./regions";
import type { ResolvedSettings } from "./settings";

/**
 * Everything the geography stages produce. Plain data only (typed arrays, numbers, strings and
 * arrays of records), so a world survives `structuredClone` and can be sent from a worker.
 */
export interface Geography {
  mesh: MeshData;
  /** 1 for dry land: elevation >= 0 and not a lake cell. */
  isLand: Uint8Array;
  /** m; negative below sea level. */
  elevation: Float32Array;
  plateOf: Uint16Array;
  plates: Plate[];
  /** Degrees. */
  latitude: Float64Array;
  /** Annual mean, °C. */
  temperature: Float32Array;
  /** mm/yr. */
  precipitation: Float32Array;
  hydrology: Hydrology;
  /** A `Biome` value per cell. */
  biome: Uint8Array;
  landmassOf: Int32Array;
  landmasses: Landmass[];
  waterBodyOf: Int32Array;
  waterBodies: WaterBody[];
  /** The cells that volcanoes stand on, ascending (`terrain/volcanoes.ts`). */
  volcanoes: Int32Array;
}

export interface World {
  generatorVersion: string;
  settings: ResolvedSettings;
  geography: Geography;
  land: Land;
  provinces: ProvinceMap;
  society: Society;
}

/**
 * What lies on a flat map: the lines, the plans and the app's map draw only that. Whoever takes a
 * `World` works on a planet, too.
 */
export type Flat<T extends { geography: Geography }> = T & { geography: FlatGeography };
export type FlatGeography = Geography & { mesh: FlatMeshData };
export type FlatWorld = Flat<World>;

/** The same world, known to be flat. */
export function asFlat<T extends { geography: Geography }>(world: T): Flat<T> {
  if (world.geography.mesh.kind !== "flat") throw new TypeError("a planet is not a flat map");
  return world as Flat<T>;
}

export type StageId =
  | "mesh"
  | "plates"
  | "elevation"
  | "erosion"
  | "climate"
  | "hydrology"
  | "biomes"
  | "regions"
  | "land"
  | "provinces"
  | "peoples"
  | "history";

/** The stages in the order they run. */
export const STAGES: readonly StageId[] = [
  "mesh",
  "plates",
  "elevation",
  "erosion",
  "climate",
  "hydrology",
  "biomes",
  "regions",
  "land",
  "provinces",
  "peoples",
  "history",
];

/**
 * What there is of a world in the making. These are the generator's own objects, not copies, and
 * it goes on working on `society` and `state`.
 */
export interface WorldSoFar {
  settings: ResolvedSettings;
  geography: Geography;
  land?: Land;
  provinces?: ProvinceMap;
  society?: Society;
  state?: SimState;
}

export interface ProgressEvent {
  stage: StageId;
  /** Position of `stage` in `STAGES`. */
  stageIndex: number;
  stageCount: number;
  /** Elevation after the "elevation" and "erosion" stages, for a live preview. */
  preview?: { elevation: Float32Array };
  /**
   * The cell mesh, on the "mesh" event: the same object that ends up in `world.geography.mesh`, so
   * a viewer can place the preview's values (indexed by cell) without waiting for the finished
   * world. A planet is laid twice: there the "mesh" event carries the wide cells of the first pass,
   * with their elevation as preview, and the "plates" event the final mesh.
   */
  mesh?: MeshData;
  /**
   * On the "history" stage's progress events, every 10 years: the year just simulated and the
   * length of the history. The stage's closing event carries none of the three.
   */
  year?: number;
  years?: number;
  /**
   * With `year`: the sentences (`describePlain`) of the notable events logged since the previous
   * report, at most 3 (the latest ones, oldest first). Empty when there were none.
   */
  ticker?: string[];
  /** From the "regions" event on. To be read, not changed, and only before the handler returns. */
  soFar?: WorldSoFar;
}

export interface InvariantViolation {
  code: string;
  message: string;
  cell?: number;
}
