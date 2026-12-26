import { streetsIn, type Plan } from "@palimpsest/core";
import { context2d, makeCanvas } from "../../map/canvas.js";
import { EARTH, GREEN, PAVED, VERGE, WORN } from "./palette.js";
import { ink, shifted, type Point, type Sheet } from "./sheet.js";

/** From how many people on streets are paved, and an open place without a market is trodden bare. */
export const CITY = 6000;
const TRODDEN = 2600;
/** How long roads and open places can be made out once nobody lives there, years. */
const ROADS_LAST = 40;
const PLACES_LAST = 60;

/** A road or a street, as far as it is in use. */
export interface Way {
  line: readonly Point[];
  width: number;
  isRoad: boolean;
  /** Whether carts keep to it, and leave their tracks. */
  isTracked: boolean;
}

/** The people of the place in the year; of a dead one, its last. */
export const peopleIn = ({ plan, year }: Sheet): number =>
  plan.people[Math.max(0, Math.min(year, plan.end - 1) - plan.founded)] ?? 0;

/** The roads and streets in use in the year, each street as far as its last house. */
export function waysOf({ plan, year }: Sheet): Way[] {
  const roads = plan.roads
    .filter((r) => year >= r.from && year < r.until && year < plan.end + ROADS_LAST)
    .map(({ line }): Way => ({ line, width: 5.5, isRoad: true, isTracked: true }));
  const used = streetsIn(plan, year);
  const streets = plan.streets
    .map(({ kind, line, width }, i): Way => ({
      line: line.slice(0, used[i]),
      width,
      isRoad: false,
      isTracked: kind !== "lane" && kind !== "place",
    }))
    .filter(({ line }) => line.length > 1);
  return [...roads, ...streets];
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

/**
 * Roads, streets and open places: the ground worn bare beside them, then all their edges, then
 * all of them, so that they run into one another.
 */
export function drawStreets(sheet: Sheet, ways: readonly Way[]): void {
  const { c, px, scale } = sheet;
  const places = placesOf(sheet);
  const isCity = peopleIn(sheet) > CITY;
  const surface = isCity ? PAVED : EARTH;
  const wide = ({ width }: Way): number => Math.max(width, 1.2 * px);
  const inView = ways.filter(({ line }) => {
    const [a, b] = [line[0]!, line.at(-1)!];
    const [x, y] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    return sheet.sees(x, y, Math.hypot(a[0] - b[0], a[1] - b[1]) + 150);
  });
  const draw = (colour: string | CanvasPattern, wider: number, some = inView): void => {
    c.strokeStyle = colour;
    for (const way of some) {
      c.beginPath();
      sheet.line(way.line);
      c.lineWidth = wide(way) + wider;
      c.stroke();
    }
  };
  const lay = (isBare: boolean, colour: string | null, edge: number): void => {
    c.beginPath();
    for (const p of places) if (p.isBare === isBare) sheet.line(p.place.polygon, true);
    if (colour !== null) sheet.fill(colour);
    else sheet.stroke(VERGE, edge);
  };
  const streets = inView.filter((way) => !way.isRoad);
  if (scale > 0.3) draw(WORN, isCity ? 6 : 4, streets);
  lay(false, GREEN, 0);
  lay(false, null, 0.8 * px);
  lay(true, null, 1.7 * px);
  draw(VERGE, 1.5 * px);
  lay(true, surface, 0);
  draw(surface, 0);
  if (isCity && scale > 2.6) {
    draw(settsOn(c), 0, streets);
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
