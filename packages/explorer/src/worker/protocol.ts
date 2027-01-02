import type {
  Atlas,
  FlatWorld,
  ProgressEvent,
  SaveProblem,
  Stories,
  World,
  WorldSettingsInput,
} from "@palimpsest/core";
import type { GlobeFaces } from "../globe/faces.js";
import type { AtlasScene } from "../map/atlas/scene.js";
import type { OverlayScene } from "../map/overlay/overlay-scene.js";
import type { Tints } from "../map/overlay/tints.js";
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

interface MadeOfAny {
  world: World;
  index: WorldIndex;
  stories: Stories;
}

/** A flat world with what its map draws. */
export interface MadeFlat extends MadeOfAny {
  shape: "flat";
  world: FlatWorld;
  scene: AtlasScene;
  overlay: OverlayScene;
}

/** A planet with what its globe draws, and how it is divided into sheets. */
export interface MadePlanet extends MadeOfAny {
  shape: "planet";
  faces: GlobeFaces;
  atlas: Atlas;
  /** The colours of realms, faiths and peoples, the same on the globe and on every sheet. */
  tints: Tints;
}

/** A world with what is drawn of it and what the pages read, built by this version whatever made it. */
export type MadeWorld = MadeFlat | MadePlanet;

/** Why a world is not kept: the browser has no room for it, or does not let the app keep any. */
export type StoreProblem = "full" | "refused";

/**
 * Why a world cannot be opened: its record is unusable, it is no longer kept (`gone`), or it reads
 * well and this version still cannot show it (`unreadable`).
 */
export type OpenProblem = SaveProblem | "gone" | "unreadable";

/**
 * From the worker: progress, then the world (`done`), then its entry once the worker has stored it
 * or found that it cannot (`kept`, with the `problem`), or else an `error`.
 */
export type FromWorker =
  | { type: "progress"; runId: number; event: StageProgress; show?: ShowPart[] }
  | { type: "done"; runId: number; made: MadeWorld }
  | { type: "kept"; runId: number; world: KeptWorld; problem?: StoreProblem }
  | { type: "error"; runId: number; message: string; problem?: OpenProblem };
