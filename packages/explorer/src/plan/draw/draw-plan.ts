import type { Plan } from "@palimpsest/core";
import { context2d, makeCanvas, type AnyCanvas } from "../../map/canvas.js";
import { boatsOf, drawBoats } from "./boats.js";
import { bridgesOf, drawBridges } from "./bridges.js";
import { drawFields, drawHerds, workedFields } from "./fields.js";
import { drawHouses } from "./houses.js";
import { drawLand } from "./land.js";
import { drawPlaces } from "./places.js";
import { drawQuays } from "./quays.js";
import { Sheet, type Picture } from "./sheet.js";
import { drawStreets, drawWorn, waysOf } from "./streets.js";
import { drawTrees, drawWoods } from "./trees.js";
import { drawWalls } from "./walls.js";
import { drawWater } from "./water.js";
import { drawDikes } from "./waterworks.js";
import { drawWorks } from "./works.js";

/** Draws a part of a plan as it is in a year, from the bare land up. */
export function drawPlan(c: CanvasRenderingContext2D, plan: Plan, picture: Picture): void {
  const year = landYear(plan, picture.year);
  const land = landOf(plan, { ...picture, year });
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.drawImage(land, 0, 0);
  const sheet = new Sheet(c, plan, picture);
  const ways = waysOf(sheet);
  drawWorn(sheet, ways, land);
  drawHerds(sheet);
  drawTrees(sheet, workedFields(plan, year));
  const bridges = bridgesOf(sheet, ways);
  drawDikes(sheet);
  drawQuays(sheet);
  drawStreets(sheet, ways);
  drawBridges(sheet, bridges);
  drawBoats(sheet, boatsOf(sheet, bridges));
  drawPlaces(sheet);
  drawHouses(sheet);
  drawWorks(sheet);
  drawWalls(sheet, ways);
}

/** How often the fields change, years. Years between two changes share one picture of the land. */
const FIELDS_CHANGE = 5;

/** The year whose fields lie round a place in `year`. */
function landYear({ founded, end }: Plan, year: number): number {
  if (year < founded) return founded - 1;
  return year >= end ? end : Math.max(founded, year - (year % FIELDS_CHANGE));
}

/** A picture of the land without the place on it: woods, fields and water. */
interface Land {
  plan: Plan;
  picture: Picture;
  canvas: AnyCanvas;
}
/** The last one. While the years go by, the same part of the same plan is asked for each time. */
let last: Land | null = null;

/** Forgets the picture of the land, for when no plan is open any more. */
export function forgetLand(): void {
  last = null;
}

/** The land under a picture. It takes longer to draw than the place, and changes seldom. */
function landOf(plan: Plan, picture: Picture): AnyCanvas {
  const keys = Object.keys(picture) as (keyof Picture)[];
  if (last?.plan === plan && keys.every((k) => last!.picture[k] === picture[k])) return last.canvas;
  const canvas = last?.canvas ?? makeCanvas(1, 1);
  canvas.width = Math.round(picture.width * picture.dpr);
  canvas.height = Math.round(picture.height * picture.dpr);
  last = { plan, picture, canvas };
  const sheet = new Sheet(context2d(canvas)!, plan, picture);
  const isWorked = workedFields(plan, picture.year);
  drawLand(sheet);
  drawWoods(sheet, isWorked);
  drawFields(sheet, isWorked);
  sheet.mottle(1);
  drawWater(sheet);
  return canvas;
}
