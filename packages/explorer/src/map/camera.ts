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

/** `v` held within [`lo`, `hi`]. */
export function clamp(v: number, lo: number, hi: number): number {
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

export interface Point {
  x: number;
  y: number;
}

/**
 * The camera after two pointers move from `before` to `after` (CSS px in the viewport): the scale
 * follows the ratio of the distances between them, within `lim`, and the world point that was
 * under the midpoint of `before` ends under the midpoint of `after`, so a pinch also pans.
 */
export function pinchCamera(
  c: Camera,
  vp: Viewport,
  before: readonly [Point, Point],
  after: readonly [Point, Point],
  lim: { min: number; max: number },
): Camera {
  const d0 = Math.hypot(before[0].x - before[1].x, before[0].y - before[1].y);
  const d1 = Math.hypot(after[0].x - after[1].x, after[0].y - after[1].y);
  const scale = d0 > 0 && d1 > 0 ? clamp(c.scale * (d1 / d0), lim.min, lim.max) : c.scale;
  const anchor = screenToWorld(
    c,
    vp,
    (before[0].x + before[1].x) / 2,
    (before[0].y + before[1].y) / 2,
  );
  const mx = (after[0].x + after[1].x) / 2;
  const my = (after[0].y + after[1].y) / 2;
  return {
    centerX: anchor.x - (mx - vp.widthCss / 2) / scale,
    centerY: anchor.y - (my - vp.heightCss / 2) / scale,
    scale,
  };
}

/** A rectangle of the map, km: its least x and y, then its greatest. */
export type Bounds = readonly [number, number, number, number];

/** How much of the viewport is covered from each side, CSS px. */
export interface Inset {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** What stays free between the land and the side of the viewport it moves toward, CSS px. */
const ASIDE_MARGIN = 12;

/**
 * The whole map, moved to the right so that `land` begins beside what covers the left side, as far
 * as the sea on the other side leaves room for that. It is as large as `fitCamera` has it.
 */
export function asideCamera(world: WorldSize, vp: Viewport, inset: Inset, land: Bounds): Camera {
  const fit = fitCamera(world, vp);
  const [west, east] = [land[0], land[2]].map((x) => worldToScreen(fit, vp, x, 0).sx);
  const room = vp.widthCss - inset.right - ASIDE_MARGIN - east!;
  const by = Math.max(0, Math.min(inset.left - west!, room));
  return { ...fit, centerX: fit.centerX - by / fit.scale };
}

/** The least of the map a flight to a place shows across, km: enough to see where it lies. */
export const CLOSEST_KM = 420;
/** The share of the uncovered part kept free on each side of what a flight shows. */
const FLIGHT_MARGIN = 0.1;

/**
 * The camera that shows `bounds` whole in the middle of the part of the viewport `inset` leaves
 * uncovered: as close as they fit, with a margin, but never with less than `CLOSEST_KM` in view.
 */
export function cameraFor(bounds: Bounds, vp: Viewport, inset: Inset, world: WorldSize): Camera {
  const [x0, y0, x1, y1] = bounds;
  const width = Math.max(1, vp.widthCss - inset.left - inset.right);
  const height = Math.max(1, vp.heightCss - inset.top - inset.bottom);
  const room = 1 - 2 * FLIGHT_MARGIN;
  const wanted = Math.min(
    (width * room) / Math.max(1, x1 - x0),
    (height * room) / Math.max(1, y1 - y0),
    Math.min(width, height) / CLOSEST_KM,
  );
  const lim = zoomLimits(world, vp);
  const scale = clamp(wanted, lim.min, lim.max);
  return {
    centerX: clamp((x0 + x1) / 2 - (inset.left - inset.right) / 2 / scale, 0, world.width),
    centerY: clamp((y0 + y1) / 2 - (inset.top - inset.bottom) / 2 / scale, 0, world.height),
    scale,
  };
}

/**
 * The way from one camera to another, for a time from 0 to 1: out and in again on one smooth curve
 * when they are far apart, so the eye keeps its bearings (van Wijk and Nuij, 2003).
 */
export function flightPath(from: Camera, to: Camera, vp: Viewport): (t: number) => Camera {
  const dx = to.centerX - from.centerX;
  const dy = to.centerY - from.centerY;
  const far = Math.hypot(dx, dy);
  // How wide a piece of the map is in view at each end, km.
  const w0 = vp.widthCss / from.scale;
  const w1 = vp.widthCss / to.scale;
  const at = (along: number, width: number): Camera => ({
    centerX: from.centerX + dx * along,
    centerY: from.centerY + dy * along,
    scale: vp.widthCss / width,
  });
  if (far < w0 * 1e-3) return (t) => (t >= 1 ? to : at(t, w0 * (w1 / w0) ** t));
  // 2 is the square of the curve's steepness: how much it zooms out for the distance it covers.
  const lean = (width: number, side: number): number => {
    const b = (w1 * w1 - w0 * w0 + side * 4 * far * far) / (4 * width * far);
    return Math.log(Math.sqrt(b * b + 1) - b);
  };
  const r0 = lean(w0, 1);
  const r1 = lean(w1, -1);
  return (t) => {
    if (t >= 1) return to;
    const r = r0 + (r1 - r0) * t;
    const along = (w0 / (2 * far)) * (Math.cosh(r0) * Math.tanh(r) - Math.sinh(r0));
    return at(along, (w0 * Math.cosh(r0)) / Math.cosh(r));
  };
}
