import type { Camera, Viewport } from "../camera.js";

/** CSS px: a vertex nearer than this to the last one drawn is left out. */
const MIN_STEP_PX = 1.5;

/** The km of the map in CSS px of one camera, with lines through them. */
export interface Screen {
  x(km: number): number;
  y(km: number): number;
  /**
   * Adds a line through points (x,y in km) to the path. A vertex within MIN_STEP_PX of the last one
   * drawn is skipped (the last vertex never is): at fit a coast has far more vertices than pixels.
   */
  line(points: Float32Array): void;
}

export function screenOf(ctx: CanvasRenderingContext2D, camera: Camera, vp: Viewport): Screen {
  const { scale } = camera;
  const x = (km: number): number => vp.widthCss / 2 + (km - camera.centerX) * scale;
  const y = (km: number): number => vp.heightCss / 2 + (km - camera.centerY) * scale;
  return {
    x,
    y,
    line: (points) => {
      let lx = x(points[0]!);
      let ly = y(points[1]!);
      ctx.moveTo(lx, ly);
      const last = points.length - 2;
      for (let i = 2; i <= last; i += 2) {
        const px = x(points[i]!);
        const py = y(points[i + 1]!);
        if (i < last && Math.abs(px - lx) + Math.abs(py - ly) < MIN_STEP_PX) continue;
        ctx.lineTo(px, py);
        lx = px;
        ly = py;
      }
    },
  };
}
