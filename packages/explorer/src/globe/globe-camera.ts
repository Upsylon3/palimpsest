import type { Place } from "@palimpsest/core";
import { clamp, flightPath, type Point, type Viewport } from "../map/camera.js";

/** How a reader sees a planet, from so far away that half of it is in view. */
export interface GlobeCamera {
  /** On the unit sphere: the place in the middle, and the way that points up on the screen. */
  at: Place;
  up: Place;
  /** In the middle of the globe. Towards the rim the ground turns away. CSS px. */
  kmPerPx: number;
}

const dot = (a: Place, b: Place): number => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: Place, b: Place): Place => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
/** `u` of the one and `v` of the other, brought back to length 1. */
function mixed(a: Place, u: number, b: Place, v: number): Place {
  const [x, y, z] = [u * a.x + v * b.x, u * a.y + v * b.y, u * a.z + v * b.z];
  const k = 1 / (Math.hypot(x, y, z) || 1);
  return { x: x * k, y: y * k, z: z * k };
}
/** `v` turned by an angle about an axis of length 1. */
function turned(v: Place, axis: Place, angle: number): Place {
  const side = cross(axis, v);
  const along = dot(axis, v) * (1 - Math.cos(angle));
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  return {
    x: c * v.x + s * side.x + along * axis.x,
    y: c * v.y + s * side.y + along * axis.y,
    z: c * v.z + s * side.z + along * axis.z,
  };
}

/** What points to the right on the screen. */
export const rightOf = ({ at, up }: Pick<GlobeCamera, "at" | "up">): Place => cross(up, at);

/** The way north from a place; on a pole, where every way leads south, as on the meridian of 0. */
export function northOf(at: Place): Place {
  if (Math.abs(at.z) > 1 - 1e-12) return { x: -Math.sign(at.z), y: 0, z: 0 };
  return mixed({ x: 0, y: 0, z: 1 }, 1, at, -at.z);
}

export const isUpright = ({ at, up }: GlobeCamera): boolean => dot(up, northOf(at)) > 1 - 1e-9;

/** Of a way through space the part that lies on the ground of a place, brought to length 1. */
export const turnedTo = (at: Place, way: Place): Place => mixed(way, 1, at, -dot(way, at));

/** How far what is up elsewhere is turned on the screen of a view, radians, clockwise. */
export function turnedFrom(up: Place, c: GlobeCamera): number {
  return Math.atan2(dot(cross(up, c.up), c.at), dot(up, c.up));
}

/** The view with all that is seen turned so far on the screen, radians, clockwise. */
export function rolled(c: GlobeCamera, angle: number): GlobeCamera {
  return angle === 0 ? c : { ...c, up: turned(c.up, c.at, angle) };
}

/** A place in the middle, with north up. */
export function globeOver(at: Place, kmPerPx: number): GlobeCamera {
  return { at, up: northOf(at), kmPerPx };
}

/** The share of the view's smaller side that the whole globe takes. */
const WHOLE = 0.9;
/** The closest a reader comes to the open sea, where no sheet opens. */
const CLOSEST_KM_PER_PX = 0.5;

export function globeLimits(vp: Viewport, radius: number): { closest: number; farthest: number } {
  const farthest = (2 * radius) / (WHOLE * Math.min(vp.widthCss, vp.heightCss));
  return { closest: Math.min(CLOSEST_KM_PER_PX, farthest), farthest };
}

/** Where a point of the screen lies on the disc of the globe: 1 is its rim, y points up. */
function onDisc(c: GlobeCamera, vp: Viewport, radius: number, on: Point): Point {
  const k = c.kmPerPx / radius;
  return { x: (on.x - vp.widthCss / 2) * k, y: (vp.heightCss / 2 - on.y) * k };
}

function placeAt(c: GlobeCamera, { x, y }: Point): Place {
  const right = rightOf(c);
  const depth = Math.sqrt(Math.max(0, 1 - x * x - y * y));
  return mixed(mixed(right, x, c.up, y), Math.hypot(x, y), c.at, depth);
}

/** The place under a point of the screen, on the unit sphere. Null beside the globe. */
export function placeUnder(c: GlobeCamera, vp: Viewport, radius: number, on: Point): Place | null {
  const q = onDisc(c, vp, radius, on);
  return q.x * q.x + q.y * q.y < 1 ? placeAt(c, q) : null;
}

/** Where a place of the unit sphere is on the screen. Null on the far side. */
export function screenOf(c: GlobeCamera, vp: Viewport, radius: number, p: Place): Point | null {
  if (dot(p, c.at) <= 0) return null;
  const px = radius / c.kmPerPx;
  return {
    x: vp.widthCss / 2 + dot(p, rightOf(c)) * px,
    y: vp.heightCss / 2 - dot(p, c.up) * px,
  };
}

/** As `onDisc`, but no farther from the middle than so much of the radius. */
function wellOnDisc(c: GlobeCamera, vp: Viewport, radius: number, on: Point, most: number): Point {
  const q = onDisc(c, vp, radius, on);
  const out = Math.max(1, Math.hypot(q.x, q.y) / most);
  return { x: q.x / out, y: q.y / out };
}

/** Right on the rim a hand's breadth on the screen would be half the way round. */
const RIM = 0.995;
/** As `placeUnder`, but beside the globe the place on its rim that is nearest. */
const grabbed = (c: GlobeCamera, vp: Viewport, radius: number, on: Point): Place =>
  placeAt(c, wellOnDisc(c, vp, radius, on, RIM));

