import { onSheet, type Place, type SheetPlan } from "@palimpsest/core";
import {
  COAST_WIDTH,
  INK,
  LAND_MOTTLE,
  PAINTED_SEA,
  PAINTED_SEA_MOTTLE,
  RIVER_WIDTH_MAX,
  RIVER_WIDTH_MIN,
  SEA,
  SEA_MOTTLE,
} from "../map/atlas/palette.js";
import type { Viewport } from "../map/camera.js";
import {
  BAND_ALPHA,
  BAND_STEPS,
  LIT_ALPHA,
  LIT_EDGE_INK,
  mixed,
  type Wash,
} from "../map/overlay/palette.js";
import { realmBorder, type Pen } from "../map/overlay/pens.js";
import { washIn, type MapViewKind } from "../map/overlay/views.js";
import type { MapStyle } from "../map/style.js";
import { rollOn } from "../sheets/passing.js";
import { northOf, rightOf, type GlobeCamera } from "./globe-camera.js";

/** How a globe is drawn, besides from where and in which colours. */
export interface GlobeLook {
  kind: MapViewKind;
  style: MapStyle;
  /**
   * The sheet that lies on the globe, and how far the globe has unrolled under it: at 0 it is a
   * ball, and at 1 every place is where the sheet has it. Null for the ball alone.
   */
  under: { plan: SheetPlan; share: number } | null;
  /** Whether only some of the land is in colour, for the one entry that the reader chose. */
  isAlone: boolean;
  /** What the tables of colours mark as lit stands out in this colour, with a veil over the rest. */
  lit: string | null;
}

export type Rgb = readonly [number, number, number];

/** A colour of the palettes as numbers from 0 to 255. */
export const rgbOf = (css: string): Rgb => css.match(/\d+/g)!.slice(0, 3).map(Number) as never;

/** Far out the sea has some of these, the more the deeper it is. */
const PAINTED_DEEP = "rgb(168,184,187)";
const CLASSIC_DEEP = "rgb(196,181,146)";

/** The net of the globe at sea: so many degrees apart, and so much ink. */
export const NET_DEG = 15;
const NET_INK = 0.1;
/** Nearer to a pole than this only every third meridian goes on. */
export const NET_THINS_DEG = 75;

/** A slope is drawn this much weaker than `light` has it (`faces.ts`): 1 is all of the shade. */
export const LIGHT_FULL = 200;
export const SHADE: Rgb = [84, 62, 44];
export const SUNLIGHT: Rgb = [255, 252, 238];
/** The blotches of the paper and its stains, as `atlas/paper.ts` has them. */
export const BLOTCH: Rgb = [255, 251, 236];
export const BLOTCH_MOST = 0.4;
export const STAIN: Rgb = [138, 112, 76];
export const STAIN_MOST = 0.16;

/** The ball has a thin line round it, CSS px, and so much ink. */
export const RING_PX = 1.2;
export const RING_INK = 0.55;
/** It throws a soft shadow on the page, a little to the lower right. The ball's radius is 1. */
export const SHADOW = { x: 0.012, y: -0.016, reach: 0.09, share: 0.3 };

/** A river is as wide as on a map's tiles when so many km make a px, and thinner from farther away. */
const RIVERS_FULL_KM = 2.4;
const RIVERS_THINNEST = 0.55;
export function riverWidths(kmPerPx: number): readonly [least: number, most: number] {
  const k = Math.min(1, Math.max(RIVERS_THINNEST, (RIVERS_FULL_KM / kmPerPx) ** 0.35));
  return [RIVER_WIDTH_MIN * k, RIVER_WIDTH_MAX * k];
}
/** So much of a river the paint on the land leaves to be seen, of what a map's tiles leave. */
const RIVERS_COVERED = 0.6;

/** What a look is painted with. Both painters go by it. Lengths are CSS px, but the coast's. */
export interface Paints {
  sea: Rgb;
  deepSea: Rgb;
  /** How much ink the net of the globe has at sea. */
  net: number;
  /** How much of the paper's blotches shows on water and on land. */
  seaMottle: number;
  landMottle: number;
  /** Device px, as on the tiles. */
  coast: number;
  /** A painted land has light on its hills, a classic one the colours of its climates. */
  isPainted: boolean;
  /** What covers the land of a group with its colour; null where only bands along its edge do. */
  wash: Wash | null;
  /** The colour gathers along the edge of a group, the more the nearer. Along a coast in steps, */
  rims: readonly (readonly [width: number, alpha: number])[];
  /** and between two groups in two soft ones: so much of it close to the edge, and farther in. */
  close: number;
  far: number;
  /** Along the borders of realms, the lowest first. */
  borders: readonly Pen[];
  /** How strong the ink of the rivers is, under the paint. */
  rivers: number;
  /** The colour of what stands out, how much of it covers the land, and what its edge has. */
  lit: { rgb: Rgb; share: number; edge: Rgb } | null;
}

/** How far from an edge, CSS px, its colour still counts as close to it, and as farther in. */
export const CLOSE_PX = 2;
export const FAR_PX = 5;

/** From afar the dots of a border run together: a paler line that is as dark on the whole. */
const undotted = (pen: Pen): Pen => {
  const [dot = 1, gap = 0] = pen.dash;
  const share = pen.dash.length === 0 ? 1 : Math.min(1, (dot + pen.width) / (dot + gap));
  return { ...pen, alpha: pen.alpha * share, dash: [] };
};

