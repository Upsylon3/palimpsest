import type { ProgressEvent, World, WorldSettingsInput } from "@palimpsest/core";
import type { AtlasScene } from "../map/atlas/scene.js";

/** The core progress event without its arrays: those stay in the worker. */
export type StageProgress = Omit<ProgressEvent, "mesh" | "preview">;

/** Elevation of the world sampled on a pixel grid, so the screen only has to paint it. */
export interface PreviewRaster {
  width: number;
  height: number;
  elevation: Float32Array;
}

export type ToWorker = { type: "generate"; runId: number; input: WorldSettingsInput };

export type FromWorker =
  | { type: "progress"; runId: number; event: StageProgress; preview?: PreviewRaster }
  | { type: "done"; runId: number; world: World; scene: AtlasScene | null }
  | { type: "error"; runId: number; message: string };
