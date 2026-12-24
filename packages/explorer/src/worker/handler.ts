import {
  SaveError,
  decodeWorld,
  encodeWorld,
  findStories,
  generateWorld,
  type World,
  type WorldSettingsInput,
} from "@palimpsest/core";
import { buildWorldIndex } from "./index-build.js";
import { buildAtlasScene } from "../map/atlas/scene.js";
import { buildOverlayScene } from "../map/overlay/overlay-scene.js";
import { readWorldFile, type WorldFile } from "../saves/files.js";
import { keptWorldOf, type KeptWorld } from "../saves/kept-world.js";
import { pack, unpack } from "../saves/pack.js";
import { drawPicture } from "../saves/picture.js";
import type {
  FromWorker,
  MadeWorld,
  OpenProblem,
  PreviewRaster,
  StageProgress,
  ToWorker,
  WorldSource,
} from "./protocol.js";
import { buildPreviewLookup, samplePreview, type PreviewLookup } from "./preview.js";
import { transferablesOf } from "./transfer.js";

export type Post = (message: FromWorker, transfer: Transferable[]) => void;

/** What the worker needs of the store of kept worlds (`saves/store.ts`). */
export type WorldStore = Pick<
  typeof import("../saves/store.js"),
  "findWorld" | "readRecord" | "changeWorld" | "keepWorld"
>;

/** Why a world that was once made could not be opened. */
class OpenError extends Error {
  constructor(
    readonly problem: OpenProblem,
    message: string,
  ) {
    super(message);
  }
}

/**
 * The worker's message handler, separate from the worker global so tests can drive it.
 * Progress messages carry no pipeline arrays (they are still in use); only the preview raster, a
 * fresh array, is transferred. The finished world and its scenes are copied to the page, which
 * shows them at once: the worker still needs its own to store the world.
 */
export function createHandler(post: Post, store: WorldStore): (message: ToWorker) => Promise<void> {
  return async ({ runId, source }) => {
    let made: MadeWorld;
    let entry: KeptWorld;
    let details: WorldFile["details"] = [];
    try {
      if (source.from === "seed") {
        const world = generate(source.input, (event, preview) =>
          preview
            ? post({ type: "progress", runId, event, preview }, [preview.elevation.buffer])
            : post({ type: "progress", runId, event }, []),
        );
        made = prepare(world);
        entry = keptWorldOf(world);
      } else {
        const file = await read(source, store);
        made = await open(file.packed);
        entry = keptWorldOf(made.world, file.name);
        details = file.details ?? [];
      }
      post({ type: "done", runId, ...made }, transferablesOf(made.index));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const told = error instanceof SaveError || error instanceof OpenError;
      post({ type: "error", runId, message, ...(told ? { problem: error.problem } : {}) }, []);
      return;
    }
    try {
      if (source.from === "kept") {
        await store.changeWorld(entry.id, { opened: entry.opened });
        entry = (await store.findWorld(entry.id)) ?? entry;
      } else {
        // A world without its picture is better than no world.
        entry.picture = await drawPicture(made.world, made.scene, made.overlay).catch(() => null);
        const opened = await Promise.all(
          details.map(async ({ settlement, packed }) => ({
            settlement,
            packed: await packed.arrayBuffer(),
          })),
        );
        entry = await store.keepWorld(entry, await pack(encodeWorld(made.world)), opened);
      }
    } catch (error) {
      // The map is there all the same. Save tries again, and tells the reader when it cannot.
      console.warn("Palimpsest: this world is not kept", error);
    }
    post({ type: "kept", runId, world: entry }, []);
  };
}

type Progress = (event: StageProgress, preview?: PreviewRaster) => void;

/** Makes a world from its settings, telling the page how far it is. */
function generate(input: WorldSettingsInput, onProgress: Progress): World {
  let lookup: PreviewLookup | null = null;
  return generateWorld(input, (e) => {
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
    if (e.preview && lookup) onProgress(event, samplePreview(lookup, e.preview.elevation));
    else onProgress(event);
  });
}

/** The packed record of a world that was made before, and what else a file says of it. */
async function read(
  source: Exclude<WorldSource, { from: "seed" }>,
  store: WorldStore,
): Promise<Partial<Omit<WorldFile, "packed">> & { packed: BlobPart }> {
  if (source.from === "file") return readWorldFile(source.file);
  const packed = await store.readRecord(source.id);
  if (packed === null) throw new OpenError("gone", "The world is no longer kept");
  return { packed };
}

async function open(packed: BlobPart): Promise<MadeWorld> {
  const world = decodeWorld(await unpack(packed));
  try {
    return prepare(world);
  } catch (error) {
    console.error(error);
    throw new OpenError("unreadable", "This version cannot show the world");
  }
}

/** The last step: the screen shows "Drawing the map" once the core stages are done. */
function prepare(world: World): MadeWorld {
  const scene = buildAtlasScene(world);
  const overlay = buildOverlayScene(world, scene);
  return { world, scene, overlay, index: buildWorldIndex(world), stories: findStories(world) };
}
