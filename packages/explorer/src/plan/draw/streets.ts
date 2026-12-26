import { streetsIn, type Plan } from "@palimpsest/core";
import { context2d, makeCanvas, type AnyCanvas } from "../../map/canvas.js";
import { EARTH, GREEN, PAVED, VERGE, WORN } from "./palette.js";
import { ink, shifted, trace, type Point, type Sheet } from "./sheet.js";
import { drawRiversAgain } from "./water.js";

/** From how many people on streets are paved, and an open place without a market is trodden bare. */
export const CITY = 6000;
const TRODDEN = 2600;
/** How long roads and open places can be made out once nobody lives there, years. */
const ROADS_LAST = 40;
const PLACES_LAST = 60;

/** A road or a street, as far as it is in use. */
export interface Way {
  /** Its number among the streets of the plan, or after them among its roads. */
  id: number;
  line: readonly Point[];
  width: number;
  isRoad: boolean;
  /** Whether carts keep to it, and leave their tracks. */
  isTracked: boolean;
}

/** The people of the place in the year; of a dead one, its last. */
export const peopleIn = ({ plan, year }: Sheet): number =>
  plan.people[Math.min(year, plan.end - 1) - plan.founded] ?? 0;

/** The roads and streets in use in the year, each street as far as its last house. */
export function waysOf({ plan, year }: Sheet): Way[] {
  const used = streetsIn(plan, year);
  return allWays(plan).flatMap((way, i): Way[] => {
    const road = plan.roads[i - plan.streets.length];
    if (road !== undefined) {
      const isOpen = year >= road.from && year < road.until && year < plan.end + ROADS_LAST;
      return isOpen ? [way] : [];
    }
    return used[i]! > 1 ? [{ ...way, line: way.line.slice(0, used[i]) }] : [];
  });
}

/** Every street of a plan in its full length, and then every road. */
export const allWays = ({ streets, roads }: Plan): Way[] => [
  ...streets.map(({ kind, line, width }, id): Way => {
    const isTracked = kind !== "lane" && kind !== "place";
    return { id, line, width, isRoad: false, isTracked };
  }),
  ...roads.map(({ line }, i): Way => {
    return { id: streets.length + i, line, width: 5.5, isRoad: true, isTracked: true };
  }),
];

/** Something that lies on a way: the last point of its line that must be in use for it to be there. */
export interface OnWay {
  way: number;
  last: number;
}

/** Those that lie on ways in use, as far as these are. */
export function inUse<T extends OnWay>(all: readonly T[], ways: readonly Way[]): T[] {
  const used = new Map(ways.map(({ id, line }) => [id, line.length]));
  return all.filter(({ way, last }) => last < (used.get(way) ?? 0));
}

type Place = Plan["places"][number];

/** The open places of the year, and whether people have trodden each bare. */
export function placesOf(sheet: Sheet): { place: Place; isBare: boolean }[] {
  const { plan, year } = sheet;
  if (year >= plan.end + PLACES_LAST) return [];
  const isTrodden = peopleIn(sheet) > TRODDEN;
  return plan.places
    .filter((place) => place.from <= year)
    .map((place) => ({ place, isBare: isTrodden || place.marketYear <= year }));
}

/** Setts from above, 6 by 6 metres of them, to lay over a street. */
let setts: CanvasPattern | null = null;
function settsOn(c: CanvasRenderingContext2D): CanvasPattern {
  if (setts !== null) return setts;
  const [side, rows] = [48, 6];
  const canvas = makeCanvas(side, side);
  const t = context2d(canvas)!;
  const long = side / rows;
  t.strokeStyle = ink(0.17);
  t.lineWidth = 0.9;
  t.beginPath();
  for (let row = 0; row < rows; row++) {
    t.moveTo(0, row * long + 0.5);
    t.lineTo(side, row * long + 0.5);
    for (let at = (row % 2) * 0.6 * long; at < side; at += 1.2 * long) {
      t.moveTo(at, row * long);
      t.lineTo(at, (row + 1) * long);
    }
  }
  t.stroke();
  setts = c.createPattern(canvas, "repeat")!;
  setts.setTransform(new DOMMatrix().scale(6 / side));
  return setts;
}

/** Those of the ways that may be in view. */
const inViewOf = (sheet: Sheet, ways: readonly Way[]): Way[] =>
  ways.filter(({ line }) => {
    const [a, b] = [line[0]!, line.at(-1)!];
    const [x, y] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    return sheet.sees(x, y, Math.hypot(a[0] - b[0], a[1] - b[1]) + 150);
  });

/** Draws ways in a colour, each `wider` metres wider than it is. */
function drawWays(
  { c, px }: Sheet,
  ways: readonly Way[],
  colour: string | CanvasPattern,
  wider: number,
): void {
  c.strokeStyle = colour;
  for (const { line, width } of ways) {
    c.beginPath();
    trace(c, line);
    c.lineWidth = Math.max(width, 1.2 * px) + wider;
    c.stroke();
  }
}

/** The ground worn bare beside the streets, but not on the rivers they cross. */
export function drawWorn(sheet: Sheet, ways: readonly Way[], land: AnyCanvas): void {
  if (sheet.scale <= 0.3) return;
  const streets = inViewOf(sheet, ways).filter((way) => !way.isRoad);
  if (streets.length === 0) return;
  drawWays(sheet, streets, WORN, peopleIn(sheet) > CITY ? 6 : 4);
  drawRiversAgain(sheet, land);
}

/** Roads, streets and open places: all their edges, then all of them, so that they run into one another. */
export function drawStreets(sheet: Sheet, ways: readonly Way[]): void {
  const { c, px, scale } = sheet;
  const places = placesOf(sheet);
  const isCity = peopleIn(sheet) > CITY;
  const surface = isCity ? PAVED : EARTH;
  const inView = inViewOf(sheet, ways);
  const lay = (isBare: boolean, colour: string | null, edge: number): void => {
    c.beginPath();
    for (const p of places) if (p.isBare === isBare) sheet.line(p.place.polygon, true);
    if (colour !== null) sheet.fill(colour);
    else sheet.stroke(VERGE, edge);
  };
  lay(false, GREEN, 0);
  lay(false, null, 0.8 * px);
  lay(true, null, 1.7 * px);
  drawWays(sheet, inView, VERGE, 1.5 * px);
  lay(true, surface, 0);
  drawWays(sheet, inView, surface, 0);
  if (isCity && scale > 2.6) {
    const streets = inView.filter((way) => !way.isRoad);
    drawWays(sheet, streets, settsOn(c), 0);
    c.beginPath();
    for (const { place, isBare } of places) if (isBare) sheet.line(place.polygon, true);
    c.fillStyle = settsOn(c);
    c.fill();
  } else if (scale > 1.3) {
    // The tracks of wheels.
    c.beginPath();
    for (const { line, isTracked } of inView)
      if (isTracked) for (const off of [-0.85, 0.85]) sheet.line(shifted(line, off));
    sheet.stroke("rgba(140, 106, 62, 0.22)", 0.4);
  }
}
