import { woodsOf, type Plan } from "@palimpsest/core";
import { context2d, makeCanvas, type AnyCanvas } from "../../map/canvas.js";
import { between, landOf } from "./palette.js";
import { Batches, chanceAt, ink, noiseAt, type Point, type Sheet } from "./sheet.js";
import { reader } from "./terrain.js";

/** A tree from above: its middle, how far its crown reaches, m, and a number that varies it. */
export interface Crown {
  x: number;
  y: number;
  r: number;
  chance: number;
}

/** Metres between the crowns of a wood, and pixels at least: from far off fewer and larger ones are drawn. */
const SPACING = 8;
const APART = 6.5;
/** The least distance between the trees that the plan itself has, m. */
const PLANTED = 15;
/** Up to which scale a wood has a green floor: closer by one sees between the trees, CSS px per metre. */
const FLOOR_UNTIL = 0.75;
/** From which scale on a crown has its lobes or its points, CSS px per metre. */
const SHAPED_FROM = 1.2;

/** The outline of a leafy crown: lobes round its middle. */
function addLobes(path: Path2D, x: number, y: number, r: number, turn: number): void {
  const n = 7;
  const at = (k: number, far: number): Point => {
    const a = turn + (k * 2 * Math.PI) / n;
    return [x + Math.cos(a) * r * far, y + Math.sin(a) * r * far];
  };
  const [sx, sy] = at(0, 0.84);
  path.moveTo(sx, sy);
  for (let k = 0; k < n; k++) {
    const [cx, cy] = at(k + 0.5, 1.28);
    const [ex, ey] = at(k + 1, 0.84);
    path.quadraticCurveTo(cx, cy, ex, ey);
  }
  path.closePath();
}

/** A tree with needles: a star of branches. */
function addStar(path: Path2D, x: number, y: number, r: number, turn: number): void {
  for (let k = 0; k < 18; k++) {
    const a = turn + (k * Math.PI) / 9;
    const far = r * (k % 2 === 0 ? 1.06 : 0.66);
    const [px, py] = [x + Math.cos(a) * far, y + Math.sin(a) * far];
    if (k === 0) path.moveTo(px, py);
    else path.lineTo(px, py);
  }
  path.closePath();
}

const SHADOW = "rgba(52, 56, 34, 0.3)";
const lightOn = (tone: string): string => between(tone, "#fbf7dc", 0.28);
/** Which of the three greens a tree has. */
const toneOf = ({ chance }: Crown): 0 | 1 | 2 => (chance < 0.55 ? 0 : chance < 0.84 ? 1 : 2);
/** How far a tree's shadow falls to the east, in radii of its crown; to the south a little farther. */
const shadowOf = (conifers: boolean): number => (conifers ? 0.62 : 0.42);

/** Trees, each with its shadow and the light on its crown. */
export function drawCrowns(sheet: Sheet, crowns: readonly Crown[]): void {
  if (sheet.scale <= SHAPED_FROM) return stampCrowns(sheet, crowns);
  const { c, plan, px } = sheet;
  const { crowns: tones, conifers } = landOf(plan);
  const add = conifers ? addStar : addLobes;
  const long = shadowOf(conifers);
  const shadows = new Batches();
  const bodies = tones.map(() => new Batches());
  const lights = tones.map(() => new Batches());
  for (const crown of crowns) {
    const { x, y, r, chance } = crown;
    const tone = toneOf(crown);
    const turn = chance * 6.28;
    add(shadows.next(), x + long * r, y + long * 1.2 * r, r, turn);
    add(bodies[tone]!.next(), x, y, r, turn);
    add(lights[tone]!.next(), x - 0.2 * r, y - 0.24 * r, r * 0.58, turn + 2.5);
  }
  shadows.fill(c, SHADOW);
  bodies.forEach((batches, i) => {
    batches.fill(c, tones[i]!);
    batches.stroke(c, ink(0.42), 0.6 * px);
  });
  lights.forEach((batches, i) => batches.fill(c, lightOn(tones[i]!)));
}

/** A small picture of a round crown, and how many pixels from its corner the crown's middle lies. */
interface Stamp {
  image: CanvasImageSource;
  off: number;
}
/** Made once for each look and size, and then put down thousands of times. */
const stamps = new Map<string, Stamp>();

/** A crown of `r` device pixels with its shadow and its light, in ink if it `isInked`. */
function stampOf(tone: string, r: number, long: number, dpr: number, isInked: boolean): Stamp {
  const key = [tone, r, long, dpr, isInked].join(" ");
  const old = stamps.get(key);
  if (old !== undefined) return old;
  const off = Math.ceil(r) + 1;
  const side = off + Math.ceil(r * (1 + 1.2 * long)) + 1;
  const canvas: AnyCanvas = makeCanvas(side, side);
  const c = context2d(canvas)!;
  const round = (x: number, y: number, r: number, colour: string): void => {
    c.beginPath();
    c.arc(off + x, off + y, r, 0, 2 * Math.PI);
    c.fillStyle = colour;
    c.fill();
  };
  if (r > 1.5 * dpr) round(long * r, 1.2 * long * r, r, SHADOW);
  round(0, 0, r, tone);
  if (isInked) {
    c.strokeStyle = ink(0.3);
    c.lineWidth = 0.6 * dpr;
    c.stroke();
  }
  if (r > 2 * dpr) round(-0.2 * r, -0.24 * r, 0.58 * r, lightOn(tone));
  const image = "transferToImageBitmap" in canvas ? canvas.transferToImageBitmap() : canvas;
  const stamp = { image, off };
  stamps.set(key, stamp);
  return stamp;
}

