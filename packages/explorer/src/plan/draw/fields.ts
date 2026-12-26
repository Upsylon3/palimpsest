import { farmedIn, type CropKind, type Plan } from "@palimpsest/core";
import { CROP_LOOKS, FIELDS, HEDGE, ROWLESS } from "./palette.js";
import {
  Batches,
  ByColour,
  chanceAt,
  drawBeasts,
  ink,
  mix,
  trace,
  type Point,
  type Sheet,
} from "./sheet.js";
import { waterOf } from "./water.js";

type Field = Plan["fields"][number];

/** Which fields are worked in the year: those within reach that the place has not grown over. */
export function workedFields(plan: Plan, year: number): boolean[] {
  const reach = farmedIn(plan, year);
  return plan.fields.map((f, i) => f.reach <= reach && plan.fieldUntil[i]! > year);
}

/** The crop that a field bears in the year, if it bears one to sell. */
function cropOn({ plan, year }: Sheet, field: number): CropKind | null {
  const crop = plan.crops[plan.fieldCrop[field]! - 1];
  return crop !== undefined && crop.from <= year && crop.until > year ? crop.kind : null;
}

/** The part of the line through (`x`, `y`) along (`dx`, `dy`) that lies within a field, as lengths. */
function within(corners: readonly Point[], x: number, y: number, dx: number, dy: number) {
  let from = -1e9;
  let to = 1e9;
  let area = 0;
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % corners.length]!;
    area += a[0] * b[1] - b[0] * a[1];
  });
  const side = area > 0 ? 1 : -1;
  for (let i = 0; i < corners.length; i++) {
    const a = corners[i]!;
    const b = corners[(i + 1) % corners.length]!;
    const nx = (b[1] - a[1]) * side;
    const ny = (a[0] - b[0]) * side;
    const towards = dx * nx + dy * ny;
    const room = (a[0] - x) * nx + (a[1] - y) * ny;
    if (Math.abs(towards) < 1e-6) {
      if (room < 0) return null;
    } else if (towards > 0) to = Math.min(to, room / towards);
    else from = Math.max(from, room / towards);
  }
  return to - from > 6 ? { from, to } : null;
}

/** A field that is drawn: its outline, its middle, and how far its corners reach from there. */
class Plot {
  readonly corners: Point[];
  readonly x: number;
  readonly y: number;
  readonly reach: number;

  constructor(
    readonly field: Field,
    inset: number,
  ) {
    const n = field.corners.length;
    this.x = field.corners.reduce((sum, p) => sum + p[0] / n, 0);
    this.y = field.corners.reduce((sum, p) => sum + p[1] / n, 0);
    this.reach = Math.max(...field.corners.map(([x, y]) => Math.hypot(x - this.x, y - this.y)));
    const inward = inset / Math.max(20, this.reach);
    this.corners = field.corners.map(([x, y]): Point => [
      mix(x, this.x, inward),
      mix(y, this.y, inward),
    ]);
  }

  /** Per row along the furrows, `gap` metres apart, where it begins and ends. */
  rows(gap: number, each: (from: Point, to: Point, row: number) => void): void {
    const [dx, dy] = this.field.furrow;
    const wide = Math.ceil(this.reach / gap);
    for (let row = -wide; row <= wide; row++) {
      const x = this.x - dy * row * gap;
      const y = this.y + dx * row * gap;
      const inside = within(this.corners, x, y, dx, dy);
      if (inside === null) continue;
      const at = (d: number): Point => [x + dx * d, y + dy * d];
      each(at(inside.from), at(inside.to), row);
    }
  }
}

