import { offSheet, onSheet, type Frame, type Place } from "@palimpsest/core";
import {
  dragGlobe,
  globeLimits,
  globeOver,
  isUpright,
  placeUnder,
  rolled,
  screenOf,
  stepGlobe,
  zoomGlobe,
  type GlobeCamera,
} from "../globe/globe-camera.js";
import {
  MAX_SCALE,
  panBy,
  screenToWorld,
  within,
  worldToScreen,
  zoomAt,
  type Camera,
  type Point,
  type Viewport,
} from "../map/camera.js";
import { globeCamera, rollOn, sheetCamera } from "./passing.js";

/** What a hand does to the view of a planet, at points of the view in CSS px. */
export interface Steering {
  /** What is under a point, on the unit sphere; null beside the globe. */
  placeAt(c: GlobeCamera, on: Point): Place | null;
  /** Where a place of the unit sphere is seen; null on the far side of the globe. */
  pointOf(c: GlobeCamera, place: Place): Point | null;
  /** What was held at `from` is at `to`. */
  drag(c: GlobeCamera, from: Point, to: Point): GlobeCamera;
  /** Closer by a factor, or farther; what is under `on` stays there. */
  zoom(c: GlobeCamera, on: Point, factor: number): GlobeCamera;
  /** What lies so far to the right and up comes to the middle. */
  step(c: GlobeCamera, right: number, up: number): GlobeCamera;
  /** The view as it lies when nobody holds it: the same one if it does. */
  righted(c: GlobeCamera): GlobeCamera;
  /** The closest it gets. */
  kmPerPx: number;
}

/** The reader holds the globe itself. At rest north is up. */
export const steeringBall = (vp: Viewport, radius: number): Steering => ({
  placeAt: (c, on) => placeUnder(c, vp, radius, on),
  pointOf: (c, place) => screenOf(c, vp, radius, place),
  drag: (c, from, to) => dragGlobe(c, vp, radius, from, to),
  zoom: (c, on, factor) => zoomGlobe(c, vp, radius, on, factor),
  step: (c, right, up) => stepGlobe(c, radius, right, up),
  righted: (c) => (isUpright(c) ? c : globeOver(c.at, c.kmPerPx)),
  kmPerPx: globeLimits(vp, radius).closest,
});

/** A sheet turned less than this lies upright, radians. */
const UPRIGHT = 1e-6;

/** The reader moves the sheet that lies over the globe, and stays on it. At rest it lies upright. */
export function steeringOn(frame: Frame, vp: Viewport, radius: number): Steering {
  const limits = { min: 1 / globeLimits(vp, radius).farthest, max: MAX_SCALE };
  const [midX, midY] = [vp.widthCss / 2, vp.heightCss / 2];
  /** A point turned about the middle of the view, radians, clockwise. */
  const turned = ({ x, y }: Point, by: number): Point => {
    const [dx, dy, c, s] = [x - midX, y - midY, Math.cos(by), Math.sin(by)];
    return { x: midX + c * dx - s * dy, y: midY + s * dx + c * dy };
  };
  /** Where a point of the view would be if the sheet lay upright, turned as it is. */
  const straight = (on: Point, roll: number): Point => turned(on, -roll);
  /** The view moved as a flat map is. It stays turned as it was. */
  const moved = (c: GlobeCamera, move: (flat: Camera, roll: number) => Camera): GlobeCamera => {
    const roll = rollOn(c, frame, radius);
    return rolled(globeCamera(move(sheetCamera(c, frame, radius), roll), frame, radius), roll);
  };
  return {
    placeAt(c, on) {
      const { x, y } = straight(on, rollOn(c, frame, radius));
      const place = offSheet(frame, radius, screenToWorld(sheetCamera(c, frame, radius), vp, x, y));
      return { x: place.x / radius, y: place.y / radius, z: place.z / radius };
    },
    pointOf(c, { x, y, z }) {
      const on = onSheet(frame, radius, { x: x * radius, y: y * radius, z: z * radius });
      const { sx, sy } = worldToScreen(sheetCamera(c, frame, radius), vp, on.x, on.y);
      return turned({ x: sx, y: sy }, rollOn(c, frame, radius));
    },
    drag: (c, from, to) =>
      moved(c, (flat, roll) => {
        const [a, b] = [straight(from, roll), straight(to, roll)];
        return panBy(flat, b.x - a.x, b.y - a.y, frame);
      }),
    zoom: (c, on, factor) =>
      moved(c, (flat, roll) => {
        const { x, y } = straight(on, roll);
        return within(zoomAt(flat, vp, x, y, factor, limits), flat, frame);
      }),
    step: (c, right, up) => moved(c, (flat) => panBy(flat, -right, up, frame)),
    righted(c) {
      const roll = rollOn(c, frame, radius);
      return Math.abs(roll) < UPRIGHT ? c : rolled(c, -roll);
    },
    kmPerPx: 1 / MAX_SCALE,
  };
}
