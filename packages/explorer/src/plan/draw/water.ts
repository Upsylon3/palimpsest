import { widthAt, type Plan } from "@palimpsest/core";
import { contours } from "./contour.js";
import { DEEP, FOAM, MEADOW, OPEN_WATER, rgbOf, SAND, waterInk } from "./palette.js";
import { chanceAt, curve, distanceTo, noiseAt, type Point, type Sheet } from "./sheet.js";
import { reader, terrainOf } from "./terrain.js";

type River = Plan["ground"]["rivers"][number];

/** Rivers from here on show their depth and their current, m. */
const DEEP_FROM = 9;
/** Water-lines off a shore, as on the map: how far out, CSS px, and how strong. */
const RIPPLES = [
  [6, 0.34],
  [11.5, 0.22],
  [18.5, 0.13],
  [27, 0.07],
] as const;

/** Whether a point lies in some water, or within `margin` metres of it, 24 at the most. */
type IsWet = (x: number, y: number, margin: number) => boolean;

/** The side of the squares by which the stretches of the rivers are found, m, and the widest margin. */
const SQUARE = 60;
const WIDEST = 24;
const squareAt = (x: number, y: number): number =>
  (Math.floor(y / SQUARE) + 2048) * 4096 + Math.floor(x / SQUARE) + 2048;

function findRivers({ ground }: Plan): IsWet {
  interface Stretch {
    a: Point;
    b: Point;
    reach: number;
  }
  const squares = new Map<number, Stretch[]>();
  for (const river of ground.rivers)
    for (let i = 1; i < river.line.length; i++) {
      const [a, b] = [river.line[i - 1]!, river.line[i]!];
      const reach = widthAt(river, i) / 2;
      const far = reach + WIDEST + SQUARE;
      for (let y = Math.min(a[1], b[1]) - far; y < Math.max(a[1], b[1]) + far; y += SQUARE)
        for (let x = Math.min(a[0], b[0]) - far; x < Math.max(a[0], b[0]) + far; x += SQUARE) {
          const at = squareAt(x, y);
          const there = squares.get(at);
          if (there === undefined) squares.set(at, [{ a, b, reach }]);
          else there.push({ a, b, reach });
        }
    }
  return (x, y, margin) =>
    squares
      .get(squareAt(x, y))
      ?.some(({ a, b, reach }) => distanceTo(x, y, a, b) < reach + margin) ?? false;
}

const rivers = new WeakMap<Plan, IsWet>();

/** Whether a point lies in a river of the plan. */
export function riversOf(plan: Plan): IsWet {
  let isIn = rivers.get(plan);
  if (isIn === undefined) rivers.set(plan, (isIn = findRivers(plan)));
  return isIn;
}

/** Whether a point lies in a river or in the sea. */
export function waterOf(plan: Plan): IsWet {
  const { ground, half } = plan;
  const inRiver = riversOf(plan);
  if (!ground.shore) return inRiver;
  const sea = reader(ground.sea, ground.cells, half);
  return (x, y, margin) => sea(x, y) > -margin || inRiver(x, y, margin);
}

/** Per point of a river the way it flows. */
function flowOf(line: readonly Point[]): Point[] {
  return line.map((_, i) => {
    const [a, b] = [line[Math.max(0, i - 1)]!, line[Math.min(line.length - 1, i + 1)]!];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  });
}

/** The outline of a river, a little wider here and narrower there; no thinner than `least` metres. */
function bedOf(river: River, least: number): Point[] {
  const { line } = river;
  const flow = flowOf(line);
  const bank = (side: 1 | -1): Point[] =>
    line.map(([x, y], i) => {
      const width = widthAt(river, i);
      const swell = Math.min(3, 0.1 * width) * (2 * noiseAt(i * 0.31, side * 5 + width) - 1);
      const off = side * Math.max(least / 2, width / 2 + swell);
      return [x - flow[i]![1] * off, y + flow[i]![0] * off];
    });
  return [...bank(1), ...bank(-1).reverse()];
}

/** A line along a river, `off` of its width beside its middle. */
function beside(river: River, off: number): Point[] {
  const flow = flowOf(river.line);
  return river.line.map(([x, y], i) => {
    const d = off * widthAt(river, i);
    return [x - flow[i]![1] * d, y + flow[i]![0] * d];
  });
}

