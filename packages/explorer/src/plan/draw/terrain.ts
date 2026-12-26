import type { Plan } from "@palimpsest/core";
import { context2d, makeCanvas, type AnyCanvas } from "../../map/canvas.js";
import { landOf, LIT, MEADOW, rgbOf, SHADED, type Water } from "./palette.js";
import { curve, mix, noiseAlong } from "./sheet.js";

/** Pixels a side of the pictures below: what they show is soft, and they are drawn enlarged. */
const SIDE = 280;
/** Metres out from the shore to where the water is open, and to where it is deep. */
const OPENS = 70;
const DEEPENS = 260;
/** How steep a slope is that has half of the light or the shade it can get. */
const HALF_LIT = 0.11;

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

/**
 * Fills `out` with what `reader` gives along a row of points: from (x, y) on, each `step` farther
 * east. The pictures below ask for so many points that this is worth its own loop.
 */
function readAlong(
  out: Float32Array,
  values: Int16Array,
  { cells, half }: { cells: number; half: number },
  x: number,
  y: number,
  step: number,
): void {
  const size = (2 * half) / cells;
  const wide = cells + 1;
  const v = Math.min(cells - 0.001, Math.max(0, (y + half) / size));
  const j = Math.floor(v);
  for (let k = 0; k < out.length; k++) {
    const u = Math.min(cells - 0.001, Math.max(0, (x + k * step + half) / size));
    const i = Math.floor(u);
    const at = j * wide + i;
    const north = mix(values[at]!, values[at + 1]!, u - i);
    const south = mix(values[at + wide]!, values[at + wide + 1]!, u - i);
    out[k] = mix(north, south, v - j) / 4;
  }
}

/** A row of a picture: where its points lie, m, and where its colours belong. */
interface Row {
  x: number;
  y: number;
  step: number;
  data: Uint8ClampedArray;
  at: number;
}

/** A soft picture of a whole plan, painted row by row. */
function painted(half: number, paint: (row: Row) => void): AnyCanvas {
  const canvas = makeCanvas(SIDE, SIDE);
  const c = context2d(canvas)!;
  const image = c.createImageData(SIDE, SIDE);
  image.data.fill(255);
  const step = (2 * half) / SIDE;
  const x = -half + 0.5 * step;
  for (let j = 0; j < SIDE; j++)
    paint({ x, y: x + j * step, step, data: image.data, at: 4 * j * SIDE });
  c.putImageData(image, 0, 0);
  return canvas;
}

/** Room for the values along a row. */
const row = (): Float32Array => new Float32Array(SIDE);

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
  const grid = { cells: ground.cells, half };
  const reach = Math.max((1.5 * 2 * half) / ground.cells, half / SIDE);
  const [large, small, east, west, south, north] = [row(), row(), row(), row(), row(), row()];
  const canvas = painted(half, ({ x, y, step, data, at }) => {
    noiseAlong(large, (x + ox) / 430, (y + oy) / 430, step / 430);
    noiseAlong(small, (x + ox) / 130 + 7, (y + oy) / 130, step / 130);
    readAlong(east, ground.high, grid, x + reach, y, step);
    readAlong(west, ground.high, grid, x - reach, y, step);
    readAlong(south, ground.high, grid, x, y + reach, step);
    readAlong(north, ground.high, grid, x, y - reach, step);
    for (let i = 0; i < SIDE; i++) {
      const patch = 0.62 * large[i]! + 0.38 * small[i]!;
      const wilder = 0.12 + 0.6 * eased((patch - 0.32) / 0.42);
      const up = ((east[i]! - west[i]! + south[i]! - north[i]!) / (2 * reach)) * 0.7071;
      const light = up / (HALF_LIT + Math.abs(up));
      const to = light > 0 ? lit : shaded;
      const by = light > 0 ? 0.62 * light : -0.46 * light;
      for (let k = 0; k < 3; k++)
        data[at + 4 * i + k] = mix(mix(near[k]!, wild[k]!, wilder), to[k]!, by);
    }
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
  const [large, small, out] = [row(), row(), row()];
  const canvas = painted(half, ({ x, y, step, data, at }) => {
    noiseAlong(large, (x + ox) / 310, (y + oy) / 310, step / 310);
    noiseAlong(small, (x + ox) / 90, (y + oy) / 90 + 3, step / 90);
    readAlong(out, ground.sea, { cells: ground.cells, half }, x, y, step);
    for (let i = 0; i < SIDE; i++) {
      const uneven = large[i]! - 0.5 + 0.5 * (small[i]! - 0.5);
      const far = out[i]! * (1 + 0.7 * uneven);
      const opens = eased(far / OPENS);
      const deepens = 0.75 * eased((far - OPENS) / (DEEPENS - OPENS));
      for (let k = 0; k < 3; k++)
        data[at + 4 * i + k] = mix(mix(shallow[k]!, open[k]!, opens), deep[k]!, deepens);
    }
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