/** Trees from so far off that all crowns are round. */
function stampCrowns(sheet: Sheet, crowns: readonly Crown[]): void {
  const { plan, scale, dpr } = sheet;
  const { crowns: tones, conifers } = landOf(plan);
  const long = shadowOf(conifers);
  const own: Stamp[][] = tones.map(() => []);
  sheet.stamp((put) => {
    // Away from the light, so that each lies over the shadow of the one before.
    for (const crown of [...crowns].sort((a, b) => a.x + a.y - b.x - b.y)) {
      const tone = toneOf(crown);
      const halves = Math.max(1, Math.round(2 * crown.r * scale * dpr));
      const { image, off } = (own[tone]![halves] ??= stampOf(
        tones[tone],
        halves / 2,
        long,
        dpr,
        scale > 0.5,
      ));
      put(image, off, crown.x, crown.y);
    }
  });
}

/** What the drawing wants to know of a plan's trees, worked out once. */
interface Stand {
  /** Metres between two of them, and how far out from the place's middle they reach to each side. */
  step: number;
  far: number;
  /** Per tree, whether it stands in a wood. */
  inWood: Uint8Array;
}
const stands = new WeakMap<Plan, Stand>();

function standOf(plan: Plan): Stand {
  let stand = stands.get(plan);
  if (stand !== undefined) return stand;
  const { trees, core } = plan;
  const n = trees.length / 2;
  let far = 0;
  for (let i = 0; i < n; i++) {
    const [x, y] = [trees[2 * i]!, trees[2 * i + 1]!];
    far = Math.max(far, Math.abs(x - core[0]), Math.abs(y - core[1]));
  }
  const step = Math.max(PLANTED, far / 45);
  const side = 1.8 * step;
  const boxes = new Map<number, number[]>();
  const box = (x: number, y: number): number =>
    (Math.floor(y / side) + 4096) * 8192 + Math.floor(x / side) + 4096;
  for (let i = 0; i < n; i++) {
    const key = box(trees[2 * i]!, trees[2 * i + 1]!);
    const has = boxes.get(key);
    if (has === undefined) boxes.set(key, [i]);
    else has.push(i);
  }
  const inWood = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const [x, y] = [trees[2 * i]!, trees[2 * i + 1]!];
    let near = -1;
    for (const dx of [-side, 0, side])
      for (const dy of [-side, 0, side])
        for (const o of boxes.get(box(x + dx, y + dy)) ?? [])
          if (Math.hypot(trees[2 * o]! - x, trees[2 * o + 1]! - y) < side) near++;
    inWood[i] = near >= 4 ? 1 : 0;
  }
  stand = { step, far, inWood };
  stands.set(plan, stand);
  return stand;
}

/** A crown in a wood is as large as those round it leave room for. */
const closed = (step: number, chance: number): number => step * (0.4 + 0.24 * chance);

/** The trees that stand in the year: all but those on `fields` that are worked. */
function standing({ plan, year }: Sheet, isWorked: readonly boolean[]): number[] {
  const out: number[] = [];
  plan.treeField.forEach((field, i) => {
    if (plan.treeUntil[i]! > year && !(field >= 0 && isWorked[field])) out.push(i);
  });
  return out;
}

/**
 * The woods near the place, under its fields and its water: a green floor, and on it the trees
 * between those of the plan, which stand far apart round a large city.
 */
export function drawWoods(sheet: Sheet, isWorked: readonly boolean[]): void {
  const { c, plan, px, scale } = sheet;
  const { step, inWood } = standOf(plan);
  const { ground, half } = plan;
  const out = reader(ground.sea, ground.cells, half);
  const floor = new Batches();
  const crowns: Crown[] = [];
  const apart = Math.max(SPACING, APART * px);
  const rows = Math.max(1, Math.round(step / apart));
  for (const i of standing(sheet, isWorked)) {
    const [x, y] = [plan.trees[2 * i]!, plan.trees[2 * i + 1]!];
    if (!inWood[i] || !sheet.sees(x, y, step)) continue;
    if (scale < FLOOR_UNTIL && (!ground.shore || out(x, y) < -0.8 * step))
      floor.addRound(x, y, 0.56 * step);
    if (rows < 2) continue;
    for (let v = 0; v < rows; v++)
      for (let u = 0; u < rows; u++) {
        const [chance, other] = [chanceAt(x + u * 3, y + v * 5), chanceAt(y + v * 3, x + u * 5)];
        const east = (u + 0.1 + 0.8 * chance) / rows - 0.5;
        const south = (v + 0.1 + 0.8 * other) / rows - 0.5;
        // Round the edges, so that a wood does not end in corners.
        if (Math.hypot(east, south) > 0.44 + 0.3 * chanceAt(x + u, y - v)) continue;
        const [a, b] = [x + east * step, y + south * step];
        if (ground.shore && out(a, b) > -20) continue;
        crowns.push({ x: a, y: b, r: closed(step / rows, chance), chance: chanceAt(b, a) });
      }
  }
  floor.fill(c, floorOf(sheet));
  drawCrowns(sheet, crowns);
}