export function paintsOf({ kind, style, under, isAlone, lit }: GlobeLook): Paints {
  const isPainted = style === "painted";
  // A sheet's sea is plain, and that of the globe goes on where the sheet ends.
  const round = 1 - (under?.share ?? 0);
  const sea = rgbOf(isPainted ? PAINTED_SEA : SEA);
  const deep = rgbOf(isPainted ? PAINTED_DEEP : CLASSIC_DEEP);
  const wash = washIn(kind, style, isAlone);
  const isBand = wash === null && kind !== "trade";
  const rims = isBand
    ? BAND_STEPS.map((width) => [width, BAND_ALPHA] as const)
    : (wash?.rims ?? []);
  const together = (isClose: boolean): number =>
    1 - rims.reduce((bare, [width, a]) => (width < FAR_PX === isClose ? bare * (1 - a) : bare), 1);
  return {
    sea,
    deepSea: sea.map((v, i) => v + (deep[i]! - v) * round) as never,
    net: NET_INK * round,
    seaMottle: isPainted ? PAINTED_SEA_MOTTLE : SEA_MOTTLE,
    landMottle: LAND_MOTTLE,
    coast: COAST_WIDTH,
    isPainted,
    wash,
    rims,
    close: together(true),
    far: together(false),
    borders: kind === "land" ? [] : realmBorder(kind === "political", wash !== null).map(undotted),
    rivers: 1 - RIVERS_COVERED * (wash?.alpha ?? 0),
    lit:
      lit === null
        ? null
        : {
            rgb: rgbOf(lit),
            share: wash === null ? (washIn(kind, style, true)?.alpha ?? LIT_ALPHA) : LIT_ALPHA,
            edge: rgbOf(mixed(lit, INK, LIT_EDGE_INK)),
          },
  };
}

/**
 * How bright the ball is at (x, y) of its disc, whose radius is 1, where the ground is seen at an
 * angle with this sine. The light comes from the upper left.
 */
export const ballLight = (x: number, y: number, sine: number): number =>
  Math.min(1.06, (0.66 + 0.36 * Math.sqrt(sine)) * (0.94 + 0.1 * (0.6 * y - 0.5 * x + 0.5 * sine)));

/** Where every px of a picture looks. All places are on the unit sphere. */
export interface Gaze {
  /** How far apart two device px are in the middle of the ball, radians. */
  perPx: number;
  right: Place;
  up: Place;
  at: Place;
  /** How far the ball has unrolled, and about which place. */
  flat: number;
  middle: Place;
  /** What is right and up on the sheet there, as the view is turned, */
  east: Place;
  north: Place;
  /** and where the middle of the view lies from there, radians to the right and up. */
  x: number;
  y: number;
}

/**
 * Where a place of the unit sphere is seen: right of the middle of the view and above it, in device
 * px, and how much its ground faces the reader: 1 in the middle of the ball, below 0 behind it.
 */
export function seenIn(gaze: Gaze, x: number, y: number, z: number): [number, number, number] {
  const { right, up, at, flat, perPx } = gaze;
  let across = right.x * x + right.y * y + right.z * z;
  let above = up.x * x + up.y * y + up.z * z;
  let facing = at.x * x + at.y * y + at.z * z;
  if (flat > 0) {
    const { east, north, middle } = gaze;
    const e = east.x * x + east.y * y + east.z * z;
    const n = north.x * x + north.y * y + north.z * z;
    const out = Math.sqrt(e * e + n * n);
    const far = Math.atan2(out, middle.x * x + middle.y * y + middle.z * z);
    const k = out < 1e-9 ? 1 : far / out;
    across += (e * k - gaze.x - across) * flat;
    above += (n * k - gaze.y - above) * flat;
    facing += (1 - facing) * flat;
  }
  return [across / perPx, above / perPx, facing];
}

export function gazeOf(
  camera: GlobeCamera,
  vp: Viewport,
  radius: number,
  under: GlobeLook["under"],
): Gaze {
  const { at, up, kmPerPx } = camera;
  const gaze = { perPx: kmPerPx / vp.dpr / radius, right: rightOf(camera), up, at, flat: 0 };
  if (under === null) return { ...gaze, middle: at, east: gaze.right, north: up, x: 0, y: 0 };
  const { plan, share } = under;
  const scaled = ({ x, y, z }: Place, k: number): Place => ({ x: x * k, y: y * k, z: z * k });
  const middle = scaled(plan.middle, 1 / radius);
  const north = northOf(middle);
  const east = rightOf({ at: middle, up: north });
  const here = onSheet(plan, radius, scaled(at, radius));
  const [x, y] = [(here.x - plan.width / 2) / radius, (plan.height / 2 - here.y) / radius];
  // The sheet is seen turned, clockwise, when its up is not that of the view.
  const roll = rollOn(camera, plan, radius);
  const [c, s] = [Math.cos(roll), Math.sin(roll)];
  const both = (u: number, v: number): Place => ({
    x: u * east.x + v * north.x,
    y: u * east.y + v * north.y,
    z: u * east.z + v * north.z,
  });
  return {
    ...{ ...gaze, flat: share, middle, east: both(c, s), north: both(-s, c) },
    ...{ x: c * x + s * y, y: c * y - s * x },
  };
}
