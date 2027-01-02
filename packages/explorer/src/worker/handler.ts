import {
  SaveError,
  asFlat,
  decodeWorld,
  findStories,
  generateWorld,
  isRound,
  piecesOf,
  planAtlas,
  type World,
} from "@palimpsest/core";
import { buildWorldIndex } from "./index-build.js";
import { paintFaces } from "../globe/faces.js";
import { buildAtlasScene } from "../map/atlas/scene.js";
import { buildOverlayScene } from "../map/overlay/overlay-scene.js";
import { TINTS } from "../map/overlay/palette.js";
import { giveTints } from "../map/overlay/tints.js";
import { readWorldFile, type WorldFile } from "../saves/files.js";
import { keptWorldOf, type KeptWorld } from "../saves/kept-world.js";
import { pack, unpack } from "../saves/pack.js";
import { drawPicture } from "../saves/picture.js";
import { isFull } from "../saves/store.js";
import type {
  FromWorker,
  MadeWorld,
  OpenProblem,
  StageProgress,
  StoreProblem,
  ToWorker,
  WorldSource,
} from "./protocol.js";
import { showParts, type MadeEarly, type ShowPart } from "./show-parts.js";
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
 * Progress messages carry no pipeline arrays (they are still in use); what the show draws is made
 * for the page, and transferred but for the atlas's lines. The finished world and what is drawn of
 * it are handed over to the page: a copy would take their memory twice more, 0.2 GB for a deep world
 * and 0.7 GB for a planet. So what the worker stores of the world is packed before.
 */
export function createHandler(post: Post, store: WorldStore): (message: ToWorker) => Promise<void> {
  return async ({ runId, source }) => {
    let made: MadeWorld;
    let entry: KeptWorld;
    let details: WorldFile["details"] = [];
    let taken: Taken | null = null;
    try {
      if (source.from === "seed") {
        const early: MadeEarly = {};
        const world = generate(source, early, (event, show) =>
          post({ type: "progress", runId, event, ...(show ? { show } : {}) }, transferOf(show)),
        );
        made = prepare(world, early);
        entry = keptWorldOf(world);
        taken = await take(made, () => pack(piecesOf(world)));
      } else if (source.from === "file") {
        const file = await readWorldFile(source.file);
        made = await open(file.packed);
        entry = keptWorldOf(made.world, file.name);
        details = file.details;
        // It is packed already.
        taken = await take(made, () => file.packed.arrayBuffer());
      } else {
        const packed = await store.readRecord(source.id);
        if (packed === null) throw new OpenError("gone", "The world is no longer kept");
        made = await open(packed);
        entry = keptWorldOf(made.world);
      }
      post({ type: "done", runId, made }, transferablesOf(made));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const told = error instanceof SaveError || error instanceof OpenError;
      post({ type: "error", runId, message, ...(told ? { problem: error.problem } : {}) }, []);
      return;
    }
    let problem: StoreProblem | null = null;
    try {
      if (source.from === "kept") {
        await store.changeWorld(entry.id, { opened: entry.opened });
        entry = (await store.findWorld(entry.id)) ?? entry;
      } else {
        if (taken === null) throw new Error("Its record could not be made");
        entry.picture = taken.picture;
        const opened = await Promise.all(
          details.map(async ({ settlement, packed }) => ({
            settlement,
            packed: await packed.arrayBuffer(),
          })),
        );
        entry = await store.keepWorld(entry, taken.packed, opened);
      }
    } catch (error) {
      // The map is there all the same. Save tries again, and tells the reader when it cannot.
      console.warn("Palimpsest: this world is not kept", error);
      if (source.from !== "kept") problem = taken === null || isFull(error) ? "full" : "refused";
    }
    post({ type: "kept", runId, world: entry, ...(problem === null ? {} : { problem }) }, []);
  };
}

/** What is kept of a world: its packed record and its picture. */
interface Taken {
  packed: ArrayBuffer;
  picture: string | null;
}

/** Null when it fails: the world is shown all the same. */
async function take(made: MadeWorld, packed: () => Promise<ArrayBuffer>): Promise<Taken | null> {
  // A world without its picture is better than no world.
  const picture = await drawPicture(made).catch(() => null);
  try {
    return { packed: await packed(), picture };
  } catch (error) {
    console.error(error);
    return null;
  }
}

type Progress = (event: StageProgress, show?: ShowPart[]) => void;

/** The buffers that are the show's alone: its lines belong to the scene. */
const transferOf = (show: ShowPart[] = []): Transferable[] =>
  transferablesOf(show.filter((part) => part.kind !== "lines"));

/** Makes a world from its settings, telling the page how far it is and what there is to show. */
function generate(
  { input, level }: Extract<WorldSource, { from: "seed" }>,
  early: MadeEarly,
  onProgress: Progress,
): World {
  const partsOf = level === undefined ? null : showParts(level, early);
  return generateWorld(input, (e) => {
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
    const show = partsOf?.(e);
    if (show && show.length > 0) onProgress(event, show);
    else onProgress(event);
  });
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

/** So many dots lie along each side of a globe's faces: 5 km apart, and 2 on a tiny planet. */
const FACE_DOTS = { planet: 2048, "tiny-planet": 512 };

/** The last step: the screen shows "Drawing the map" once the core stages are done. */
function prepare(world: World, early: MadeEarly = {}): MadeWorld {
  const { size } = world.settings;
  const told = { index: buildWorldIndex(world), stories: findStories(world) };
  if (isRound(size)) {
    const faces = paintFaces(world, FACE_DOTS[size]);
    const tints = giveTints(world, TINTS.length);
    return { shape: "planet", world, faces, atlas: planAtlas(world), tints, ...told };
  }
  const flat = asFlat(world);
  const scene = early.scene ?? buildAtlasScene(flat);
  const overlay = buildOverlayScene(flat, scene, early.borders);
  return { shape: "flat", world: flat, scene, overlay, ...told };
}