/** The rows of a crop on a field: dots, round crowns or thick lines along its furrows. */
function drawRows(sheet: Sheet, plot: Plot, kind: CropKind): void {
  const { c, px, scale } = sheet;
  const look = CROP_LOOKS[kind];
  // From far off fewer rows are drawn, never closer than can be told apart.
  const gap = Math.max(look.gap, (look.as === "trees" ? 5 : 3.4) * px);
  if (look.as !== "trees") {
    // From far off a field is one tone.
    c.globalAlpha = Math.min(1, 0.5 + scale);
    c.beginPath();
    plot.rows(gap, (from, to) => {
      c.moveTo(from[0], from[1]);
      c.lineTo(to[0], to[1]);
    });
    const plants = look.as === "plants";
    // Single plants cannot be told apart from far off.
    if (plants && scale > 1.1) c.setLineDash([1.4, 1.5]);
    sheet.stroke(look.ink, Math.max(plants ? 1.5 : 2, (plants ? 1.5 : 1.1) * px));
    c.setLineDash([]);
    c.globalAlpha = 1;
    return;
  }
  const r = Math.max(2.7, 1.5 * px);
  const crowns = new Batches();
  const shadows = new Batches();
  const [dx, dy] = plot.field.furrow;
  plot.rows(gap, (from, to) => {
    const long = Math.hypot(to[0] - from[0], to[1] - from[1]);
    for (let at = gap / 2; at < long - gap / 4; at += gap) {
      const [x, y] = [from[0] + dx * at, from[1] + dy * at];
      crowns.addRound(x, y, r);
      if (scale > 0.6) shadows.addRound(x + 0.9, y + 1.1, r);
    }
  });
  shadows.fill(c, "rgba(52, 56, 34, 0.26)");
  crowns.fill(c, look.ink);
  crowns.stroke(c, ink(0.36), 0.6 * px);
}

/** The fields worked in the year, with their strips and furrows, inside hedges or open. */
export function drawFields(sheet: Sheet, isWorked: readonly boolean[]): void {
  const { c, plan, px, scale } = sheet;
  const isHedged = plan.hedge > 0.5;
  const striped = plan.strip > 0.28;
  const grounds = new ByColour();
  const strips = new ByColour();
  const furrows = new Batches();
  const edges = new Batches();
  const hedges = new Map<string, readonly [Point, Point]>();
  const stooks: Point[] = [];
  const beasts: Point[] = [];
  const sold: [Plot, CropKind][] = [];
  plan.fields.forEach((field, i) => {
    if (!isWorked[i]) return;
    if (!sheet.seesAny(field.corners, 10)) return;
    const plot = new Plot(field, isHedged ? 0 : 1.4);
    const { corners } = plot;
    if (isHedged) addSides(hedges, corners);
    else edges.add(corners);
    const crop = cropOn(sheet, i);
    if (crop !== null) {
      grounds.of(CROP_LOOKS[crop].ground).add(corners);
      return void sold.push([plot, crop]);
    }
    const chance = chanceAt(plot.x, plot.y);
    const { shades } = FIELDS.find((f) => field.use < f.until) ?? FIELDS.at(-1)!;
    const shade = Math.floor(chance * 3);
    grounds.of(shades[shade]!).add(corners);
    if (field.use >= ROWLESS) {
      if (field.use > 0.9 && chance > 0.55 && scale > 0.5) graze(beasts, plot, chance);
      return;
    }
    if (striped) {
      const gap = 9 + 14 * (1 - plan.strip);
      if (gap > 2.6 * px) {
        const other = strips.of(shades[(shade + 1) % 3]!);
        let last: [Point, Point] | null = null;
        plot.rows(gap, (from, to, row) => {
          if (last !== null && row % 2 === 0) other.add([...last, to, from]);
          last = [from, to];
        });
      }
    }
    if (scale > 0.45) {
      plot.rows(Math.max(3, 3.6 * px), (from, to) => {
        const path = furrows.next();
        path.moveTo(from[0], from[1]);
        path.lineTo(to[0], to[1]);
        // Sheaves stand in heaps on a field that is being reaped.
        if (field.use < 0.12 && scale > 1 && chanceAt(from[0], from[1]) > 0.55)
          for (let t = 0.12; t < 0.95; t += 0.16)
            stooks.push([mix(from[0], to[0], t), mix(from[1], to[1], t)]);
      });
    }
  });
  grounds.fill(c);
  strips.fill(c);
  furrows.stroke(c, ink(0.09), 0.6 * px);
  // The grass between open fields.
  edges.stroke(c, "rgba(126, 128, 74, 0.4)", Math.max(0.9, 0.7 * px));
  drawHedges(sheet, [...hedges.values()]);
  for (const [plot, crop] of sold) drawRows(sheet, plot, crop);
  drawStooks(sheet, stooks);
  drawBeasts(sheet, beasts);
}

/** Adds the sides of a field to those that are there: two neighbours share one hedge. */
function addSides(hedges: Map<string, readonly [Point, Point]>, corners: readonly Point[]): void {
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % corners.length]!;
    const [from, to] = a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]) ? [a, b] : [b, a];
    hedges.set(`${from[0]} ${from[1]} ${to[0]} ${to[1]}`, [from, to]);
  });
}

