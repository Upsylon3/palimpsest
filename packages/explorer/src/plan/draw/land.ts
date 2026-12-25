import { Biome, farmedIn, type CropKind, type Plan } from "@palimpsest/core";
import { contours } from "./contour.js";
import { chanceAt, distanceTo, drawBeasts, ink, mix, type Point, type Sheet } from "./sheet.js";

const PAPER = "#f3ecd8";
/** The paper takes a breath of the land it shows. */
const PAPER_OF: Partial<Record<Biome, string>> = {
  [Biome.Ice]: "#eeeee6",
  [Biome.Tundra]: "#ebe8d8",
  [Biome.Taiga]: "#ece8d0",
  [Biome.TemperateForest]: "#efead0",
  [Biome.TemperateGrassland]: "#f3ecd4",
  [Biome.Shrubland]: "#f2e6c8",
  [Biome.Desert]: "#f3e3c0",
  [Biome.Savanna]: "#f3e5c2",
  [Biome.TropicalForest]: "#e9e7c8",
  [Biome.Wetland]: "#e8e6cc",
  [Biome.Alpine]: "#ebe7da",
};
const WATER = "#dbd4bc";
const waterInk = (alpha: number): string => `rgba(52, 62, 78, ${alpha})`;

/** The colour the bare sheet has, so that what is not drawn yet looks like open land. */
export const paperOf = (plan: Plan): string => PAPER_OF[plan.ground.biome as Biome] ?? PAPER;

/** Reads the values kept at the corners of a plan's cells, in quarters of a metre, at any point. */
function reader(values: Int16Array, cells: number, half: number): (x: number, y: number) => number {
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

/** Whether a point lies in the sea or in a river, or within `margin` metres of one. */
export function waterOf({ ground, half }: Plan): (x: number, y: number, margin: number) => boolean {
  const sea = reader(ground.sea, ground.cells, half);
  const rivers = ground.rivers.map(({ width, line }) => {
    const xs = line.map((p) => p[0]);
    const ys = line.map((p) => p[1]);
    const box = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)] as const;
    return { width, line, box };
  });
  return (x, y, margin) => {
    if (ground.shore && sea(x, y) > -margin) return true;
    return rivers.some(({ width, line, box: [x0, x1, y0, y1] }) => {
      const reach = width / 2 + margin;
      if (x < x0 - reach || x > x1 + reach || y < y0 - reach || y > y1 + reach) return false;
      for (let i = 1; i < line.length; i++) {
        const [a, b] = [line[i - 1]!, line[i]!];
        if (x < Math.min(a[0], b[0]) - reach || x > Math.max(a[0], b[0]) + reach) continue;
        if (distanceTo(x, y, a, b) < reach) return true;
      }
      return false;
    });
  };
}

/** Bare land: the paper, and strokes down the slopes, longer where it is steeper. */
export function drawLand(sheet: Sheet): void {
  const { c, plan, px, left, right, top, bottom } = sheet;
  const { cells, high, sea, shore } = plan.ground;
  c.fillStyle = paperOf(plan);
  c.fillRect(left, top, right - left, bottom - top);

  const height = reader(high, cells, plan.half);
  const seaward = reader(sea, cells, plan.half);
  const reach = (2 * plan.half) / cells;
  const step = Math.max(11 * px, 10);
  c.beginPath();
  for (let y = Math.floor(top / step) * step; y < bottom; y += step) {
    for (let x = Math.floor(left / step) * step; x < right; x += step) {
      const u = x + (chanceAt(x, y) - 0.5) * step;
      const v = y + (chanceAt(y, x) - 0.5) * step;
      const east = (height(u + reach, v) - height(u - reach, v)) / (2 * reach);
      const south = (height(u, v + reach) - height(u, v - reach)) / (2 * reach);
      const slope = Math.hypot(east, south);
      if (slope < 0.085 || (shore && seaward(u, v) > -5)) continue;
      const long = Math.min(step * 1.4, step * (0.35 + slope * 3)) / slope;
      c.moveTo(u, v);
      c.lineTo(u - east * long, v - south * long);
    }
  }
  sheet.stroke(ink(0.27), 0.7 * px);
}

