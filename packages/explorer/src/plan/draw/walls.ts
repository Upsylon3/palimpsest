import type { Plan } from "@palimpsest/core";
import { between, PLANKS, PLANKS_SHADED, ROOFS, STONE, STONE_SHADED, WORN } from "./palette.js";
import { SHADOW, shadowOf } from "./shadows.js";
import { distanceTo, ink, mix, shifted, type Point, type Sheet } from "./sheet.js";
import { allWays, inUse, type OnWay, type Way } from "./streets.js";
import { reader } from "./terrain.js";
import { waterOf } from "./water.js";

type Wall = Plan["walls"][number];
type Gate = Wall["gates"][number];
type WallKind = Wall["phases"][number]["wall"];

/** How thick each kind of wall is, m, and at least, CSS px. */
const THICK: Record<WallKind, readonly [number, number]> = {
  palisade: [1.8, 1.3],
  stone: [3.6, 2.2],
  bastion: [6, 2.8],
};
/** How high each kind stands, m. */
const HIGH: Record<WallKind, number> = { palisade: 3, stone: 6, bastion: 5 };
/** Half the opening at a gate and at a mere gap, m. */
const OPENING = 5.5;
const GAP = 3.2;
/** How far apart the towers stand along a wall, and how near two of them may come, m. */
const TOWERS = 52;
const LEAST = 28;
/** Up to which width a river runs in under a wall, through a gate of its own, m. */
const WATERGATE = 30;
/** How finely a wall is followed, m. */
const STEP = 3;

/** How a wall stands in the year; null before it was raised and once it is gone. */
function wallIn({ phases, until }: Wall, year: number): WallKind | null {
  if (phases[0]!.year > year || until <= year) return null;
  return phases.filter((p) => p.year <= year).at(-1)!.wall;
}

const clamp = (t: number): number => Math.max(0, Math.min(1, t));

/** A stretch of wall without a gap, and whether each of its ends stands in the water. */
interface Curtain {
  line: Point[];
  wet: [boolean, boolean];
}

/** The walls that stand in the year, with their towers, their gates, and gaps where streets go through. */
export function drawWalls(sheet: Sheet, ways: readonly Way[]): void {
  const { plan, year } = sheet;
  const inWater = waterOf(plan);
  const depth = reader(plan.ground.sea, plan.ground.cells, plan.half);
  for (const wall of plan.walls) {
    const kind = wallIn(wall, year);
    if (kind === null) continue;
    const gates = wall.gates.filter((g) => g.from <= year);
    const gaps = [...gapsIn(plan, wall, gates, ways), ...posterns(plan, wall, year)];
    const isOpen = (x: number, y: number): boolean =>
      gates.some(({ at }) => Math.hypot(at[0] - x, at[1] - y) < OPENING) ||
      gaps.some((at) => Math.hypot(at[0] - x, at[1] - y) < GAP);
    const { curtains, arches } = follow(
      wall.polygon,
      isOpen,
      (x, y) => inWater(x, y, 1),
      (x, y) => plan.ground.shore && depth(x, y) > -1,
    );
    drawArches(sheet, arches, kind);
    drawCurtains(sheet, curtains, kind);
    drawTowers(sheet, towersOf(curtains, gates), kind);
    for (const gate of gates) drawGate(sheet, gate, kind);
  }
}

type Passage = OnWay & { at: Point };
const passages = new WeakMap<Wall, Passage[]>();

/** Where streets in use go through a wall far from its gates. */
function gapsIn(plan: Plan, wall: Wall, gates: readonly Gate[], ways: readonly Way[]): Point[] {
  let all = passages.get(wall);
  if (all === undefined) passages.set(wall, (all = passagesOf(plan, wall)));
  return inUse(all, ways)
    .map(({ at }) => at)
    .filter((at) => gates.every((g) => Math.hypot(g.at[0] - at[0], g.at[1] - at[1]) >= 14));
}

