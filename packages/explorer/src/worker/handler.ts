import { findStories, generateWorld } from "@palimpsest/core";
import { buildWorldIndex } from "./index-build.js";
import { buildAtlasScene } from "../map/atlas/scene.js";
import { buildOverlayScene } from "../map/overlay/overlay-scene.js";
import type { FromWorker, StageProgress, ToWorker } from "./protocol.js";
import { buildPreviewLookup, samplePreview, type PreviewLookup } from "./preview.js";
import { transferablesOf } from "./transfer.js";

export type Post = (message: FromWorker, transfer: Transferable[]) => void;

/**
 * The worker's message handler, separate from the worker global so tests can drive it.
 * Progress messages carry no pipeline arrays (they are still in use); only the preview raster, a
 * fresh array, is transferred. The finished world, its scenes and its index are transferred whole.
 */
export function createHandler(post: Post): (message: ToWorker) => void {
  return (message) => {
    if (message.type !== "generate") return;
    const { runId, input } = message;
    try {
      let lookup: PreviewLookup | null = null;
      const world = generateWorld(input, (e) => {
        if (e.mesh) lookup = buildPreviewLookup(e.mesh);
        const event: StageProgress = {
          stage: e.stage,
          stageIndex: e.stageIndex,
          stageCount: e.stageCount,
        };
        if (e.year !== undefined && e.years !== undefined) {
          event.year = e.year;
          event.years = e.years;
          event.ticker = e.ticker ?? [];
        }
        if (e.preview && lookup) {
          const preview = samplePreview(lookup, e.preview.elevation);
          post({ type: "progress", runId, event, preview }, [preview.elevation.buffer]);
        } else {
          post({ type: "progress", runId, event }, []);
        }
      });
      // The last step: the screen shows "Drawing the map" once the core stages are done.
      const scene = buildAtlasScene(world);
      const overlay = buildOverlayScene(world, scene);
      const index = buildWorldIndex(world);
      post(
        { type: "done", runId, world, scene, overlay, index, stories: findStories(world) },
        transferablesOf({ world, scene, overlay, index }),
      );
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      post({ type: "error", runId, message: text }, []);
    }
  };
}
