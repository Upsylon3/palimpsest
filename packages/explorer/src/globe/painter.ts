import type { Viewport } from "../map/camera.js";
import type { GlobeColours } from "./colours.js";
import type { GlobeFaces } from "./faces.js";
import type { GlobeCamera } from "./globe-camera.js";
import type { GlobeLook } from "./look.js";
import { createCanvasPainter } from "./painter-canvas.js";
import { createGlPainter } from "./painter-gl.js";

/** Draws a planet as a globe, as often as it turns or the years go by. */
export interface GlobePainter {
  /** Takes the colours of another year or view. */
  colour(colours: GlobeColours): void;
  /** While the globe `isMoving` a picture may be a plainer one, for the next to come sooner. */
  draw(camera: GlobeCamera, vp: Viewport, look: GlobeLook, isMoving?: boolean): void;
  dispose(): void;
}

/** By the graphics card, or where there is none on a plain canvas with fewer px. */
export const createPainter = (canvas: HTMLCanvasElement, faces: GlobeFaces): GlobePainter =>
  createGlPainter(canvas, faces) ?? createCanvasPainter(canvas, faces);
