import { box, stands, type Mason, type Tones, type Work } from "./mason.js";
import { EARTH, STONE, STONE_SHADED } from "./palette.js";
import { castBy, SHADOW } from "./shadows.js";
import { ink, type Point, type Sheet } from "./sheet.js";

const TURF: Tones = ["#c3cf8f", "#a0b06c"];
const WATER = "#9dbfc6";

/** How high the arches of an aqueduct stand, how wide its channel is, and how far its piers are apart, m. */
const ARCHES = { high: 13, wide: 3, apart: 11 };

/** The banks of turf that keep the sea out, with a path along the top. The streets go over them. */
export function drawDikes(sheet: Sheet): void {
  const { c, plan, px, scale } = sheet;
  const stretches = plan.works.filter((w) => w.kind === "dike" && stands(sheet, w));
  if (stretches.length === 0) return;
  const wide = Math.max(stretches[0]!.wide - 1, 2.6 * px);
  // As one path, for where two stretches meet nothing may be drawn twice.
  const stroke = (colour: string, width: number, [dx, dy]: Point = [0, 0]): void => {
    c.beginPath();
    for (const { at, dir, long } of stretches) {
      const [u, v] = [(dir[0] * long) / 2, (dir[1] * long) / 2];
      const [x, y] = [at[0] + dx, at[1] + dy];
      sheet.line([
        [x - u, y - v],
        [x + u, y + v],
      ]);
    }
    sheet.stroke(colour, width);
  };
  c.lineCap = "round";
  stroke(SHADOW, wide, castBy(2.4));
  stroke(ink(0.6), wide + 1.1 * px);
  stroke(TURF[1], wide);
  stroke(TURF[0], wide * 0.55, [-wide * 0.17, -wide * 0.2]);
  if (scale < 0.9) return;
  c.lineCap = "butt";
  c.setLineDash([0.28, 2]);
  stroke(ink(0.22), wide * 0.92);
  c.setLineDash([]);
  c.lineCap = "round";
  stroke(EARTH, 1.7);
}

/** The arches that bring the water in from the hills, and the tower from which it runs to the wells. */
export function drawAqueduct(m: Mason, { size: far, long }: Work, tones: Tones): void {
  const { c, sheet } = m;
  const { px, scale } = sheet;
  const { high, apart } = ARCHES;
  const wide = Math.max(ARCHES.wide, 2.2 * px);
  const [east, south] = castBy(high);
  const channel = [
    [0, 0],
    [far, 0],
  ] as const;
  c.lineCap = "butt";
  c.save();
  c.translate(east, south);
  m.line(channel, SHADOW, wide);
  c.restore();
  if (apart * scale > 7) {
    const piers: Point[] = [];
    for (let k = apart; k < far; k += apart) {
      const at = m.at(k, 0);
      if (sheet.sees(at[0], at[1], 2 * high)) piers.push(at);
    }
    // Light falls through between the shadows of the piers.
    c.beginPath();
    for (const [x, y] of piers)
      sheet.line([
        [x, y],
        [x + east, y + south],
      ]);
    sheet.stroke(SHADOW, 2.2);
    const { dir } = m;
    c.beginPath();
    for (const [x, y] of piers) {
      const on = (u: number, v: number): Point => [
        x + dir[0] * u - dir[1] * v,
        y + dir[1] * u + dir[0] * v,
      ];
      const [a, b] = [1.3, wide / 2 + 1.1];
      sheet.line([on(-a, -b), on(a, -b), on(a, b), on(-a, b)], true);
    }
    sheet.fill(STONE_SHADED);
    sheet.stroke(ink(0.7), 0.6 * px);
  }
  m.line(channel, ink(0.8), wide + 1.2 * px);
  m.line(channel, STONE, wide);
  if (scale > 0.9) m.line(channel, WATER, wide * 0.36);
  c.lineCap = "round";
  const a = long / 2;
  m.block(box(-a, a, -a, a), STONE, high + 2);
  m.roof([-a + 0.9, a - 0.9, -a + 0.9, a - 0.9], tones, { hip: a - 1, height: 3 });
  m.flat(box(-a - 5, -a - 1, -3, 3), STONE, 0.7);
  m.flat(box(-a - 4.2, -a - 1.8, -2.2, 2.2), WATER, 0.4);
}
