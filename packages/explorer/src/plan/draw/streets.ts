import { streetsIn } from "@palimpsest/core";
import { waterOf } from "./land.js";
import { ink, type Point, type Sheet } from "./sheet.js";

const SURFACE = "#f6f0dd";
const GRASS = "#d3d6a4";
const PLANKS = "#e9dcb8";
const PAVING = "#e2d3ac";

/** From how many people on an open place without a market is trodden bare. */
const TRODDEN = 2600;
/** How long roads and open places can be made out once nobody lives there, years. */
const ROADS_LAST = 40;
const PLACES_LAST = 60;

interface Way {
  line: readonly Point[];
  width: number;
}

/** The roads and streets in use in the year, each street as far as its last house. */
function waysOf({ plan, year }: Sheet): { roads: Way[]; streets: Way[] } {
  const roads = plan.roads
    .filter((r) => year >= r.from && year < r.until && year < plan.end + ROADS_LAST)
    .map(({ line }) => ({ line, width: 5 }));
  const used = streetsIn(plan, year);
  const streets = plan.streets
    .map(({ line, width }, i) => ({ line: line.slice(0, used[i]), width }))
    .filter(({ line }) => line.length > 1);
  return { roads, streets };
}

/** Roads, streets and open places: their edges first, so that they run into one another. */
export function drawStreets(sheet: Sheet): void {
  const { c, plan, px, year } = sheet;
  const { roads, streets } = waysOf(sheet);
  const draw = (ways: Way[], colour: string, wider: number): void => {
    for (const { line, width } of ways) {
      c.beginPath();
      sheet.line(line);
      sheet.stroke(colour, Math.max(width, 1.1 * px) + wider);
    }
  };
  draw(roads, ink(0.62), 1.7 * px);
  draw(streets, ink(0.3), 0.9 * px);
  draw(roads, SURFACE, 0);
  draw(streets, SURFACE, 0);
  const people = plan.people[Math.max(0, Math.min(year, plan.end - 1) - plan.founded)] ?? 0;
  for (const { polygon, from, marketYear } of plan.places) {
    if (from > year || year >= plan.end + PLACES_LAST) continue;
    c.beginPath();
    sheet.line(polygon, true);
    sheet.fill(marketYear <= year || people > TRODDEN ? SURFACE : GRASS);
    sheet.stroke(ink(0.32), 0.6 * px);
  }
  if (plan.ground.rivers.length > 0) drawBridges(sheet, [...roads, ...streets]);
}

/** A bridge wherever a way in use crosses a river. */
function drawBridges(sheet: Sheet, ways: Way[]): void {
  const { c, plan, px } = sheet;
  // The sea has no bridges: its shore is left out.
  const inRiver = waterOf({ ...plan, ground: { ...plan.ground, shore: false } });
  const decks: Point[][] = [];
  for (const { line } of ways) {
    let deck: Point[] = [];
    for (let i = 1; i < line.length; i++) {
      const [ax, ay] = line[i - 1]!;
      const [bx, by] = line[i]!;
      if (!sheet.sees(ax, ay, 60) && !sheet.sees(bx, by, 60)) continue;
      const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 3));
      for (let k = 0; k < steps; k++) {
        const x = ax + ((bx - ax) * k) / steps;
        const y = ay + ((by - ay) * k) / steps;
        if (inRiver(x, y, 1.5)) deck.push([x, y]);
        else if (deck.length > 0) {
          if (deck.length > 1) decks.push(deck);
          deck = [];
        }
      }
    }
  }
  c.lineCap = "butt";
  for (const [width, colour] of [
    [Math.max(8.5, 4 * px), ink(1)],
    [Math.max(6, 2.2 * px), PLANKS],
  ] as const) {
    for (const deck of decks) {
      c.beginPath();
      sheet.line(deck);
      sheet.stroke(colour, width);
    }
  }
  c.lineCap = "round";
}

/** Where ships lie: the paved shore and the piers that leave it. */
export function drawQuays(sheet: Sheet): void {
  const { c, plan, px, year } = sheet;
  if (year >= plan.end + PLACES_LAST) return;
  c.lineCap = "square";
  for (const { line, piers, from } of plan.quays) {
    if (from > year) continue;
    for (const [width, colour] of [
      [Math.max(6.5, 3 * px), ink(0.95)],
      [Math.max(4.6, 1.4 * px), PAVING],
    ] as const) {
      if (line.length > 1) {
        c.beginPath();
        sheet.line(line);
        sheet.stroke(colour, width + 1.5);
      }
      c.beginPath();
      for (const pier of piers) sheet.line(pier);
      sheet.stroke(colour, width - 1.4);
    }
  }
  c.lineCap = "round";
}
