import type { MeshData } from "../geometry/mesh";
import type { Hydrology } from "../hydrology/hydrology";
import type { Plate } from "../terrain/plates";
import type { Land } from "../land/land";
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
}

export interface World {
  generatorVersion: string;
  settings: ResolvedSettings;
  geography: Geography;
  land: Land;
  provinces: ProvinceMap;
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
  | "provinces";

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
];

export interface ProgressEvent {
  stage: StageId;
  /** Position of `stage` in `STAGES`. */
  stageIndex: number;
  stageCount: number;
  /** Elevation after the "elevation" and "erosion" stages, for a live preview. */
  preview?: { elevation: Float32Array };
  /**
   * The cell mesh, on the "mesh" event only. It is the same object that ends up in
   * `world.geography.mesh`, so a viewer can place the preview's values (indexed by cell) without
   * waiting for the finished world.
   */
  mesh?: MeshData;
}

export interface InvariantViolation {
  code: string;
  message: string;
  cell?: number;
}
