import { NO_SHEET, offSheet, onSheet, type Frame, type Place } from "@palimpsest/core";
import { turnedFrom, turnedTo, type GlobeCamera } from "../globe/globe-camera.js";
import type { Camera, Viewport } from "../map/camera.js";

/**
 * The sheet of a land opens once so much of the planet is in view, in shares of its radius: 5,000 km
 * of one as large as the Earth. An open one closes only from 6,500 km on, a little more than all of
 * it, so that no view lies on the edge between the two.
 */
const OPENS_AT = 0.785;
const CLOSES_AT = 1.02;

/** How much of a planet is in view, the longer way, as a share of its radius. */
export const shareInView = (kmPerPx: number, vp: Viewport, radius: number): number =>
  (kmPerPx * Math.max(vp.widthCss, vp.heightCss)) / radius;

/**
 * The sheet for a view, null for the globe alone. `nearest` is the one whose lands lie nearest to
 * the middle of the view (`Atlas.sheetOf`), `open` the one shown now.
 */
export function sheetFor(
  c: Pick<GlobeCamera, "kmPerPx">,
  vp: Viewport,
  radius: number,
  nearest: number,
  open: number | null,
): number | null {
  const inView = shareInView(c.kmPerPx, vp, radius);
  if (nearest === NO_SHEET || inView > (open === null ? OPENS_AT : CLOSES_AT)) return null;
  return nearest;
}

const scaled = ({ x, y, z }: Place, k: number): Place => ({ x: x * k, y: y * k, z: z * k });

/** The view of a globe on a sheet: the same place in the middle, and as close. */
export function sheetCamera({ at, kmPerPx }: GlobeCamera, frame: Frame, radius: number): Camera {
  const { x, y } = onSheet(frame, radius, scaled(at, radius));
  return { centerX: x, centerY: y, scale: 1 / kmPerPx };
}

/** So far up and down from a point of a sheet lie those that tell which way is up, of the radius. */
const STEP = 1e-3;

/** The view of a sheet on the globe, which is turned as the sheet lies there. */
export function globeCamera(c: Camera, frame: Frame, radius: number): GlobeCamera {
  const placeOf = (down: number): Place =>
    scaled(offSheet(frame, radius, { x: c.centerX, y: c.centerY + down * radius }), 1 / radius);
  const [at, above, below] = [placeOf(0), placeOf(-STEP), placeOf(STEP)];
  const way = { x: above.x - below.x, y: above.y - below.y, z: above.z - below.z };
  return { at, up: turnedTo(at, way), kmPerPx: 1 / c.scale };
}

/** How far a view of the globe is turned from how a sheet lies there, radians, clockwise. */
export function rollOn(c: GlobeCamera, frame: Frame, radius: number): number {
  return turnedFrom(globeCamera(sheetCamera(c, frame, radius), frame, radius).up, c);
}
