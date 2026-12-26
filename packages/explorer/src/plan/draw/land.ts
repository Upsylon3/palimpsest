import type { Plan } from "@palimpsest/core";
import { landOf } from "./palette.js";
import { chanceAt, ink, type Sheet } from "./sheet.js";
import { reader, terrainOf } from "./terrain.js";
import { drawFarWoods } from "./trees.js";

/** The colour the bare sheet has, so that what is not drawn yet looks like open land. */
export const paperOf = (plan: Plan): string => landOf(plan).ground;

/** How steep the land is where strokes begin to show it. */
const STEEP = 0.085;

/** Bare land with light and shade on its slopes, strokes down the steep ones, and the woods far off. */
export function drawLand(sheet: Sheet): void {
  const { c, plan, left, right, top, bottom } = sheet;
  const { half } = plan;
  c.fillStyle = paperOf(plan);
  c.fillRect(left, top, right - left, bottom - top);
  c.imageSmoothingQuality = "high";
  c.drawImage(terrainOf(plan).ground, -half, -half, 2 * half, 2 * half);
  drawSlopes(sheet);
  drawFarWoods(sheet);
}

/** Strokes down the slopes, longer where it is steeper. They stay in their places at every zoom. */
function drawSlopes(sheet: Sheet): void {
  const { c, plan, px, scale, left, right, top, bottom } = sheet;
  const { cells, high, sea, shore } = plan.ground;
  const height = reader(high, cells, plan.half);
  const seaward = reader(sea, cells, plan.half);
  const reach = (2 * plan.half) / cells;
  const step = 10 * 2 ** Math.max(0, Math.ceil(Math.log2((12 * px) / 10)));
  c.beginPath();
  for (let v = Math.floor(top / step); v * step < bottom; v++) {
    for (let u = Math.floor(left / step); u * step < right; u++) {
      const x = (u + chanceAt(u * 10, v * 10) - 0.5) * step;
      const y = (v + chanceAt(v * 10, u * 10) - 0.5) * step;
      const east = (height(x + reach, y) - height(x - reach, y)) / (2 * reach);
      const south = (height(x, y + reach) - height(x, y - reach)) / (2 * reach);
      const slope = Math.hypot(east, south);
      if (slope < STEEP || (shore && seaward(x, y) > -8)) continue;
      const long = Math.min(step * 1.3, step * (0.3 + slope * 2.6)) / slope;
      c.moveTo(x, y);
      c.lineTo(x - east * long, y - south * long);
    }
  }
  sheet.stroke(ink(Math.min(0.18, 0.13 / Math.sqrt(scale))), 0.7 * px);
}