/** The green under the crowns of a wood, which is lost as one comes closer. */
const floorOf = ({ plan, scale }: Sheet): string => {
  const { crowns, ground } = landOf(plan);
  return between(crowns[0], ground, Math.min(1, 0.25 + 0.75 * (scale / FLOOR_UNTIL) ** 2));
};

/** The plan's own trees, over its fields and its shores. */
export function drawTrees(sheet: Sheet, isWorked: readonly boolean[]): void {
  const { plan, px } = sheet;
  const { step, inWood } = standOf(plan);
  // Where the trees between them are drawn too, those of a wood are as large as these.
  const apart = Math.max(SPACING, APART * px);
  const room = step / Math.max(1, Math.round(step / apart));
  // Of a row that would run together, only some are drawn, and larger.
  const thin = Math.max(1, (APART * px) / step);
  const crowns: Crown[] = [];
  for (const i of standing(sheet, isWorked)) {
    const [x, y] = [plan.trees[2 * i]!, plan.trees[2 * i + 1]!];
    if (!sheet.sees(x, y, 12) || chanceAt(y, x + 3) * thin * thin > 1) continue;
    const chance = chanceAt(x, y);
    // A tree on its own is a small one or an old one.
    const r = inWood[i] ? closed(room, chance) : Math.max(1.5 * px, 2.8 + 3 * chance * chance);
    crowns.push({ x, y, r: r * thin, chance: chanceAt(y, x) });
  }
  drawCrowns(sheet, crowns);
}

/**
 * The tree that stands for a square of 2^`level` by 2^`level` of them: one of four, which stands
 * for a quarter in the same way. So those seen from far off are still there from close by.
 */
function chosenIn(u: number, v: number, level: number): Point {
  for (let k = level; k > 0; k--) {
    const quarter = Math.floor(4 * chanceAt(u + 31 * k, v - 17 * k));
    [u, v] = [2 * u + (quarter & 1), 2 * v + (quarter >> 1)];
  }
  return [u * SPACING, v * SPACING];
}

/**
 * The woods beyond the plan's own trees, as far as its sheet goes: on an island there may be much
 * of that. Nothing hangs on them, so that they are only drawn.
 */
export function drawFarWoods(sheet: Sheet): void {
  const { c, plan, px, scale, left, right, top, bottom } = sheet;
  const { ground, half, core } = plan;
  const { far } = standOf(plan);
  const woods = woodsOf(ground.biome);
  const reaches = half + Math.max(Math.abs(core[0]), Math.abs(core[1]));
  if (far === 0 || far > reaches - PLANTED) return;
  const out = reader(ground.sea, ground.cells, half);
  const level = Math.max(0, Math.ceil(Math.log2((APART * px) / SPACING)));
  const step = SPACING * 2 ** level;
  const [west, east] = [Math.max(left - step, -half), Math.min(right + step, half)];
  const [north, south] = [Math.max(top - step, -half), Math.min(bottom + step, half)];
  const floor = new Batches();
  const crowns: Crown[] = [];
  for (let v = Math.floor(north / step); v * step < south; v++)
    for (let u = Math.floor(west / step); u * step < east; u++) {
      const [a, b] = chosenIn(u, v, level);
      const chance = chanceAt(a, b);
      const x = a + (chanceAt(b, a) - 0.5) * SPACING;
      const y = b + (chance - 0.5) * SPACING;
      const beyond = Math.max(Math.abs(x - core[0]), Math.abs(y - core[1])) - far;
      if (beyond < 30 * chance - 20 || (ground.shore && out(x, y) > -14)) continue;
      const grove =
        0.75 * noiseAt(x / 260 + 40, y / 260 + 70) + 0.25 * noiseAt(x / 70 + 3, y / 70 + 9);
      if (grove > 0.24 + 0.5 * woods) continue;
      if (scale < FLOOR_UNTIL && (!ground.shore || out(x, y) < -0.9 * step))
        floor.addRound(x, y, 0.6 * step);
      crowns.push({ x, y, r: closed(step, chance), chance: chanceAt(a, b + 9) });
    }
  floor.fill(c, floorOf(sheet));
  drawCrowns(sheet, crowns);
}
