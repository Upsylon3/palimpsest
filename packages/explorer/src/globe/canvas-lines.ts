import { INK, RIVER_INK } from "../map/atlas/palette.js";
import { HALO_SHARE, HALO_WIDER, ROUTE_WIDTH } from "../map/highlight/ink.js";
import {
  LIT_ROUTE_CASING_WIDTH,
  LIT_ROUTE_WIDTH,
  PAPER,
  VEIL_ALPHA,
} from "../map/overlay/palette.js";
import { routePen, takePen, type Pen } from "../map/overlay/pens.js";
import { MARKS, WAY_BYTES, WIDTH_PARTS, type GlobeColours } from "./colours.js";
import { POINT_NUMBERS, riverPoints, type GlobeLines } from "./lines.js";
import { rgbOf, riverWidths, seenIn, type Gaze, type Paints, type Rgb } from "./look.js";

/** The rivers are drawn in so many widths, each river in one. */
const RIVER_STEPS = 4;

/** What is drawn over the ways once more, in this order: only those with one of the `bits`. */
interface Picked {
  /** As the last four bytes of a way have them, the lowest first: whether it is lit, and its marks. */
  bits: number;
  rgb: Rgb;
  ink: number;
  /** CSS px. */
  width: number;
}

/** The ways that are lit, then those of the things named in text, each with some paper under it. */
export function pickedWays({ lit }: Paints, wayInks: readonly number[]): Picked[] {
  const paper = rgbOf(PAPER);
  const isLit = 0xff << 8;
  const out: Picked[] = [];
  if (lit !== null) {
    out.push({ bits: isLit, rgb: paper, ink: 1, width: LIT_ROUTE_CASING_WIDTH });
    out.push({ bits: isLit, rgb: lit.rgb, ink: 1, width: LIT_ROUTE_WIDTH });
  }
  wayInks.forEach((ink, bit) => {
    const bits = 1 << (8 * (MARKS - 4) + bit);
    out.push({ bits, rgb: paper, ink: HALO_SHARE * ink, width: ROUTE_WIDTH + HALO_WIDER });
    out.push({ bits, rgb: rgbOf(INK), ink, width: ROUTE_WIDTH });
  });
  return out;
}

/** Draws the rivers of a globe and the ways of its trade on a plain canvas, whose middle is (0, 0). */
export function strokeLines(
  ctx: CanvasRenderingContext2D,
  lines: GlobeLines,
  { ways, wayInks }: Pick<GlobeColours, "ways" | "wayInks">,
  gaze: Gaze,
  paints: Paints,
  kmPerPx: number,
  dpr: number,
): void {
  const { points, riverEnds } = lines;
  /** Goes along the points from number `first` up to `end`, as far as they face the reader. */
  const trace = (path: Path2D, first: number, end: number): void => {
    let isOn = false;
    for (let at = POINT_NUMBERS * first; at < POINT_NUMBERS * end; at += POINT_NUMBERS) {
      const [x, y, facing] = seenIn(gaze, points[at]!, points[at + 1]!, points[at + 2]!);
      if (facing > 0 && isOn) path.lineTo(x, -y);
      else if (facing > 0) path.moveTo(x, -y);
      isOn = facing > 0;
    }
  };
  const stroke = (path: Path2D, pen: Pen): void => {
    takePen(ctx, pen, dpr);
    ctx.stroke(path);
  };
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  const left = paints.lit === null ? 1 : 1 - VEIL_ALPHA;

  const rivers = Array.from({ length: RIVER_STEPS }, () => new Path2D());
  const shown = riverPoints(lines, kmPerPx);
  for (let k = 0, first = 0; first < shown; first = riverEnds[k++]!) {
    const end = riverEnds[k]!;
    const width = points[POINT_NUMBERS * ((first + end) >> 1) + 5]!;
    trace(rivers[Math.min(RIVER_STEPS - 1, Math.floor(RIVER_STEPS * width))]!, first, end);
  }
  const [least, most] = riverWidths(kmPerPx);
  rivers.forEach((path, k) => {
    const width = least + ((most - least) * (k + 0.5)) / RIVER_STEPS;
    stroke(path, { colour: RIVER_INK, alpha: paints.rivers * left, width, dash: [] });
  });

  if (ways === null) return;
  const picked = pickedWays(paints, wayInks).map((pen) => ({ ...pen, path: new Path2D() }));
  for (let first = riverEnds.at(-1) ?? 0; first < points.length / POINT_NUMBERS;) {
    const [route, ship] = [points[POINT_NUMBERS * first + 4]!, points[POINT_NUMBERS * first + 5]!];
    let end = first + 1;
    while (points[POINT_NUMBERS * end + 4] === route && points[POINT_NUMBERS * end + 5] === ship)
      end++;
    const look = ways.subarray(WAY_BYTES * route, WAY_BYTES * (route + 1));
    const [r, g, b, alpha, width, isLit] = look;
    const marks = (isLit! << 8) | (look[MARKS]! << (8 * (MARKS - 4)));
    if (alpha! > 0 || marks > 0) {
      const path = new Path2D();
      trace(path, first, end);
      const colour = `rgb(${r},${g},${b})`;
      if (alpha! > 0)
        stroke(path, routePen(width! / WIDTH_PARTS, ship === 1, colour, (alpha! / 255) * left));
      for (const pen of picked) if ((marks & pen.bits) !== 0) pen.path.addPath(path);
    }
    first = end;
  }
  for (const { path, rgb, ink, width } of picked)
    stroke(path, { colour: `rgb(${rgb.join(",")})`, alpha: ink, width, dash: [] });
}
