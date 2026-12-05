/**
 * The map camera. The world is measured in km, the screen in CSS px; `scale` is CSS px per km.
 * The camera centre is the world point shown in the middle of the viewport.
 */
export interface Camera {
  centerX: number;
  centerY: number;
  scale: number;
}

export interface Viewport {
  widthCss: number;
  heightCss: number;
  /** Device pixels per CSS pixel. Tiles are sized in device px; the camera never uses it. */
  dpr: number;
}

export interface WorldSize {
  width: number;
  height: number;
}

/** The largest zoom: 12 CSS px per km. */
export const MAX_SCALE = 12;

/** The scale at which the whole map just fits the viewport. */
function fitScale(world: WorldSize, vp: Viewport): number {
  return Math.min(vp.widthCss / world.width, vp.heightCss / world.height);
}

export function fitCamera(world: WorldSize, vp: Viewport): Camera {
  return { centerX: world.width / 2, centerY: world.height / 2, scale: fitScale(world, vp) };
}

/** The smallest zoom shows a little more than the whole map (0.9 x the fit scale). */
export function zoomLimits(world: WorldSize, vp: Viewport): { min: number; max: number } {
  const min = 0.9 * fitScale(world, vp);
  return { min, max: Math.max(MAX_SCALE, min) };
}

export function screenToWorld(
  c: Camera,
  vp: Viewport,
  sx: number,
  sy: number,
): { x: number; y: number } {
  return {
    x: c.centerX + (sx - vp.widthCss / 2) / c.scale,
    y: c.centerY + (sy - vp.heightCss / 2) / c.scale,
  };
}

export function worldToScreen(
  c: Camera,
  vp: Viewport,
  x: number,
  y: number,
): { sx: number; sy: number } {
  return {
    sx: vp.widthCss / 2 + (x - c.centerX) * c.scale,
    sy: vp.heightCss / 2 + (y - c.centerY) * c.scale,
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/** Zooms by `factor` about a screen point, which keeps the world point under it fixed. */
export function zoomAt(
  c: Camera,
  vp: Viewport,
  sx: number,
  sy: number,
  factor: number,
  lim: { min: number; max: number },
): Camera {
  const scale = clamp(c.scale * factor, lim.min, lim.max);
  if (scale === c.scale) return c;
  const p = screenToWorld(c, vp, sx, sy);
  return {
    centerX: p.x - (sx - vp.widthCss / 2) / scale,
    centerY: p.y - (sy - vp.heightCss / 2) / scale,
    scale,
  };
}

/**
 * Moves the content by (dxCss, dyCss) CSS px, like a drag: a drag to the right moves the
 * centre left. The centre stays inside the map rectangle.
 */
export function panBy(c: Camera, dxCss: number, dyCss: number, world: WorldSize): Camera {
  return {
    centerX: clamp(c.centerX - dxCss / c.scale, 0, world.width),
    centerY: clamp(c.centerY - dyCss / c.scale, 0, world.height),
    scale: c.scale,
  };
}
