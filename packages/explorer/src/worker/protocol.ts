import type {
  FlatWorld,
  ProgressEvent,
  SaveProblem,
  Stories,
  WorldSettingsInput,
} from "@palimpsest/core";
import type { AtlasScene } from "../map/atlas/scene.js";
import type { OverlayScene } from "../map/overlay/overlay-scene.js";
import type { KeptWorld } from "../saves/kept-world.js";
import type { WorldIndex } from "./index-build.js";
import type { ShowPart } from "./show-parts.js";

/**
 * The core progress event without its arrays: those stay in the worker. During the history stage
 * it also carries `year`, `years` and the `ticker` lines of the decade just simulated.
 */
export type StageProgress = Omit<ProgressEvent, "mesh" | "preview" | "soFar">;

/**
 * What a world comes from: its seed, its record among the worlds kept in this browser, or a file.
 * With `level`, the tile level of the whole map in the reader's window, the worker also tells what
 * the show of a world in the making draws.
 */
export type WorldSource =
  | { from: "seed"; input: WorldSettingsInput; level?: number }
  | { from: "kept"; id: string }
  | { from: "file"; file: Blob };

export type ToWorker = { runId: number; source: WorldSource };

/** A world with what the map draws and the pages read, built by this version whatever made it. */
export interface MadeWorld {
  world: FlatWorld;
  scene: AtlasScene;
  overlay: OverlayScene;
  index: WorldIndex;
  stories: Stories;
}

/**
 * Why a world cannot be opened: its record is unusable, it is no longer kept (`gone`), or it reads
 * well and this version still cannot show it (`unreadable`).
 */
export type OpenProblem = SaveProblem | "gone" | "unreadable";

/**
 * From the worker: progress, then the world (`done`), then its entry once the worker has stored it
 * or found that it cannot (`kept`), or else an `error`.
 */
export type FromWorker =
  | { type: "progress"; runId: number; event: StageProgress; show?: ShowPart[] }
  | ({ type: "done"; runId: number } & MadeWorld)
  | { type: "kept"; runId: number; world: KeptWorld }
  | { type: "error"; runId: number; message: string; problem?: OpenProblem };
