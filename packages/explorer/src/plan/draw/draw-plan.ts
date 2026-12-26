import type { Plan } from "@palimpsest/core";
import { boatsOf, drawBoats } from "./boats.js";
import { bridgesOf, drawBridges } from "./bridges.js";
import { drawFields, drawHerds, workedFields } from "./fields.js";
import { drawHouses } from "./houses.js";
import { drawLand } from "./land.js";
import { drawPlaces } from "./places.js";
import { drawQuays } from "./quays.js";
import { Sheet, type Picture } from "./sheet.js";
import { drawStreets, waysOf } from "./streets.js";
import { drawTrees, drawWoods } from "./trees.js";
import { drawWalls } from "./walls.js";
import { drawWater } from "./water.js";
import { drawWorks } from "./works.js";

/** Draws a part of a plan as it is in a year, from the bare land up. */
export function drawPlan(c: CanvasRenderingContext2D, plan: Plan, picture: Picture): void {
  const sheet = new Sheet(c, plan, picture);
  const isWorked = workedFields(sheet);
  drawLand(sheet);
  drawWoods(sheet, isWorked);
  drawFields(sheet, isWorked);
  sheet.mottle(1);
  drawWater(sheet);
  drawHerds(sheet);
  drawTrees(sheet, isWorked);
  const ways = waysOf(sheet);
  const bridges = bridgesOf(sheet, ways);
  drawStreets(sheet, ways);
  drawBridges(sheet, bridges);
  drawQuays(sheet);
  drawBoats(sheet, boatsOf(sheet, bridges));
  drawPlaces(sheet);
  drawHouses(sheet);
  drawWorks(sheet);
  drawWalls(sheet, ways);
}
