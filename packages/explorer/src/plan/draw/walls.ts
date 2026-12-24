import type { Plan } from "@palimpsest/core";
import { waterOf } from "./land.js";
import { ink, type Point, type Sheet } from "./sheet.js";

type Wall = Plan["walls"][number];
type WallKind = Wall["phases"][number]["wall"];

const STONE = "#d9caa3";
const GATE = "#c9b48c";

/** How thick each kind of wall is, m, and at least, CSS px. */
const THICK: Record<WallKind, readonly [number, number]> = {
  palisade: [1.6, 1.2],
  stone: [3.4, 2],
  bastion: [5.5, 2.6],
};
/** Half the opening at a gate, m. */
const OPENING = 5.5;
/** How far apart the towers stand along a straight wall, m. */
const TOWERS = 48;

/** How a wall stands in the year; null before it was raised and once it is gone. */
export function wallIn({ phases, until }: Wall, year: number): WallKind | null {
  if (phases[0]!.year > year || until <= year) return null;
  return phases.filter((p) => p.year <= year).at(-1)!.wall;
}

/** The walls that stand in the year, with their towers and gates. */
export function drawWalls(sheet: Sheet): void {
  const inWater = waterOf(sheet.plan);
  for (const wall of sheet.plan.walls) {
    const kind = wallIn(wall, sheet.year);
    if (kind !== null) drawWall(sheet, wall, kind, inWater);
  }
}

function drawWall(
  sheet: Sheet,
  { polygon, gates: all }: Wall,
  kind: WallKind,
  inWater: (x: number, y: number, margin: number) => boolean,
): void {
  const { c, plan, px, year } = sheet;
  const gates = all.filter((g) => g.from <= year);
  const nearGate = (x: number, y: number, reach: number): boolean =>
    gates.some(({ at }) => Math.hypot(at[0] - x, at[1] - y) < reach);
  const towers: Point[] = [];

  // The line of the wall, broken at its gates and where it meets the water.
  c.beginPath();
  polygon.forEach(([ax, ay], i) => {
    const [bx, by] = polygon[(i + 1) % polygon.length]!;
    const long = Math.hypot(bx - ax, by - ay);
    const steps = Math.max(2, Math.ceil(long / 4));
    const apart = Math.max(6, Math.round(steps / Math.max(1, Math.round(long / TOWERS))));
    let drawing = false;
    for (let k = 0; k <= steps; k++) {
      const x = ax + ((bx - ax) * k) / steps;
      const y = ay + ((by - ay) * k) / steps;
      const wet = inWater(x, y, 1.5);
      if (!wet && k < steps && k % apart === 0) towers.push([x, y]);
      if (wet || nearGate(x, y, OPENING)) drawing = false;
      else {
        if (drawing) c.lineTo(x, y);
        else c.moveTo(x, y);
        drawing = true;
      }
    }
  });
  const thick = Math.max(THICK[kind][0], THICK[kind][1] * px);
  c.lineCap = "butt";
  if (kind === "palisade") c.setLineDash([Math.max(2.2, 2 * px), Math.max(0.8, 0.8 * px)]);
  sheet.stroke(ink(0.95), thick);
  c.setLineDash([]);
  if (kind !== "palisade") sheet.stroke(STONE, Math.max(0.6, thick - 1.7 * px));
  c.lineCap = "round";

  if (kind !== "palisade") {
    c.beginPath();
    const r = Math.max(kind === "bastion" ? 8 : 4.2, 2.2 * px);
    for (const [x, y] of towers) {
      if (nearGate(x, y, 14)) continue;
      if (kind === "bastion") sheet.line(bastion(x, y, r, plan.core), true);
      else {
        c.moveTo(x + r, y);
        c.arc(x, y, r, 0, 2 * Math.PI);
      }
    }
    sheet.fill(STONE);
    sheet.stroke(ink(0.95), px);
  }

  // Two towers beside every gate.
  c.beginPath();
  const r = Math.max(kind === "palisade" ? 2.4 : 4.4, 2.2 * px);
  for (const { at, dir } of gates) {
    for (const side of [1, -1]) {
      const x = at[0] - dir[1] * side * (OPENING + r * 0.5);
      const y = at[1] + dir[0] * side * (OPENING + r * 0.5);
      c.rect(x - r, y - r, 2 * r, 2 * r);
    }
  }
  sheet.fill(GATE);
  sheet.stroke(ink(0.95), px);
}

/** An arrowhead that points away from the middle of the town. */
function bastion(x: number, y: number, r: number, [mx, my]: Point): Point[] {
  const far = Math.hypot(x - mx, y - my) || 1;
  const a = (x - mx) / far;
  const b = (y - my) / far;
  const at = (out: number, side: number): Point => [
    x + (a * out - b * side) * r,
    y + (b * out + a * side) * r,
  ];
  return [at(2, 0), at(0.7, 1), at(-0.3, 0.6), at(-0.3, -0.6), at(0.7, -1)];
}
