import type { Plan } from "@palimpsest/core";
import { drawHouses } from "./houses.js";
import { drawFields, drawHerds, drawLand, drawTrees, drawWater } from "./land.js";
import { Sheet, type Picture } from "./sheet.js";
import { drawQuays, drawStreets } from "./streets.js";
import { drawWalls } from "./walls.js";
import { drawWorks } from "./works.js";

/** Draws a part of a plan as it is in a year, from the bare land up. */
export function drawPlan(c: CanvasRenderingContext2D, plan: Plan, picture: Picture): void {
  const sheet = new Sheet(c, plan, picture);
  drawLand(sheet);
  drawFields(sheet);
  drawWater(sheet);
  drawHerds(sheet);
  drawTrees(sheet);
  drawStreets(sheet);
  drawQuays(sheet);
  drawHouses(sheet);
  drawWorks(sheet);
  drawWalls(sheet);
}