/** Which fields are worked in the year: those within reach that the place has not grown over. */
function workedFields({ plan, year }: Sheet): boolean[] {
  const reach = farmedIn(plan, year);
  return plan.fields.map((f, i) => f.reach <= reach && plan.fieldUntil[i]! > year);
}

/** What grows on a field gives its colour. */
const cropColour = (use: number): string =>
  use < 0.33
    ? "#e8d9ac"
    : use < 0.62
      ? "#e2dbb2"
      : use < 0.8
        ? "#d6d7ab"
        : use < 0.9
          ? "#ece0bc"
          : "#cfd3a2";

/**
 * How a crop that is grown to sell looks: its ground, how far apart its rows are (metres), and
 * whether they are plants in a row, trees or hedges.
 */
const CROP_LOOKS: Readonly<
  Record<CropKind, { ground: string; gap: number; as: "plants" | "trees" | "hedges"; ink: string }>
> = {
  vines: { ground: "#dcdcac", gap: 5.5, as: "plants", ink: "rgba(86,104,50,0.85)" },
  olives: { ground: "#e6dfb4", gap: 11, as: "trees", ink: "#b4ba92" },
  mulberries: { ground: "#dfe0b0", gap: 9, as: "trees", ink: "#a9bd7e" },
  tea: { ground: "#d3dba6", gap: 6, as: "hedges", ink: "rgba(92,122,58,0.7)" },
  cane: { ground: "#d2dd9a", gap: 4, as: "hedges", ink: "rgba(122,148,62,0.75)" },
  dyes: { ground: "#dcc3c0", gap: 7, as: "hedges", ink: "rgba(140,74,82,0.45)" },
  flax: { ground: "#cdd7e0", gap: 7, as: "hedges", ink: "rgba(84,108,146,0.4)" },
};

/** The crop that a field bears in the year, if it bears one to sell. */
function cropOn({ plan, year }: Sheet, field: number): CropKind | null {
  const crop = plan.crops[plan.fieldCrop[field]! - 1];
  return crop !== undefined && crop.from <= year && crop.until > year ? crop.kind : null;
}