/** Where the roads and streets of a plan, each in its full length, cross a wall. */
function passagesOf(plan: Plan, { polygon }: Wall): Passage[] {
  const out: Passage[] = [];
  const sides = polygon.map((a, i) => {
    const b = polygon[(i + 1) % polygon.length]!;
    return { a, b, dx: b[0] - a[0], dy: b[1] - a[1] };
  });
  const side = ({ a, dx, dy }: (typeof sides)[number], [x, y]: Point): number =>
    dx * (y - a[1]) - dy * (x - a[0]);
  for (const { id, line } of allWays(plan))
    for (let i = 1; i < line.length; i++) {
      const [p, q] = [line[i - 1]!, line[i]!];
      for (const wall of sides) {
        const [from, to] = [side(wall, p), side(wall, q)];
        if (from > 0 === to > 0) continue;
        const t = from / (from - to);
        const at: Point = [mix(p[0], q[0], t), mix(p[1], q[1], t)];
        if (distanceTo(at[0], at[1], wall.a, wall.b) < 0.5) out.push({ way: id, last: i, at });
      }
    }
  return out;
}

/** Small gates in a wall towards the quays before it. */
function posterns(plan: Plan, { polygon }: Wall, year: number): Point[] {
  const out: Point[] = [];
  for (const { from, line, piers } of plan.quays) {
    if (from > year) continue;
    const [x, y] = piers[0]?.[0] ?? line[line.length >> 1]!;
    let least = 70;
    let best: Point | null = null;
    polygon.forEach((a, i) => {
      const b = polygon[(i + 1) % polygon.length]!;
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const t = ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1);
      const at: Point = [a[0] + dx * clamp(t), a[1] + dy * clamp(t)];
      const far = Math.hypot(at[0] - x, at[1] - y);
      if (far < least) [least, best] = [far, at];
    });
    if (best !== null) out.push(best);
  }
  return out;
}

/** Goes along a wall and cuts it where it is open or meets the water, but for the arches over a stream. */
function follow(
  polygon: readonly Point[],
  isOpen: (x: number, y: number) => boolean,
  isWet: (x: number, y: number) => boolean,
  inSea: (x: number, y: number) => boolean,
): { curtains: Curtain[]; arches: Point[][] } {
  const points: Point[] = [];
  polygon.forEach(([ax, ay], i) => {
    const [bx, by] = polygon[(i + 1) % polygon.length]!;
    const steps = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / STEP));
    for (let k = 0; k < steps; k++) points.push([mix(ax, bx, k / steps), mix(ay, by, k / steps)]);
  });
  const n = points.length;
  const state = points.map(([x, y]) => (isWet(x, y) ? 2 : isOpen(x, y) ? 1 : 0));
  // Begins behind a gap, so that no stretch is cut in two by the start.
  const start = Math.max(
    0,
    state.findIndex((s, i) => s === 0 && state[(i + n - 1) % n] !== 0),
  );
  const curtains: Curtain[] = [];
  const arches: Point[][] = [];
  for (let k = 0; k < n;) {
    const at = (i: number): number => (start + i) % n;
    const s = state[at(k)]!;
    let end = k;
    while (end < n && state[at(end)] === s) end++;
    const line = Array.from({ length: end - k }, (_, i) => points[at(k + i)]!);
    const [before, after] = [points[at(k + n - 1)]!, points[at(end)]!];
    if (s === 0) {
      // A whole ring closes; another ends where the gap begins.
      const closes = end - k === n;
      curtains.push({
        line: closes ? [...line, line[0]!] : line,
        wet: [state[at(k + n - 1)] === 2, state[at(end)] === 2],
      });
    } else if (s === 2) {
      const wide = Math.hypot(after[0] - before[0], after[1] - before[1]);
      if (
        wide <= WATERGATE &&
        line.length * STEP < 1.5 * wide + STEP &&
        !line.some((p) => inSea(...p))
      )
        arches.push([before, ...line, after]);
    }
    k = end;
  }
  return { curtains: curtains.filter(({ line }) => line.length > 1), arches };
}

