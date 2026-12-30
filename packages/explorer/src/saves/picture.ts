import { stateAt } from "@palimpsest/core";
import { NO_COLOURS, provinceColours } from "../globe/colours.js";
import { globeLimits, globeOver } from "../globe/globe-camera.js";
import { homeOf } from "../globe/home.js";
import { createCanvasPainter } from "../globe/painter-canvas.js";
import { createPaperPattern } from "../map/atlas/paper.js";
import { renderTile } from "../map/atlas/render-tile.js";
import { context2d } from "../map/canvas.js";
import { huesOf } from "../map/overlay/overlay-scene.js";
import { PAPER } from "../map/overlay/palette.js";
import { politicalColouring, renderOverlayTile } from "../map/overlay/render-overlay.js";
import { FIRST_STYLE, lookOf } from "../map/style.js";
import { TILE_SIZE, baseScale } from "../map/tiles.js";
import type { MadeFlat, MadePlanet, MadeWorld } from "../worker/protocol.js";

/** The level whose tiles make the picture: two by two of them over the map's longer side. */
const LEVEL = 1;

/** The size of a planet's, px: the shape is that of a standard map. */
const [WIDTH, HEIGHT] = [512, 328];

/**
 * The whole map or globe in the present as a small picture (a data URL), painted whatever style the
 * reader likes, since the realms' colours are all that shows at that size. Null where a worker
 * cannot draw.
 */
export async function drawPicture(made: MadeWorld): Promise<string | null> {
  if (typeof OffscreenCanvas === "undefined") return null;
  const picture = made.shape === "flat" ? mapPicture(made) : globePicture(made);
  if (picture === null) return null;
  return dataUrlOf(await picture.convertToBlob({ type: "image/jpeg", quality: 0.85 }));
}

/** Drawn with the map's own tiles. */
function mapPicture({ world, scene, overlay }: MadeFlat): OffscreenCanvas | null {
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
  return picture;
}

/** The globe as it opens, on paper. */
function globePicture({ world, faces, atlas, tints }: MadePlanet): OffscreenCanvas | null {
  const globe = new OffscreenCanvas(WIDTH, HEIGHT);
  const painter = createCanvasPainter(globe, faces);
  const state = stateAt(world.society.history, world.settings.historyYears);
  const colouring = politicalColouring(huesOf(world, tints), state);
  painter.colour({ ...NO_COLOURS, regions: provinceColours(colouring, state) });
  const vp = { widthCss: WIDTH, heightCss: HEIGHT, dpr: 1 };
  const { farthest } = globeLimits(vp, faces.radius);
  const look = { kind: colouring.kind, style: FIRST_STYLE, under: null, isAlone: false, lit: null };
  painter.draw(globeOver(homeOf(world, atlas, faces), farthest), vp, look);
  painter.dispose();
  // Beside the ball it is clear, which would come out black.
  const picture = new OffscreenCanvas(WIDTH, HEIGHT);
  const onto = context2d(picture);
  if (onto === null) return null;
  onto.fillStyle = PAPER;
  onto.fillRect(0, 0, WIDTH, HEIGHT);
  onto.drawImage(globe, 0, 0);
  return picture;
}

const dataUrlOf = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error ?? new Error("The picture could not be read"));
    reader.readAsDataURL(blob);
  });
