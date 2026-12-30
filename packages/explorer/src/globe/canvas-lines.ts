import { RIVER_INK } from "../map/atlas/palette.js";
import {
  LIT_ROUTE_CASING_WIDTH,
  LIT_ROUTE_WIDTH,
  PAPER,
  VEIL_ALPHA,
} from "../map/overlay/palette.js";
import { routePen, takePen, type Pen } from "../map/overlay/pens.js";
import { WAY_BYTES, WIDTH_PARTS } from "./colours.js";
import { POINT_NUMBERS, riverPoints, type GlobeLines } from "./lines.js";
import { riverWidths, seenIn, type Gaze, type Paints } from "./look.js";

/** The rivers are drawn in so many widths, each river in one. */
const RIVER_STEPS = 4;

/**
 * Draws the rivers of a globe and the ways of its trade on a plain canvas, whose middle is (0, 0).
 * `ways` tells the look of the ways (`wayColours`), if they show at all.
 */
export function strokeLines(
  ctx: CanvasRenderingContext2D,
  lines: GlobeLines,
  ways: Uint8Array | null,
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
  const lit = new Path2D();
  for (let first = riverEnds.at(-1) ?? 0; first < points.length / POINT_NUMBERS;) {
    const [route, ship] = [points[POINT_NUMBERS * first + 4]!, points[POINT_NUMBERS * first + 5]!];
    let end = first + 1;
    while (points[POINT_NUMBERS * end + 4] === route && points[POINT_NUMBERS * end + 5] === ship)
      end++;
    const [r, g, b, alpha, width, isLit] = ways.subarray(WAY_BYTES * route, WAY_BYTES * route + 6);
    if (alpha! > 0) {
      const path = new Path2D();
      trace(path, first, end);
      const colour = `rgb(${r},${g},${b})`;
      stroke(path, routePen(width! / WIDTH_PARTS, ship === 1, colour, (alpha! / 255) * left));
      if (isLit === 1) lit.addPath(path);
    }
    first = end;
  }
  if (paints.lit === null) return;
  stroke(lit, { colour: PAPER, alpha: 1, width: LIT_ROUTE_CASING_WIDTH, dash: [] });
  const colour = `rgb(${paints.lit.rgb.join(",")})`;
  stroke(lit, { colour, alpha: 1, width: LIT_ROUTE_WIDTH, dash: [] });
}
