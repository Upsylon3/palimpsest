import { fitCamera, worldToScreen, type WorldSize } from "../../map/camera.js";
import { baseScale, tileLevel } from "../../map/tiles.js";

/** Where the world lies in the show: just where the finished map opens. Lengths are canvas px. */
export interface Place {
  size: WorldSize;
  /** The tile level the finished map opens at. */
  level: number;
  /** The canvas over the whole window. */
  width: number;
  height: number;
  /** Px per km, and the px of the world's corner. */
  scale: number;
  left: number;
  top: number;
  /** One px of the atlas's own drawing, and one of the overlay's, which grows with the screen's. */
  basePx: number;
  overlayPx: number;
  /** Canvas px per CSS px. */
  density: number;
}

/** The most px of the canvas: on a very large screen the show is a little coarser than the map. */
const MOST_PX = 5e6;

export function placeOf(size: WorldSize, widthCss: number, heightCss: number, dpr: number): Place {
  const vp = { widthCss: Math.max(1, widthCss), heightCss: Math.max(1, heightCss), dpr };
  const camera = fitCamera(size, vp);
  const level = tileLevel(camera.scale, dpr, size);
  const density = Math.min(dpr, Math.sqrt(MOST_PX / (vp.widthCss * vp.heightCss)));
  const corner = worldToScreen(camera, vp, 0, 0);
  const scale = camera.scale * density;
  const basePx = scale / (baseScale(size) * 2 ** level);
  return {
    size,
    level,
    width: Math.round(vp.widthCss * density),
    height: Math.round(vp.heightCss * density),
    scale,
    left: corner.sx * density,
    top: corner.sy * density,
    basePx,
    overlayPx: basePx * dpr,
    density,
  };
}

/** A blank canvas in the page with its context. */
export function layer(
  width: number,
  height: number,
  settings?: CanvasRenderingContext2DSettings,
): CanvasRenderingContext2D {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", settings);
  if (!ctx) throw new Error("A 2D canvas is not available");
  return ctx;
}
