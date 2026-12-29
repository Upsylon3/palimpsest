import {
  GENERATOR_VERSION,
  generateWorld,
  meshFromData,
  stateAt,
  worldName,
  type FlatWorld,
  type YearState,
} from "@palimpsest/core";
import { createPaperPattern } from "../../map/atlas/paper.js";
import { renderTile } from "../../map/atlas/render-tile.js";
import { buildAtlasScene } from "../../map/atlas/scene.js";
import type { Camera, Viewport } from "../../map/camera.js";
import { placeAt } from "../../map/labels/at.js";
import { canvasMeasure, drawLabels } from "../../map/labels/draw-labels.js";
import { buildOverlayScene } from "../../map/overlay/overlay-scene.js";
import { renderOverlayTile } from "../../map/overlay/render-overlay.js";
import { FIRST_STYLE, lookOf } from "../../map/style.js";
import { TILE_SIZE, tileLevel, tileSizeKm, visibleTiles, type TileKey } from "../../map/tiles.js";
import { CUTS, FIRST_MAP, pictureFile, type Cut } from "./first-map.js";

/** What each cut shows, and how large it is. */
const FRAMES: Record<Cut, { camera: Camera; vp: Viewport }> = {
  wide: {
    camera: { centerX: 2660, centerY: 1640, scale: 0.37 },
    vp: { widthCss: 1280, heightCss: 800, dpr: 2 },
  },
  narrow: {
    camera: { centerX: 3250, centerY: 1560, scale: 0.25 },
    vp: { widthCss: 430, heightCss: 520, dpr: 2.4 },
  },
};
const QUALITY = 0.68;

const canvasOf = (width: number, height: number): CanvasRenderingContext2D => {
  const canvas = Object.assign(document.createElement("canvas"), { width, height });
  return canvas.getContext("2d")!;
};

/**
 * Draws the pictures of the first screen with the map's own tiles and names: the name of each
 * file, and its data as a data URL. It is no part of the app: the test page offers it to
 * `scripts/first-map.mjs`.
 */
export function* drawFirstMap(): Generator<{ file: string; data: string }> {
  const world = generateWorld({ seed: FIRST_MAP.seed, size: "standard" });
  const name = worldName(world);
  const generator: string = GENERATOR_VERSION;
  if (name !== FIRST_MAP.name || generator !== FIRST_MAP.version)
    throw new Error(
      `first-map.ts must say: name "${name}", version "${generator}", ` +
        "and years and frames that still suit the world",
    );
  const atlas = buildAtlasScene(world);
  const overlay = buildOverlayScene(world, atlas);
  const { width, height } = world.geography.mesh;
  const size = { width, height };
  const tile = canvasOf(TILE_SIZE, TILE_SIZE);
  const paper = createPaperPattern(tile);
  for (const cut of CUTS) {
    const { camera, vp } = FRAMES[cut];
    const scale = camera.scale * vp.dpr;
    const picture = canvasOf(vp.widthCss * vp.dpr, vp.heightCss * vp.dpr);
    const at = (km: number, middle: number, all: number): number =>
      Math.round((km - middle) * scale + all / 2);
    const lay = (draw: (key: TileKey) => boolean | void): void => {
      for (const key of visibleTiles(camera, vp, size, true)) {
        if (draw(key) === false) continue;
        const km = tileSizeKm(key.z, size);
        const [x0, x1] = [0, 1].map((k) =>
          at((key.tx + k) * km, camera.centerX, picture.canvas.width),
        ) as [number, number];
        const [y0, y1] = [0, 1].map((k) =>
          at((key.ty + k) * km, camera.centerY, picture.canvas.height),
        ) as [number, number];
        picture.drawImage(tile.canvas, x0, y0, x1 - x0, y1 - y0);
      }
    };
    for (const year of FIRST_MAP.years) {
      const state = stateAt(world.society.history, year);
      lay((key) => renderTile(tile, atlas, size, key, paper, lookOf(FIRST_STYLE)));
      lay((key) => renderOverlayTile(tile, overlay, world, state, key, vp.dpr));
      const measure = canvasMeasure();
      const level = tileLevel(camera.scale, vp.dpr, size);
      const names = placeAt(world, overlay, state, level, vp.dpr, camera.scale, measure);
      picture.save();
      picture.scale(vp.dpr, vp.dpr);
      drawLabels(picture, names, camera, [], vp, undefined, inRealm(world, state));
      picture.restore();
      const data = picture.canvas.toDataURL("image/webp", QUALITY);
      yield { file: pictureFile(cut, year), data };
    }
  }
}

/** Whether a point lies in a realm; null where it is in none. */
const inRealm = (world: FlatWorld, state: YearState) => {
  const mesh = meshFromData(world.geography.mesh);
  return (realm: number, x: number, y: number): boolean | null => {
    const province = world.provinces.provinceOf[mesh.cellAt(x, y)] ?? -1;
    const owner = province < 0 ? -1 : (state.provinceOwner[province] ?? -1);
    return owner < 0 ? null : owner === realm;
  };
};