/** The towers of a wall: where it meets the water, at its corners, and evenly between. */
function towersOf(curtains: readonly Curtain[], gates: readonly Gate[]): Point[] {
  const out: Point[] = [];
  const add = (p: Point, least: number): void => {
    if (gates.some(({ at }) => Math.hypot(at[0] - p[0], at[1] - p[1]) < 0.7 * LEAST)) return;
    if (out.every((o) => Math.hypot(o[0] - p[0], o[1] - p[1]) > least)) out.push(p);
  };
  for (const { line, wet } of curtains) {
    if (wet[0]) add(line[0]!, 9);
    if (wet[1]) add(line.at(-1)!, 9);
  }
  for (const { line } of curtains)
    for (let i = 3; i < line.length - 3; i++) {
      const [a, b, d] = [line[i - 3]!, line[i]!, line[i + 3]!];
      const [ux, uy, vx, vy] = [b[0] - a[0], b[1] - a[1], d[0] - b[0], d[1] - b[1]];
      const turn = (ux * vx + uy * vy) / (Math.hypot(ux, uy) * Math.hypot(vx, vy) || 1);
      if (turn < 0.93) add(b, LEAST);
    }
  for (const { line } of curtains) {
    const long = line.length * STEP;
    const parts = Math.round(long / TOWERS);
    for (let k = 1; k < parts; k++) add(line[Math.round((k / parts) * (line.length - 1))]!, LEAST);
  }
  return out;
}

/** The wall itself, with its shadow, the walk along its top, and battlements close up. */
function drawCurtains(sheet: Sheet, curtains: readonly Curtain[], kind: WallKind): void {
  const { c, px, scale } = sheet;
  const thick = Math.max(THICK[kind][0], THICK[kind][1] * px);
  const edge = Math.min(1.6 * px, 0.42 * thick);
  const all = (colour: string, width: number, off = 0): void => {
    c.beginPath();
    for (const { line } of curtains) sheet.line(off === 0 ? line : shifted(line, off));
    sheet.stroke(colour, width);
  };
  c.lineCap = "butt";
  // The ground along a wall is kept clear.
  if (scale > 0.4) all(WORN, thick + 7);
  c.save();
  c.translate(0.31 * HIGH[kind], 0.39 * HIGH[kind]);
  all(SHADOW, thick + 0.4 * HIGH[kind]);
  c.restore();
  if (kind === "palisade") {
    all(ink(0.85), thick);
    c.setLineDash([Math.max(0.7, px), Math.max(0.35, 0.8 * px)]);
    all(PLANKS_SHADED, Math.max(0.6, thick - 1.1 * px));
    c.setLineDash([]);
  } else {
    all(ink(0.85), thick);
    all(STONE, thick - edge);
    if (scale > 1.1) {
      all("#e9dfc4", thick * 0.42);
      c.setLineDash([1.4, 1.1]);
      for (const side of [1, -1]) all(ink(0.38), 0.7, side * (thick / 2 - 0.6));
      c.setLineDash([]);
    }
  }
  c.lineCap = "round";
}

/** A wall on arches over a stream, with gratings that let the water through. */
function drawArches(sheet: Sheet, arches: readonly Point[][], kind: WallKind): void {
  const { c, px } = sheet;
  const thick = Math.max(THICK[kind][0], THICK[kind][1] * px);
  c.lineCap = "butt";
  for (const line of arches) {
    const stroke = (colour: string, width: number): void => {
      c.beginPath();
      sheet.line(line);
      sheet.stroke(colour, width);
    };
    c.save();
    c.translate(2, 2.6);
    stroke("rgba(40, 48, 58, 0.3)", thick);
    c.restore();
    stroke(ink(0.85), thick);
    stroke(kind === "palisade" ? PLANKS_SHADED : STONE_SHADED, Math.max(0.6, thick - 1.6 * px));
    c.setLineDash([Math.max(1.3, 1.2 * px), Math.max(1.9, 1.5 * px)]);
    stroke(ink(0.5), Math.max(0.6, thick - 1.6 * px));
    c.setLineDash([]);
  }
  c.lineCap = "round";
}

/** Towers of the kind of the wall: roofed drums, bastions, or platforms of planks. */
function drawTowers(sheet: Sheet, towers: readonly Point[], kind: WallKind): void {
  const { c, plan, px } = sheet;
  for (const [x, y] of towers) {
    if (!sheet.sees(x, y, 40)) continue;
    if (kind === "bastion") {
      const r = Math.max(9, 2.4 * px);
      drawBlock(sheet, bastion(x, y, r, plan.core), STONE, HIGH.bastion);
      if (r * sheet.scale < 7) continue;
      c.beginPath();
      sheet.line(bastion(x, y, 0.68 * r, plan.core), true);
      sheet.fill("#cfd2a0");
      sheet.stroke(ink(0.4), 0.6 * px);
    } else if (kind === "palisade") {
      const r = Math.max(2, 1.7 * px);
      drawBlock(sheet, square(x, y, r, [1, 0]), PLANKS, 5);
    } else drawTurret(sheet, x, y, Math.max(4.6, 2.2 * px), 10);
  }
}

