import { AWNINGS, STONE, STONE_SHADED } from "./palette.js";
import { Batches, chanceAt, ink, mix, noiseAt, type Point, type Sheet } from "./sheet.js";
import { SHADOW } from "./shadows.js";
import { CITY, peopleIn, placesOf } from "./streets.js";
import { drawCrowns, type Crown } from "./trees.js";

/** From which scale on there is something to see on an open place, and its ink, CSS px per metre. */
const SEEN_FROM = 0.32;
const INKED_FROM = 0.7;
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

/** How much of a place the stalls take where there is no market: only what hawkers bring. */
const HAWKERS = 0.24;

/** What stands on the open places: stalls round a market cross, or trees round a well or a fountain. */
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
    const [hasMarket, isCity] = [place.marketYear <= year, people > CITY];
    if (isCity) drawPaving(sheet, polygon, middle ?? [x, y]);
    if (hasMarket || isCity) {
      const busy = hasMarket ? Math.min(0.78, 0.44 + people / 40000) : HAWKERS;
      drawStalls(sheet, polygon, [x, y], reach, busy, isFree, middle);
    }
    if (!isBare || !hasMarket) drawGreen(sheet, polygon, isFree);
    if (middle === undefined) continue;
    if (isCity && !hasMarket) drawFountain(sheet, middle);
    else drawWell(sheet, middle, hasMarket);
  }
}

/** The pattern a city lays its squares in: a band along the houses, and rays from the middle to it. */
function drawPaving(sheet: Sheet, polygon: readonly Point[], [x, y]: Point): void {
  const { c, px } = sheet;
  const ring = (metres: number): Point[] =>
    polygon.map(([a, b]) => {
      const far = Math.hypot(a - x, b - y) || 1;
      const t = Math.max(0, 1 - metres / far);
      return [mix(x, a, t), mix(y, b, t)];
    });
  const [outer, inner] = [ring(5), ring(6.6)];
  c.beginPath();
  sheet.line(outer, true);
  sheet.line(inner, true);
  c.fillStyle = "rgba(122, 96, 62, 0.16)";
  c.fill("evenodd");
  // A ray to every corner, or to eight points of a round place.
  c.beginPath();
  const every = Math.max(1, Math.round(inner.length / 8));
  inner.forEach((p, i) => {
    if (i % every !== 0) return;
    const far = Math.hypot(p[0] - x, p[1] - y);
    if (far < 14) return;
    c.moveTo(mix(x, p[0], 9 / far), mix(y, p[1], 9 / far));
    c.lineTo(p[0], p[1]);
  });
  sheet.stroke("rgba(122, 96, 62, 0.2)", 1.3);
  c.beginPath();
  c.arc(x, y, 9, 0, 2 * Math.PI);
  sheet.stroke("rgba(122, 96, 62, 0.24)", Math.max(1.3, px));
}

/** Rows of stalls under awnings, on as much of the place as is `busy`. */
function drawStalls(
  { c, px, scale }: Sheet,
  polygon: readonly Point[],
  [x, y]: Point,
  reach: number,
  busy: number,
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
  // From far off a market is a crowd of coloured dots.
  if (scale > INKED_FROM) shadows.fill(c, ink(0.26));
  cloths.forEach((batches, i) => {
    batches.fill(c, AWNINGS[i]!);
    if (scale > INKED_FROM) batches.stroke(c, ink(0.55), 0.55 * px);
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

/** The fountain of a city: a basin with a bowl on a pillar in it. */
function drawFountain(sheet: Sheet, [x, y]: Point): void {
  const { c, px } = sheet;
  const round = (r: number, colour: string, edge = 0.75, off = 0): void => {
    c.beginPath();
    c.arc(x + off, y + off * 1.2, r, 0, 2 * Math.PI);
    sheet.fill(colour);
    if (edge > 0) sheet.stroke(ink(edge), sheet.fine(0.7));
  };
  round(5.4, SHADOW, 0, 1);
  round(5.4, STONE);
  round(4.4, sheet.water.open, 0.5);
  c.beginPath();
  for (const r of [2.6, 3.5]) {
    c.moveTo(x + r, y);
    c.arc(x, y, r, 0, 2 * Math.PI);
  }
  sheet.stroke("rgba(255, 255, 255, 0.5)", 0.5 * px);
  round(1.7, SHADOW, 0, 0.7);
  round(1.7, STONE_SHADED);
  round(1.1, sheet.water.open, 0.4);
  round(0.35, STONE, 0.6);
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
