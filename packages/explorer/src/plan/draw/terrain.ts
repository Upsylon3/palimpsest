import type { Plan } from "@palimpsest/core";
import { context2d, makeCanvas, type AnyCanvas } from "../../map/canvas.js";
import { landOf, LIT, MEADOW, rgbOf, SHADED, type Water } from "./palette.js";
import { curve, mix, noiseAt } from "./sheet.js";

/** Pixels a side of the pictures below: what they show is soft, and they are drawn enlarged. */
const SIDE = 280;
/** Metres out from the shore to where the water is open, and to where it is deep. */
const OPENS = 70;
const DEEPENS = 260;
/** How steep a slope is that has half of the light or the shade it can get. */
const HALF_LIT = 0.11;

type Rgb = readonly [number, number, number];

/** The values kept at the corners of a plan's cells, in quarters of a metre, at any point in metres. */
export function reader(
  values: Int16Array,
  cells: number,
  half: number,
): (x: number, y: number) => number {
  const step = (2 * half) / cells;
  const row = cells + 1;
  return (x, y) => {
    const u = Math.min(cells - 0.001, Math.max(0, (x + half) / step));
    const v = Math.min(cells - 0.001, Math.max(0, (y + half) / step));
    const i = Math.floor(u);
    const j = Math.floor(v);
    const at = j * row + i;
    const north = mix(values[at]!, values[at + 1]!, u - i);
    const south = mix(values[at + row]!, values[at + row + 1]!, u - i);
    return mix(north, south, v - j) / 4;
  };
}

/** A soft picture of a whole plan: `paint` gives the colour of each of its points. */
function painted(half: number, paint: (x: number, y: number) => Rgb): AnyCanvas {
  const canvas = makeCanvas(SIDE, SIDE);
  const c = context2d(canvas)!;
  const image = c.createImageData(SIDE, SIDE);
  const step = (2 * half) / SIDE;
  for (let j = 0, at = 0; j < SIDE; j++)
    for (let i = 0; i < SIDE; i++, at += 4) {
      const [r, g, b] = paint(-half + (i + 0.5) * step, -half + (j + 0.5) * step);
      image.data[at] = r;
      image.data[at + 1] = g;
      image.data[at + 2] = b;
      image.data[at + 3] = 255;
    }
  c.putImageData(image, 0, 0);
  return canvas;
}

const towards = (a: Rgb, b: Rgb, t: number): Rgb => [
  mix(a[0], b[0], t),
  mix(a[1], b[1], t),
  mix(a[2], b[2], t),
];
const eased = (t: number): number => {
  const v = Math.min(1, Math.max(0, t));
  return v * v * (3 - 2 * v);
};

/** Where a plan's noises begin: neighbours on the map go on into one another. */
const origin = ({ at, settlement }: Plan): readonly [number, number] =>
  at[0] < 0 ? [settlement * 977, 0] : [at[0], at[1]];

/** The ground: patches of meadow in the colours of its climate, with light from the north-west on its slopes. */
function groundPicture(plan: Plan): AnyCanvas {
  const { ground, half } = plan;
  const land = landOf(plan);
  const [near, wild] = [rgbOf(land.ground), rgbOf(land.wild)];
  const [lit, shaded] = [rgbOf(LIT), rgbOf(SHADED)];
  const [ox, oy] = origin(plan);
  const height = reader(ground.high, ground.cells, half);
  const reach = Math.max((1.5 * 2 * half) / ground.cells, half / SIDE);
  const canvas = painted(half, (x, y) => {
    const [u, v] = [x + ox, y + oy];
    const patch = 0.62 * noiseAt(u / 430, v / 430) + 0.38 * noiseAt(u / 130 + 7, v / 130);
    const colour = towards(near, wild, 0.12 + 0.6 * eased((patch - 0.32) / 0.42));
    const east = (height(x + reach, y) - height(x - reach, y)) / (2 * reach);
    const south = (height(x, y + reach) - height(x, y - reach)) / (2 * reach);
    const up = (east + south) * 0.7071;
    const light = up / (HALF_LIT + Math.abs(up));
    return light > 0 ? towards(colour, lit, 0.62 * light) : towards(colour, shaded, -0.46 * light);
  });
  alongRivers(canvas, plan, MEADOW, 0.2, [150, 95, 50]);
  return canvas;
}

/**
 * Lays soft bands along the rivers on a picture, each so many metres wider than its river: low
 * ground is greener, and a river's water spreads in the sea.
 */
function alongRivers(
  canvas: AnyCanvas,
  { ground, half }: Plan,
  colour: string,
  alpha: number,
  bands: readonly number[],
): void {
  const c = context2d(canvas)!;
  const k = SIDE / (2 * half);
  c.setTransform(k, 0, 0, k, SIDE / 2, SIDE / 2);
  c.lineJoin = c.lineCap = "round";
  c.strokeStyle = colour;
  c.globalAlpha = alpha;
  for (const river of ground.rivers)
    for (const wider of bands) {
      c.beginPath();
      curve(c, river.line);
      c.lineWidth = river.width + wider;
      c.stroke();
    }
}

/** The water: pale by the shore, darker farther out, uneven as if laid on with a wet brush. */
function waterPicture(plan: Plan, colours: Water): AnyCanvas | null {
  const { ground, half } = plan;
  if (!ground.shore) return null;
  const [shallow, open, deep] = [rgbOf(colours.shallow), rgbOf(colours.open), rgbOf(colours.deep)];
  const [ox, oy] = origin(plan);
  const out = reader(ground.sea, ground.cells, half);
  const canvas = painted(half, (x, y) => {
    const [u, v] = [x + ox, y + oy];
    const uneven = noiseAt(u / 310, v / 310) - 0.5 + 0.5 * (noiseAt(u / 90, v / 90 + 3) - 0.5);
    const far = out(x, y) * (1 + 0.7 * uneven);
    const colour = towards(shallow, open, eased(far / OPENS));
    return towards(colour, deep, 0.75 * eased((far - OPENS) / (DEEPENS - OPENS)));
  });
  alongRivers(canvas, plan, colours.open, 0.34, [70, 40, 15]);
  return canvas;
}

interface Terrain {
  ground: AnyCanvas;
  water: AnyCanvas | null;
  colours: Water;
}
const made = new WeakMap<Plan, Terrain>();

/** The soft pictures of a plan's ground and of its sea or lake in these colours, painted once. */
export function terrainOf(plan: Plan, colours: Water): Terrain {
  const old = made.get(plan);
  if (old?.colours === colours) return old;
  const ground = old?.ground ?? groundPicture(plan);
  const terrain = { ground, water: waterPicture(plan, colours), colours };
  made.set(plan, terrain);
  return terrain;
}
