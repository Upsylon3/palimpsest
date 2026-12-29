import { stateAt, type FlatWorld } from "@palimpsest/core";
import { createPaperPattern } from "../map/atlas/paper.js";
import { renderTile } from "../map/atlas/render-tile.js";
import type { AtlasScene } from "../map/atlas/scene.js";
import { context2d } from "../map/canvas.js";
import type { OverlayScene } from "../map/overlay/overlay-scene.js";
import { renderOverlayTile } from "../map/overlay/render-overlay.js";
import { FIRST_STYLE, lookOf } from "../map/style.js";
import { TILE_SIZE, baseScale } from "../map/tiles.js";

/** The level whose tiles make the picture: two by two of them over the map's longer side. */
const LEVEL = 1;

/**
 * The whole map in the present as a small picture (a data URL), painted whatever style the reader
 * likes, since the realms' colours are all that shows at that size. It is drawn in the worker with
 * the map's own tiles; null where a worker cannot draw.
 */
export async function drawPicture(
  world: FlatWorld,
  scene: AtlasScene,
  overlay: OverlayScene,
): Promise<string | null> {
  if (typeof OffscreenCanvas === "undefined") return null;
  const { width, height } = world.geography.mesh;
  const size = { width, height };
  const scale = baseScale(size) * 2 ** LEVEL;
  const picture = new OffscreenCanvas(Math.round(width * scale), Math.round(height * scale));
  const tile = new OffscreenCanvas(TILE_SIZE, TILE_SIZE);
  const [onto, ctx] = [context2d(picture), context2d(tile)];
  if (onto === null || ctx === null) return null;
  const state = stateAt(world.society.history, world.settings.historyYears);
  for (let ty = 0; ty < 2 ** LEVEL; ty++) {
    for (let tx = 0; tx < 2 ** LEVEL; tx++) {
      const key = { z: LEVEL, tx, ty };
      renderTile(ctx, scene, size, key, createPaperPattern(ctx), lookOf(FIRST_STYLE));
      onto.drawImage(tile, tx * TILE_SIZE, ty * TILE_SIZE);
      renderOverlayTile(ctx, overlay, world, state, key);
      onto.drawImage(tile, tx * TILE_SIZE, ty * TILE_SIZE);
    }
  }
  return dataUrlOf(await picture.convertToBlob({ type: "image/jpeg", quality: 0.85 }));
}

const dataUrlOf = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error ?? new Error("The picture could not be read"));
    reader.readAsDataURL(blob);
  });
