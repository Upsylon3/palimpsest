import { PAVED, PLANKS, PLANKS_SHADED, STONE_SHADED } from "./palette.js";
import { Batches, chanceAt, ink, shifted, type Point, type Sheet } from "./sheet.js";
import { reader } from "./terrain.js";

/** How long quays can be made out once nobody lives there, years. */
const QUAYS_LAST = 60;
/** How wide a paved shore and a pier are, m. */
const QUAY = 9;
const PIER = 3.4;

/** Where ships lie: the paved shore with what is landed there, and the piers that leave it. */
export function drawQuays(sheet: Sheet): void {
  const { c, plan, px, year, scale } = sheet;
  if (year >= plan.end + QUAYS_LAST) return;
  const depth = reader(plan.ground.sea, plan.ground.cells, plan.half);
  const stroke = (line: readonly Point[], colour: string, width: number): void => {
    c.beginPath();
    sheet.line(line);
    sheet.stroke(colour, width);
  };
  for (const { line, piers, from } of plan.quays) {
    if (from > year) continue;
    c.lineCap = "butt";
    const pier = Math.max(PIER, 1.6 * px);
    for (const [a, b] of piers) {
      c.save();
      c.translate(1, 1.3);
      stroke([a, b], "rgba(40, 48, 58, 0.3)", pier);
      c.restore();
      stroke([a, b], ink(0.75), pier + 1.2 * px);
      stroke([a, b], PLANKS, pier);
      if (scale < 1.2) continue;
      c.setLineDash([0.2, 0.9]);
      stroke([a, b], PLANKS_SHADED, pier - 0.3);
      c.setLineDash([]);
      c.lineCap = "round";
      c.setLineDash([0.01, 5]);
      for (const side of [1, -1]) stroke(shifted([a, b], (side * pier) / 2), ink(0.75), 0.9);
      c.setLineDash([]);
      c.lineCap = "butt";
    }
    if (line.length > 1) {
      const width = Math.max(QUAY, 3 * px);
      const middle = line[line.length >> 1]!;
      const [right, left] = [1, -1].map((side) => {
        const [x, y] = shifted(line, side * 6)[line.length >> 1]!;
        return depth(x, y);
      }) as [number, number];
      const sea = right > left ? 1 : -1;
      stroke(line, ink(0.75), width + 1.3 * px);
      stroke(line, PAVED, width);
      stroke(shifted(line, (sea * (width - 1)) / 2), STONE_SHADED, Math.max(1.1, px));
      if (scale > 1.1 && sheet.sees(middle[0], middle[1], 400))
        drawGoods(sheet, shifted(line, -sea * 1.6));
    }
  }
  c.lineCap = "round";
}

/** Barrels, chests and bales along the shore. */
function drawGoods({ c, px }: Sheet, line: readonly Point[]): void {
  const [chests, barrels, shadows] = [new Batches(), new Batches(), new Batches()];
  for (const [x, y] of line) {
    const chance = chanceAt(x, y);
    if (chance > 0.55) continue;
    const many = 2 + Math.floor(chance * 10);
    for (let k = 0; k < many; k++) {
      const a = x + 3.6 * (chanceAt(x + k, y) - 0.5);
      const b = y + 3.6 * (chanceAt(y, x + k) - 0.5);
      if (k % 2 === 0) {
        barrels.addRound(a, b, 0.42);
        shadows.addRound(a + 0.3, b + 0.35, 0.42);
        continue;
      }
      const r = 0.45 + 0.4 * chance;
      const chest: Point[] = [
        [a - r, b - r],
        [a + r, b - r],
        [a + r, b + r],
        [a - r, b + r],
      ];
      chests.add(chest);
      shadows.add(chest, 0.35, 0.4);
    }
  }
  shadows.fill(c, ink(0.25));
  chests.fill(c, PLANKS);
  chests.stroke(c, ink(0.6), 0.45 * px);
  barrels.fill(c, PLANKS_SHADED);
  barrels.stroke(c, ink(0.6), 0.45 * px);
}