/** The sea and the rivers: sand along the shore, the water, an inked edge, and lines on it. */
export function drawWater(sheet: Sheet): void {
  const { c, plan, px, scale } = sheet;
  const { cells, sea, shore, rivers } = plan.ground;
  const coastAt = (metres: number): Path2D => {
    const path = new Path2D();
    for (const line of contours(sea, cells, plan.half, metres * 4)) curve(path, line, true);
    return path;
  };
  const coast = shore ? coastAt(0) : null;
  const beds = new Path2D();
  for (const river of rivers) curve(beds, bedOf(river, 1.7 * px), true);
  /** Draws with all that lies inside `shape` left out. */
  const beyond = (shape: Path2D | null, draw: () => void): void => {
    c.save();
    if (shape !== null) c.clip(outside(sheet, shape), "evenodd");
    draw();
    c.restore();
  };

  // Sand and wet grass, softer towards the land.
  c.strokeStyle = MEADOW;
  c.globalAlpha = 0.45;
  c.lineWidth = 12 + 2 * px;
  c.stroke(beds);
  if (coast) {
    c.strokeStyle = SAND;
    for (const [alpha, width] of [
      [0.45, 34],
      [0.95, 15],
    ] as const) {
      c.globalAlpha = alpha;
      c.lineWidth = width + 2 * px;
      c.stroke(coast);
    }
  }
  c.globalAlpha = 1;

  if (coast) {
    c.save();
    c.clip(coast, "evenodd");
    const side = 2 * plan.half;
    c.drawImage(terrainOf(plan).water!, -plan.half, -plan.half, side, side);
    c.restore();
  }
  // Rivers run into one another and into the sea without an edge.
  beyond(coast, () => {
    c.strokeStyle = waterInk(0.72);
    c.lineWidth = 2.4 * px;
    c.stroke(beds);
    c.fillStyle = OPEN_WATER;
    c.fill(beds);
    drawDepths(sheet);
    if (scale > 0.35) drawCurrents(sheet);
  });
  c.save();
  const all = new Path2D(coast ?? undefined);
  all.addPath(beds);
  c.clip(all);
  sheet.mottle(0.28);
  c.restore();

  if (!coast) return;
  beyond(beds, () => {
    c.strokeStyle = FOAM;
    c.lineWidth = 1.4 * px;
    c.stroke(coastAt(1.8 * px));
    c.strokeStyle = waterInk(0.8);
    c.lineWidth = 1.3 * px;
    c.stroke(coast);
    c.lineWidth = 0.8 * px;
    for (const [out, alpha] of RIPPLES) {
      c.strokeStyle = waterInk(alpha);
      c.stroke(coastAt(out * px));
    }
  });
  if (scale > 0.3) drawWaves(sheet);
}

/** The deep middle of the wider rivers, which is lost where they reach the sea. */
function drawDepths(sheet: Sheet): void {
  const { c, plan, px } = sheet;
  const { ground, half } = plan;
  const out = reader(ground.sea, ground.cells, half);
  for (const { line, width, head } of ground.rivers) {
    const wide = (width + head) / 2;
    if (wide < DEEP_FROM || wide < 4 * px) continue;
    const mouth = ground.shore ? line.findIndex(([x, y]) => out(x, y) > 0) : -1;
    let colour: string | CanvasGradient = DEEP;
    if (mouth > 0) {
      const at = line[mouth]!;
      let i = mouth;
      while (i > 0 && Math.hypot(line[i]![0] - at[0], line[i]![1] - at[1]) < 3 * wide) i--;
      const fades = c.createLinearGradient(line[i]![0], line[i]![1], at[0], at[1]);
      const [r, g, b] = rgbOf(DEEP);
      fades.addColorStop(0, DEEP);
      fades.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
      colour = fades;
    }
    c.strokeStyle = colour;
    for (const share of [0.5, 0.28]) {
      c.globalAlpha = 0.8;
      c.beginPath();
      curve(c, line);
      c.lineWidth = wide * share;
      c.stroke();
    }
    c.globalAlpha = 1;
  }
}

/** All that is in view but the inside of `shape`, to clip with by the rule "evenodd". */
function outside({ left, top, right, bottom }: Sheet, shape: Path2D): Path2D {
  const all = new Path2D(shape);
  all.rect(left - 9, top - 9, right - left + 18, bottom - top + 18);
  return all;
}

/** Fine broken lines along the wider rivers, the way the water goes. */
function drawCurrents(sheet: Sheet): void {
  const { c, plan, px } = sheet;
  c.beginPath();
  plan.ground.rivers.forEach((river, id) => {
    if ((river.width + river.head) / 2 < DEEP_FROM) return;
    for (const off of [-0.3, -0.12, 0.08, 0.27]) {
      const line = beside(river, off);
      let part: Point[] = [];
      line.forEach((p, i) => {
        const runs = noiseAt(i * 0.42 + off * 90, id * 3 + 0.5) > 0.54;
        if (runs) part.push(p);
        if (!runs || i === line.length - 1) {
          if (part.length > 1 && sheet.sees(part[0]![0], part[0]![1], 300)) curve(c, part);
          part = [];
        }
      });
    }
  });
  sheet.stroke(waterInk(0.26), 0.8 * px);
}

/** Small waves out on the water, few and far between. */
function drawWaves(sheet: Sheet): void {
  const { c, plan, px, left, right, top, bottom } = sheet;
  const out = reader(plan.ground.sea, plan.ground.cells, plan.half);
  // They stay where they are as the reader comes closer, and others come in between.
  const step = 16 * 2 ** Math.ceil(Math.log2((40 * px) / 16));
  const long = 5.5 * px;
  c.beginPath();
  for (let v = Math.floor(top / step); v * step < bottom; v++)
    for (let u = Math.floor(left / step); u * step < right; u++) {
      const x = (u + 0.9 * chanceAt(u * 16, v * 16)) * step;
      const y = (v + 0.9 * chanceAt(v * 16, u * 16)) * step;
      if (chanceAt(x, y) > 0.5 || out(x, y) < 34 * px + 6) continue;
      c.moveTo(x - 1.5 * long, y);
      c.quadraticCurveTo(x - long, y - 0.55 * long, x - 0.4 * long, y);
      c.quadraticCurveTo(x + 0.1 * long, y - 0.55 * long, x + 0.7 * long, y);
    }
  sheet.stroke(waterInk(0.27), 0.8 * px);
}

/** The point of a river nearest to another, and the way it flows there. */
export function onRiver(river: River, [x, y]: Point): { i: number; at: Point; flow: Point } {
  let best = 0;
  let least = Infinity;
  river.line.forEach((p, i) => {
    const far = Math.hypot(p[0] - x, p[1] - y);
    if (far < least) [best, least] = [i, far];
  });
  return { i: best, at: river.line[best]!, flow: flowOf(river.line)[best]! };
}
