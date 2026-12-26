import { AWNINGS, STONE } from "./palette.js";
import { Batches, chanceAt, ink, noiseAt, type Point, type Sheet } from "./sheet.js";
import { peopleIn, placesOf } from "./streets.js";
import { drawCrowns, type Crown } from "./trees.js";

/** From which scale on there is something to see on an open place, CSS px per metre. */
const SEEN_FROM = 0.8;
/** Metres from stall to stall along a row, and from row to row. */
const STALL = 5.2;
const ROW = 8.2;

/** How far a point lies inside a polygon, m; below 0 outside it. */
function inside(polygon: readonly Point[], x: number, y: number): number {
  let isIn = false;
  let least = Infinity;
  polygon.forEach(([ax, ay], i) => {
    const [bx, by] = polygon[(i + 1) % polygon.length]!;
    if (ay > y !== by > y && x < ax + ((y - ay) / (by - ay)) * (bx - ax)) isIn = !isIn;
    const [dx, dy] = [bx - ax, by - ay];
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    least = Math.min(least, Math.hypot(x - ax - dx * t, y - ay - dy * t));
  });
  return isIn ? least : -least;
}

/** What stands on the open places: stalls round a market cross, or trees round a well. */
export function drawPlaces(sheet: Sheet): void {
  const { plan, year, scale } = sheet;
  if (scale < SEEN_FROM || year >= plan.end) return;
  const people = peopleIn(sheet);
  const works = plan.works.filter((w) => w.from <= year && w.to > year);
  const isFree = (x: number, y: number): boolean =>
    works.every((w) => Math.hypot(w.at[0] - x, w.at[1] - y) > 0.5 * Math.hypot(w.long, w.wide) + 5);
  for (const { place, isBare } of placesOf(sheet)) {
    const { polygon } = place;
    const n = polygon.length;
    const x = polygon.reduce((sum, p) => sum + p[0] / n, 0);
    const y = polygon.reduce((sum, p) => sum + p[1] / n, 0);
    const reach = Math.max(...polygon.map((p) => Math.hypot(p[0] - x, p[1] - y)));
    if (!sheet.sees(x, y, reach)) continue;
    const middle = (
      [
        [0, 0],
        [0.4, 0],
        [-0.4, 0],
        [0, 0.4],
      ] as const
    )
      .map(([u, v]): Point => [x + u * reach, y + v * reach])
      .find(([a, b]) => isFree(a, b) && inside(polygon, a, b) > 6);
    if (place.marketYear <= year) drawMarket(sheet, polygon, [x, y], reach, people, isFree, middle);
    if (!isBare || place.marketYear > year) drawGreen(sheet, polygon, isFree);
    if (middle !== undefined) drawWell(sheet, middle, place.marketYear <= year);
  }
}

/** Rows of stalls under awnings, more of them the more people come. */
function drawMarket(
  { c, px, scale }: Sheet,
  polygon: readonly Point[],
  [x, y]: Point,
  reach: number,
  people: number,
  isFree: (x: number, y: number) => boolean,
  middle: Point | undefined,
): void {
  // The rows follow the longest side of the place.
  let [dx, dy] = [1, 0];
  let longest = 0;
  polygon.forEach((a, i) => {
    const b = polygon[(i + 1) % polygon.length]!;
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (long > longest) [longest, dx, dy] = [long, (b[0] - a[0]) / long, (b[1] - a[1]) / long];
  });
  const busy = Math.min(0.78, 0.44 + people / 40000);
  const [cloths, seams, shadows] = [AWNINGS.map(() => new Batches()), new Batches(), new Batches()];
  const [across, along] = [Math.ceil(reach / ROW), Math.ceil(reach / STALL)];
  for (let v = -across; v <= across; v++)
    for (let u = -along; u <= along; u++) {
      // Every sixth row and column is left open to walk.
      if (v % 5 === 0 || u % 7 === 0) continue;
      const [a, b] = [u * STALL, v * ROW + (u % 2) * 0.4];
      const [px0, py0] = [x + dx * a - dy * b, y + dy * a + dx * b];
      const chance = chanceAt(px0, py0);
      if (noiseAt(px0 / 26, py0 / 26) + 0.25 * (chance - 0.5) > busy) continue;
      if (inside(polygon, px0, py0) < 7 || !isFree(px0, py0)) continue;
      if (middle !== undefined && Math.hypot(px0 - middle[0], py0 - middle[1]) < 9) continue;
      const [w, d] = [1.9 + 0.4 * chance, 1.5];
      const at = (p: number, q: number): Point => [px0 + dx * p - dy * q, py0 + dy * p + dx * q];
      const cloth = [at(-w, -d), at(w, -d), at(w, d), at(-w, d)];
      shadows.add(cloth, 0.7, 0.9);
      cloths[Math.floor(chanceAt(py0, px0) * cloths.length)]!.add(cloth);
      seams.add([at(-w, 0), at(w, 0)]);
    }
  shadows.fill(c, ink(0.26));
  cloths.forEach((batches, i) => {
    batches.fill(c, AWNINGS[i]!);
    batches.stroke(c, ink(0.55), 0.55 * px);
  });
  if (scale > 1.8) seams.stroke(c, ink(0.3), 0.45 * px);
}

/** Trees round the edge of a village green. */
function drawGreen(
  sheet: Sheet,
  polygon: readonly Point[],
  isFree: (x: number, y: number) => boolean,
): void {
  const crowns: Crown[] = [];
  polygon.forEach(([ax, ay], i) => {
    const [bx, by] = polygon[(i + 1) % polygon.length]!;
    const long = Math.hypot(bx - ax, by - ay);
    const n = Math.max(1, Math.round(long / 13));
    for (let k = 0; k < n; k++) {
      const [x, y] = [ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n];
      const chance = chanceAt(x, y);
      if (chance > 0.42) continue;
      // A little inwards: the polygon runs one way round, so try both sides.
      const [nx, ny] = [-(by - ay) / (long || 1), (bx - ax) / (long || 1)];
      const at = [7, -7]
        .map((d): Point => [x + nx * d, y + ny * d])
        .find(([a, b]) => inside(polygon, a, b) > 5 && isFree(a, b));
      if (at !== undefined)
        crowns.push({ x: at[0], y: at[1], r: 3.4 + 4 * chance, chance: chanceAt(y, x) });
    }
  });
  drawCrowns(sheet, crowns);
}

/** A well with its rim, or a market cross on its steps. */
function drawWell({ c, px }: Sheet, [x, y]: Point, isCross: boolean): void {
  const round = (r: number, colour: string, dx = 0): void => {
    c.beginPath();
    c.arc(x + dx, y + dx * 1.2, r, 0, 2 * Math.PI);
    c.fillStyle = colour;
    c.fill();
  };
  const edge = (): void => {
    c.strokeStyle = ink(0.75);
    c.lineWidth = 0.6 * px;
    c.stroke();
  };
  const r = Math.max(isCross ? 2.6 : 1.7, 2.2 * px);
  round(r, ink(0.24), 0.9);
  round(r, STONE);
  edge();
  if (!isCross) {
    round(0.58 * r, "#7f949a");
    return edge();
  }
  round(0.62 * r, "#e9dfc2");
  edge();
  c.beginPath();
  c.moveTo(x - 0.4 * r, y);
  c.lineTo(x + 0.4 * r, y);
  c.moveTo(x, y - 0.4 * r);
  c.lineTo(x, y + 0.4 * r);
  c.strokeStyle = ink(0.85);
  c.lineWidth = Math.max(0.35, 0.8 * px);
  c.stroke();
}
