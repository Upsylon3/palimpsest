import type { FlatGeography, FlatMeshData, FlatWorld, Sheet } from "@palimpsest/core";
import { buildAtlasScene, type TileScene } from "../map/atlas/scene.js";
import {
  buildOverlayLines,
  type FromPlanet,
  type OverlayLines,
} from "../map/overlay/overlay-scene.js";
import {
  createTileHandler,
  drawTileBitmap,
  type FromTileWorker,
  type ToTileWorker,
} from "../map/tile-worker.js";

/** What the map of a sheet is made from: of the records of its planet only where things lie. */
export interface SheetGround extends FromPlanet {
  mesh: FlatMeshData;
  geography: Omit<FlatGeography, "mesh">;
  settings: FlatWorld["settings"];
  provinceOf: Int32Array;
  /** How many provinces and realms the planet has. */
  provinces: number;
  /** The cell of each settlement. */
  settlements: Int32Array;
  canals: { id: number; course: number[] }[];
}

/** The ground of a sheet in parts that are each sent within a few ms. */
export function* partsOf({ world }: Sheet, planet: FromPlanet): Generator<Partial<SheetGround>> {
  const { mesh, ...geography } = world.geography;
  const { settlements, landmarks } = world.society.history;
  yield { mesh };
  yield { geography };
  yield {
    settings: world.settings,
    provinceOf: world.provinces.provinceOf,
    provinces: world.provinces.provinces.length,
    settlements: Int32Array.from(settlements, ({ cell }) => cell),
    canals: landmarks.flatMap(({ id, course }) => (course.length > 0 ? [{ id, course }] : [])),
    ...planet,
  };
}

/** As much of the sheet as its map is made from. */
function worldOf(ground: SheetGround): FlatWorld {
  const { mesh, geography, settings, provinceOf, settlements, canals } = ground;
  return {
    settings,
    geography: { ...geography, mesh },
    provinces: { provinceOf, provinces: { length: ground.provinces } },
    society: {
      history: {
        settlements: Array.from(settlements, (cell) => ({ cell })),
        landmarks: canals,
        routes: [],
      },
    },
  } as unknown as FlatWorld;
}

/**
 * To the worker of a sheet: the parts of its ground, then to make the map, once, then what a tile
 * worker is asked. `draws` tells whether the page takes tiles from a worker.
 */
export type ToSheetWorker =
  | { type: "part"; part: Partial<SheetGround> }
  | { type: "make"; draws: boolean }
  | Exclude<ToTileWorker, { type: "scene" }>;

/** From it: the map, with what its tiles are drawn from when the page draws them, and the tiles. */
export type FromSheetWorker =
  | { type: "made"; overlay: OverlayLines; scene: TileScene | null }
  | { type: "failed"; message: string }
  | Exclude<FromTileWorker, { type: "ready" }>;

/** The behaviour of a sheet's worker, apart from the worker itself: `later` as for the tiles. */
export function createSheetHandler(
  post: (message: FromSheetWorker, transfer: Transferable[]) => void,
  later: (step: () => void) => void,
  draw: typeof drawTileBitmap = drawTileBitmap,
): (message: ToSheetWorker) => void {
  const drawTiles = createTileHandler(
    (message, transfer) => message.type !== "ready" && post(message, transfer),
    later,
    draw,
  );
  let ground: Partial<SheetGround> = {};
  return (message) => {
    if (message.type === "part") {
      ground = { ...ground, ...message.part };
      return;
    }
    if (message.type !== "make") return drawTiles(message);
    try {
      const { ways, holder } = ground as SheetGround;
      const world = worldOf(ground as SheetGround);
      const { waters, ...scene } = buildAtlasScene(world);
      const overlay = buildOverlayLines(world, { waters, ...scene }, undefined, { ways, holder });
      const { width, height } = world.geography.mesh;
      ground = {};
      if (message.draws) drawTiles({ type: "scene", scene, size: { width, height } });
      // Many small lines are sent faster as copies.
      post({ type: "made", overlay, scene: message.draws ? null : scene }, []);
    } catch (error) {
      post({ type: "failed", message: error instanceof Error ? error.message : String(error) }, []);
    }
  };
}