/** The rows of a crop on a field: dots, round crowns or thick lines along its furrows. */
function drawRows(sheet: Sheet, corners: readonly Point[], furrow: Point, kind: CropKind): void {
  const { c, px } = sheet;
  const look = CROP_LOOKS[kind];
  const [a, , b] = corners as [Point, Point, Point];
  const [mx, my] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const [dx, dy] = furrow;
  // From far off fewer rows are drawn, never closer than can be told apart.
  const gap = Math.max(look.gap, (look.as === "trees" ? 5 : 3.4) * px);
  const wide = Math.ceil(Math.hypot(a[0] - b[0], a[1] - b[1]) / gap);
  const r = Math.max(2.7, 1.5 * px);
  c.beginPath();
  for (let row = -wide; row <= wide; row++) {
    const x = mx - dy * row * gap;
    const y = my + dx * row * gap;
    const inside = within(corners, x, y, dx, dy);
    if (inside === null) continue;
    if (look.as !== "trees") {
      c.moveTo(x + dx * inside.from, y + dy * inside.from);
      c.lineTo(x + dx * inside.to, y + dy * inside.to);
      continue;
    }
    for (let at = inside.from + gap / 2; at < inside.to - gap / 4; at += gap) {
      const [tx, ty] = [x + dx * at, y + dy * at];
      c.moveTo(tx + r, ty);
      c.arc(tx, ty, r, 0, 2 * Math.PI);
    }
  }
  if (look.as === "trees") {
    sheet.fill(look.ink);
    return sheet.stroke(ink(0.5), 0.6 * px);
  }
  if (look.as === "plants") c.setLineDash([1.5 * px, 1.7 * px]);
  sheet.stroke(look.ink, (look.as === "plants" ? 1.5 : 1.1) * px);
  c.setLineDash([]);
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

/** The fields worked in the year, with their furrows, inside hedges or open. */
export function drawFields(sheet: Sheet): void {
  const { c, plan, px } = sheet;
  const hedged = plan.hedge > 0.5;
  const worked = workedFields(sheet);
  plan.fields.forEach((field, i) => {
    const a = field.corners[0]!;
    const b = field.corners[2]!;
    if (!worked[i] || !sheet.sees(a[0], a[1], 420)) return;
    const mx = (a[0] + b[0]) / 2;
    const my = (a[1] + b[1]) / 2;
    const inward = 1.6 / Math.max(20, Math.hypot(a[0] - mx, a[1] - my));
    const corners = field.corners.map(([x, y]): Point => [mix(x, mx, inward), mix(y, my, inward)]);
    c.beginPath();
    sheet.line(corners, true);
    const crop = cropOn(sheet, i);
    sheet.fill(crop === null ? cropColour(field.use) : CROP_LOOKS[crop].ground);
    if (hedged) c.setLineDash([2.6 * px, 1.7 * px]);
    sheet.stroke(ink(hedged ? 0.5 : 0.26), (hedged ? 1 : 0.6) * px);
    c.setLineDash([]);
    if (crop !== null) return drawRows(sheet, corners, field.furrow, crop);
    if (field.use >= 0.8 || plan.strip <= 0.28) return;
    const gap = Math.max(4.2 * px, 8 + 15 * (1 - plan.strip));
    const [dx, dy] = field.furrow;
    const wide = Math.ceil(Math.hypot(a[0] - b[0], a[1] - b[1]) / gap);
    c.beginPath();
    for (let row = -wide; row <= wide; row++) {
      const x = mx - dy * row * gap;
      const y = my + dx * row * gap;
      const inside = within(corners, x, y, dx, dy);
      if (inside === null) continue;
      c.moveTo(x + dx * inside.from, y + dy * inside.from);
      c.lineTo(x + dx * inside.to, y + dy * inside.to);
    }
    sheet.stroke(ink(0.15), 0.6 * px);
  });
}

/** The sea and the rivers: a dark edge, the water, and lines along the shore as on the map. */
export function drawWater(sheet: Sheet): void {
  const { c, plan, px } = sheet;
  const { cells, sea, shore, rivers } = plan.ground;
  const seaAt = (metres: number): void => {
    c.beginPath();
    for (const line of contours(sea, cells, plan.half, metres * 4)) sheet.line(line, true);
  };
  const riverBeds = (colour: string, wider: number): void => {
    for (const { line, width } of rivers) {
      c.beginPath();
      sheet.line(line);
      sheet.stroke(colour, Math.max(width, 1.2 * px) + wider);
    }
  };
  if (shore) {
    seaAt(0);
    sheet.stroke(waterInk(0.95), 2.6 * px);
  }
  riverBeds(waterInk(0.95), 2.4 * px);
  if (shore) {
    seaAt(0);
    c.fillStyle = WATER;
    c.fill("evenodd");
  }
  riverBeds(WATER, 0);
  if (!shore) return;
  for (const [out, alpha] of [
    [3.5, 0.5],
    [8, 0.36],
    [14, 0.24],
    [22, 0.15],
  ] as const) {
    seaAt(out * px);
    sheet.stroke(waterInk(alpha), 0.8 * px);
  }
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

/** The trees that stand in the year, each with its shadow. */
export function drawTrees(sheet: Sheet): void {
  const { c, plan, px, year } = sheet;
  const worked = workedFields(sheet);
  const dark = plan.ground.biome === Biome.Taiga || plan.ground.biome === Biome.Alpine;
  const size = Math.max(3.1, 1.8 * px);
  const stand: [number, number, number][] = [];
  plan.treeField.forEach((field, i) => {
    const x = plan.trees[2 * i]!;
    const y = plan.trees[2 * i + 1]!;
    if (plan.treeUntil[i]! <= year || (field >= 0 && worked[field]) || !sheet.sees(x, y, 9)) return;
    stand.push([x, y, size * (0.8 + 0.5 * chanceAt(x, y))]);
  });
  const crowns = (dx: number, dy: number): void => {
    c.beginPath();
    for (const [x, y, r] of stand) {
      c.moveTo(x + dx + r, y + dy);
      c.arc(x + dx, y + dy, r, 0, 2 * Math.PI);
    }
  };
  crowns(1.1, 1.3);
  sheet.fill(ink(0.22));
  crowns(0, 0);
  sheet.fill(dark ? "#b3b98c" : "#c3c491");
  sheet.stroke(ink(0.6), 0.7 * px);
}