/** Hedges: a line from far off, rows of bushes close up. */
function drawHedges({ c, px, scale }: Sheet, hedges: readonly (readonly [Point, Point])[]): void {
  const lines = new Batches();
  for (const line of hedges) trace(lines.next(), line);
  if (scale < 1.2) return lines.stroke(c, HEDGE, Math.max(1.9, 0.9 * px));
  const stroke = (off: number, colour: string, wide: number, apart = 0): void => {
    c.save();
    c.translate(off, off * 1.2);
    // Dots along the line are bushes.
    if (apart > 0) c.setLineDash([0.01, apart]);
    lines.stroke(c, colour, wide);
    c.restore();
  };
  stroke(1, "rgba(52, 56, 34, 0.24)", 2.4);
  stroke(0, "#96a569", 3.4, 2.9);
  stroke(-0.35, "rgba(226, 232, 178, 0.55)", 1.5, 4.3);
}

/** A few beasts at grass in a field. */
function graze(beasts: Point[], { x, y }: Plot, chance: number): void {
  const many = 4 + Math.floor(chance * 9);
  for (let k = 0; k < many; k++) {
    const turn = k * 2.4 + chance * 6;
    const far = 5.5 * Math.sqrt(k + 0.5) * (0.7 + 0.6 * chanceAt(x + k, y));
    beasts.push([x + Math.cos(turn) * far, y + Math.sin(turn) * far * 0.8]);
  }
}

function drawStooks({ c, px }: Sheet, at: readonly Point[]): void {
  if (at.length === 0) return;
  const [heaps, shadows] = [new Batches(), new Batches()];
  for (const [x, y] of at) {
    heaps.addRound(x, y, 0.95);
    shadows.addRound(x + 0.6, y + 0.7, 0.95);
  }
  shadows.fill(c, ink(0.22));
  heaps.fill(c, "#d9bd72");
  heaps.stroke(c, ink(0.4), 0.5 * px);
}

/** Metres between the places where a herd may graze, and the side of a square that counts as built on. */
const PASTURE = 130;
const BUILT = 60;

/** The herds of a people that lives by them, out on the open land. */
export function drawHerds(sheet: Sheet): void {
  const { plan, year, scale, left, right, top, bottom } = sheet;
  const people = plan.people[year - plan.founded] ?? 0;
  if (plan.manners[0]!.way !== "herding" || people <= 0 || scale < 0.22) return;
  const reach = Math.max(420, Math.sqrt((people * 9000) / Math.PI));
  const fields = farmedIn(plan, year) * 1.15;
  const near = new Set<string>();
  const square = (x: number, y: number): string =>
    `${Math.round(x / BUILT)}/${Math.round(y / BUILT)}`;
  plan.houseLot.forEach((lot, i) => {
    if (plan.houseFrom[i]! > year || plan.houseTo[i]! <= year) return;
    const [x, y] = [plan.lots[lot * 6]!, plan.lots[lot * 6 + 1]!];
    for (const dx of [-BUILT, 0, BUILT])
      for (const dy of [-BUILT, 0, BUILT]) near.add(square(x + dx, y + dy));
  });
  const isWet = waterOf(plan);
  const beasts: Point[] = [];
  for (let v = Math.floor(top / PASTURE) - 1; v <= bottom / PASTURE + 1; v++)
    for (let u = Math.floor(left / PASTURE) - 1; u <= right / PASTURE + 1; u++) {
      if (chanceAt(u * 3 + 1, v * 3 + 2) > 0.4) continue;
      const x = (u + 0.8 * chanceAt(u, v)) * PASTURE;
      const y = (v + 0.8 * chanceAt(v, u)) * PASTURE;
      const far = Math.hypot(x - plan.core[0], y - plan.core[1]);
      if (far < fields || far > reach || near.has(square(x, y)) || isWet(x, y, 24)) continue;
      const many = 8 + Math.floor(chanceAt(y, x) * 15);
      for (let k = 0; k < many; k++) {
        const d = 3.4 * Math.sqrt(k + 0.6) * (0.75 + 0.5 * chanceAt(k, x));
        beasts.push([x + Math.cos(k * 2.4) * d * 1.5, y + Math.sin(k * 2.4) * d]);
      }
    }
  drawBeasts(sheet, beasts);
}
