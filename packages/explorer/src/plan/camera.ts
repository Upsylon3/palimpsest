import type { Plan } from "@palimpsest/core";
import { clamp, type Camera, type Inset, type Viewport } from "../map/camera.js";

// A plan has the map's camera, but in metres: its centre is a point of the plan, and its scale is
// in CSS px per metre.

/** The largest zoom: a house is then some 40 px wide. */
const CLOSEST = 5;
/** The share of the view's shorter side that the whole sheet takes at the least zoom. */
const SHEET = 0.86;
/** The share of the uncovered part of the view that a place fills when it is opened. */
const FILLS = 0.86;
/** The least that is in view then, m, so that a hamlet does not look like a town. */
const LEAST = 420;

/** From the whole sheet to its houses. */
export function planLimits(half: number, vp: Viewport): { min: number; max: number } {
  const min = (SHEET * Math.min(vp.widthCss, vp.heightCss)) / (2 * half);
  return { min, max: Math.max(CLOSEST, min) };
}

/** The camera within its limits: the sheet fills the view, or lies inside it where it is smaller. */
export function heldIn(c: Camera, half: number, vp: Viewport): Camera {
  const { min, max } = planLimits(half, vp);
  const scale = clamp(c.scale, min, max);
  const x = Math.abs(half - vp.widthCss / 2 / scale);
  const y = Math.abs(half - vp.heightCss / 2 / scale);
  return { centerX: clamp(c.centerX, -x, x), centerY: clamp(c.centerY, -y, y), scale };
}

/** The camera that shows all that is built in a year, in the part of the view nothing covers. */
export function landingCamera(plan: Plan, year: number, vp: Viewport, inset: Inset): Camera {
  let [west, north] = plan.core as [number, number];
  let [east, south] = [west, north];
  const take = (x: number, y: number, r: number): void => {
    west = Math.min(west, x - r);
    east = Math.max(east, x + r);
    north = Math.min(north, y - r);
    south = Math.max(south, y + r);
  };
  plan.houseLot.forEach((lot, i) => {
    if (plan.houseFrom[i]! <= year && plan.houseTo[i]! > year)
      take(plan.lots[lot * 6]!, plan.lots[lot * 6 + 1]!, 20);
  });
  for (const { polygon, phases, until } of plan.walls)
    if (phases[0]!.year <= year && until > year) for (const [x, y] of polygon) take(x, y, 10);
  const width = Math.max(80, vp.widthCss - inset.left - inset.right);
  const height = Math.max(80, vp.heightCss - inset.top - inset.bottom);
  const scale = Math.min(
    (width * FILLS) / (east - west),
    (height * FILLS) / (south - north),
    Math.min(width, height) / LEAST,
  );
  const held = heldIn({ centerX: 0, centerY: 0, scale }, plan.half, vp).scale;
  const centerX = (west + east) / 2 - (inset.left - inset.right) / 2 / held;
  const centerY = (north + south) / 2 - (inset.top - inset.bottom) / 2 / held;
  return heldIn({ centerX, centerY, scale: held }, plan.half, vp);
}

/** The camera of a small picture of a place: as when it is opened, but the sheet fills the picture. */
export function pictureCamera(plan: Plan, year: number, vp: Viewport): Camera {
  const camera = landingCamera(plan, year, vp, { left: 0, top: 0, right: 0, bottom: 0 });
  const fills = Math.max(vp.widthCss, vp.heightCss) / (2 * plan.half);
  return heldIn({ ...camera, scale: Math.max(camera.scale, fills) }, plan.half, vp);
}

/** Where a place lies on the screen, CSS px of the view, and how large it is there, px per metre. */
export interface Spot {
  x: number;
  y: number;
  scale: number;
}

/**
 * The way between a spot on the map and a camera of the plan, for a time from 0 (the spot) to 1:
 * one zoom about one point of the screen, in which every moment enlarges by the same factor.
 */
export function flightFrom(
  spot: Spot,
  to: Camera,
  core: Plan["core"],
  vp: Viewport,
): (t: number) => Camera {
  const ratio = to.scale / spot.scale;
  const endX = vp.widthCss / 2 + (core[0] - to.centerX) * to.scale;
  const endY = vp.heightCss / 2 + (core[1] - to.centerY) * to.scale;
  return (t) => {
    if (t >= 1) return to;
    const scale = spot.scale * ratio ** t;
    const along = ratio === 1 ? t : (scale / spot.scale - 1) / (ratio - 1);
    const x = spot.x + (endX - spot.x) * along;
    const y = spot.y + (endY - spot.y) * along;
    return {
      centerX: core[0] - (x - vp.widthCss / 2) / scale,
      centerY: core[1] - (y - vp.heightCss / 2) / scale,
      scale,
    };
  };
}