/** The globe turned the shortest way so that `place` is seen where `now` was. */
function bring(c: GlobeCamera, place: Place, now: Place): GlobeCamera {
  const axis = cross(now, place);
  const c1 = 1 + dot(now, place);
  const carry = (v: Place): Place => {
    const side = cross(axis, v);
    const along = dot(axis, v) / c1;
    return {
      x: (c1 - 1) * v.x + side.x + along * axis.x,
      y: (c1 - 1) * v.y + side.y + along * axis.y,
      z: (c1 - 1) * v.z + side.z + along * axis.z,
    };
  };
  const at = mixed(carry(c.at), 1, c.at, 0);
  const up = carry(c.up);
  return { at, up: mixed(up, 1, at, -dot(up, at)), kmPerPx: c.kmPerPx };
}

/** The globe after a pointer that held the place at `from` has moved to `to`. */
export function dragGlobe(
  c: GlobeCamera,
  vp: Viewport,
  radius: number,
  from: Point,
  to: Point,
): GlobeCamera {
  return bring(c, grabbed(c, vp, radius, from), grabbed(c, vp, radius, to));
}

/** The view with north up is looked for so many times, and found when it is so many CSS px off. */
const TRIES = 40;
const NEAR_PX = 0.25;

/** The view with north up that has `place` at a point of the disc; null where a pole is too near. */
function upright(from: GlobeCamera, radius: number, place: Place, on: Point): GlobeCamera | null {
  let c = from;
  for (let i = 0; i < TRIES; i++) {
    c = globeOver(c.at, c.kmPerPx);
    const off = Math.hypot(dot(place, rightOf(c)) - on.x, dot(place, c.up) - on.y);
    if (dot(place, c.at) > 0 && (off * radius) / c.kmPerPx < NEAR_PX) return c;
    c = bring(c, place, placeAt(c, on));
  }
  return null;
}

/** A place that is asked for off the middle comes no closer to the rim than so much of the radius. */
const FARTHEST_ASIDE = 0.6;

/** The view with north up that has a place at a point of the screen, or in the middle near a pole. */
export function globeWith(
  place: Place,
  on: Point,
  kmPerPx: number,
  vp: Viewport,
  radius: number,
): GlobeCamera {
  const c = globeOver(place, kmPerPx);
  return upright(c, radius, place, wellOnDisc(c, vp, radius, on, FARTHEST_ASIDE)) ?? c;
}

/**
 * Closer by `factor`, or farther; the place under `on` stays there. Where north is up it stays so,
 * unless a pole is too near for both.
 */
export function zoomGlobe(
  c: GlobeCamera,
  vp: Viewport,
  radius: number,
  on: Point,
  factor: number,
): GlobeCamera {
  const { closest, farthest } = globeLimits(vp, radius);
  const next = { ...c, kmPerPx: clamp(c.kmPerPx / factor, closest, farthest) };
  const place = placeUnder(c, vp, radius, on);
  if (place === null || next.kmPerPx === c.kmPerPx) return next;
  const goal = wellOnDisc(next, vp, radius, on, RIM);
  const free = bring(next, place, placeAt(next, goal));
  if (!isUpright(c)) return free;
  return upright(free, radius, place, goal) ?? free;
}

/** No key turns the globe farther than this: close to a pole a little way is many degrees. */
const MOST_STEP = 0.5;
/** Keys stop just short of a pole, so that it stays clear which way leads back. */
const LAST_LATITUDE = Math.PI / 2 - 1e-3;

/** The globe turned by keys, with north up: what lies so many CSS px right and up comes to the middle. */
export function stepGlobe(c: GlobeCamera, radius: number, right: number, up: number): GlobeCamera {
  const perPx = c.kmPerPx / radius;
  const { x, y, z } = c.at;
  const lat = clamp(Math.asin(clamp(z, -1, 1)) + up * perPx, -LAST_LATITUDE, LAST_LATITUDE);
  const turn = clamp((right * perPx) / Math.cos(lat), -MOST_STEP, MOST_STEP);
  const lon = Math.atan2(y, x) + turn;
  const out = Math.cos(lat);
  return globeOver({ x: out * Math.cos(lon), y: out * Math.sin(lon), z: Math.sin(lat) }, c.kmPerPx);
}

/**
 * The way from one view to another, for a time from 0 to 1: the short way round, farther out while
 * it is long, as the map flies. What is up turns over evenly from the one to the other, so that a
 * way over a pole does not spin.
 */
export function turnPath(
  from: GlobeCamera,
  to: GlobeCamera,
  vp: Viewport,
  radius: number,
): (t: number) => GlobeCamera {
  const normal = cross(from.at, to.at);
  const far = Math.atan2(Math.hypot(normal.x, normal.y, normal.z), dot(from.at, to.at));
  // To the other side of the planet every way is as long: along the parallel then.
  const axis = Math.sin(far) > 1e-9 ? mixed(normal, 1, normal, 0) : from.up;
  const { farthest } = globeLimits(vp, radius);
  const flight = flightPath(
    { centerX: 0, centerY: 0, scale: 1 / from.kmPerPx },
    { centerX: far * radius, centerY: 0, scale: 1 / to.kmPerPx },
    vp,
  );
  const roll = turnedFrom(turned(from.up, axis, far), to);
  return (t) => {
    if (t >= 1) return to;
    const { centerX, scale } = flight(t);
    const at = turned(from.at, axis, centerX / radius);
    const up = turned(turned(from.up, axis, centerX / radius), at, roll * t);
    return { at, up, kmPerPx: Math.min(1 / scale, Math.max(farthest, from.kmPerPx)) };
  };
}