/** A round tower under a pointed roof, whose slopes are lit from the north-west. */
function drawTurret(sheet: Sheet, x: number, y: number, r: number, height: number): void {
  const { c, plan, px } = sheet;
  const { roof } = plan.manners[0]!;
  const [lit, shaded] = ROOFS[roof === "thatch" ? "shingle" : roof][0]!;
  const ring = (k: number): Point[] =>
    Array.from({ length: 12 }, (_, i): Point => {
      const turn = ((i + 0.5) * Math.PI) / 6;
      return [x + Math.cos(turn) * r * k, y + Math.sin(turn) * r * k];
    });
  drawBlock(sheet, ring(1), STONE, height);
  if (r * sheet.scale < 3.4) return;
  const top = ring(0.76);
  top.forEach((p, i) => {
    const q = top[(i + 1) % 12]!;
    const falls = (p[0] + q[0] - 2 * x + p[1] + q[1] - 2 * y) / (2 * 0.76 * r * 1.4142);
    c.beginPath();
    sheet.line([p, q, [x, y]], true);
    sheet.fill(between(shaded, lit, 0.5 - 0.5 * falls));
  });
  c.beginPath();
  sheet.line(top, true);
  sheet.stroke(ink(0.7), 0.7 * px);
}

/** Two towers and an arch between them over the road. */
function drawGate(sheet: Sheet, { at, dir }: Gate, kind: WallKind): void {
  if (!sheet.sees(at[0], at[1], 40)) return;
  const { px } = sheet;
  const r = Math.max(kind === "palisade" ? 2.3 : 4.4, 2 * px);
  const beside = (side: number): Point => [
    at[0] - dir[1] * side * (OPENING + 0.4 * r),
    at[1] + dir[0] * side * (OPENING + 0.4 * r),
  ];
  const [one, two] = [beside(1), beside(-1)];
  const half = kind === "palisade" ? 0.9 : 2.4;
  const arch: Point[] = [
    [one[0] + dir[0] * half, one[1] + dir[1] * half],
    [two[0] + dir[0] * half, two[1] + dir[1] * half],
    [two[0] - dir[0] * half, two[1] - dir[1] * half],
    [one[0] - dir[0] * half, one[1] - dir[1] * half],
  ];
  drawBlock(sheet, arch, kind === "palisade" ? PLANKS_SHADED : STONE_SHADED, 6);
  for (const [x, y] of [one, two])
    if (kind === "palisade") drawBlock(sheet, square(x, y, r, dir), PLANKS, 6);
    else drawTurret(sheet, x, y, r, 12);
}

/** A flat shape with its shadow and an inked edge. */
function drawBlock(sheet: Sheet, points: readonly Point[], colour: string, height: number): void {
  const { c, px } = sheet;
  c.beginPath();
  sheet.line(shadowOf(points, height), true);
  sheet.fill(SHADOW);
  c.beginPath();
  sheet.line(points, true);
  sheet.fill(colour);
  sheet.stroke(ink(0.85), Math.min(0.9, 0.5 + 0.5 * sheet.scale) * px);
}

const square = (x: number, y: number, r: number, [u, v]: Point): Point[] => [
  [x + (u - v) * r, y + (v + u) * r],
  [x + (-u - v) * r, y + (-v + u) * r],
  [x + (-u + v) * r, y + (-v - u) * r],
  [x + (u + v) * r, y + (v - u) * r],
];

/** An arrowhead that points away from the middle of the town. */
function bastion(x: number, y: number, r: number, [mx, my]: Point): Point[] {
  const far = Math.hypot(x - mx, y - my) || 1;
  const a = (x - mx) / far;
  const b = (y - my) / far;
  const at = (out: number, side: number): Point => [
    x + (a * out - b * side) * r,
    y + (b * out + a * side) * r,
  ];
  return [at(1.9, 0), at(0.7, 1), at(-0.45, 0.62), at(-0.45, -0.62), at(0.7, -1)];
}
