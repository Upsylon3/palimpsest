import { INK } from "../atlas/palette.js";
import {
  PAPER,
  PROVINCE_BORDER_ALPHA,
  PROVINCE_BORDER_DASH,
  PROVINCE_BORDER_WIDTH,
  REALM_BORDER_ALPHA,
  REALM_BORDER_CASING_ALPHA,
  REALM_BORDER_CASING_WIDTH,
  REALM_BORDER_DASH,
  REALM_BORDER_WIDTH,
  ROUTE_CASING_ALPHA,
  ROUTE_CASING_SIDE,
  VASSAL_HATCH_ALPHA,
  VASSAL_HATCH_GAP,
  VASSAL_HATCH_LINE,
  VIEW_BORDER_SCALE,
} from "./palette.js";
import { ROUTE_ALPHA, SHIP_DOT, SHIP_GAP } from "./routes.js";

const CANAL_BLUE = "#3b7391";

/** What a line is drawn with, on the map and in its key. Lengths are CSS px. */
export interface Pen {
  colour: string;
  alpha: number;
  width: number;
  dash: readonly number[];
}

/** Sets a canvas of `dpr` px per CSS px to draw with `pen`. */
export function takePen(ctx: CanvasRenderingContext2D, pen: Pen, dpr: number): void {
  ctx.strokeStyle = pen.colour;
  ctx.globalAlpha = pen.alpha;
  ctx.lineWidth = pen.width * dpr;
  ctx.setLineDash(pen.dash.map((d) => d * dpr));
}

export const PROVINCE_BORDER: Pen = {
  colour: INK,
  alpha: PROVINCE_BORDER_ALPHA,
  width: PROVINCE_BORDER_WIDTH,
  dash: PROVINCE_BORDER_DASH,
};

/**
 * The border of a realm, the lowest pen first: on painted land that has other colours than the
 * realms' it runs on paper. It is thinner where the realms' own colours, or a view's bands beside
 * it, already part them.
 */
export function realmBorder(isPolitical: boolean, isPainted: boolean): Pen[] {
  const isThin = isPolitical === isPainted;
  const ink: Pen = {
    colour: INK,
    alpha: REALM_BORDER_ALPHA,
    width: REALM_BORDER_WIDTH * (isThin ? VIEW_BORDER_SCALE : 1),
    dash: REALM_BORDER_DASH,
  };
  if (!isPainted || isPolitical) return [ink];
  const casing: Pen = {
    colour: PAPER,
    alpha: REALM_BORDER_CASING_ALPHA,
    width: REALM_BORDER_CASING_WIDTH,
    dash: [],
  };
  return [casing, ink];
}

/** A canal: blue between two pale banks, in every style. One in need of repair has gaps. */
export const canalPens = (isDamaged: boolean): Pen[] => {
  const dash = isDamaged ? [5, 4] : [];
  return [
    { colour: PAPER, alpha: 0.85, width: 5, dash: [] },
    { colour: CANAL_BLUE, alpha: 1, width: 2.7, dash },
  ];
};

/** The paper under a road `width` wide on painted land. */
export const roadCasing = (width: number): Pen => ({
  colour: PAPER,
  alpha: ROUTE_CASING_ALPHA,
  width: width + 2 * ROUTE_CASING_SIDE,
  dash: [],
});

/**
 * A route `width` wide: a road runs on, a way by ship is dotted. The round ends of the dots fill
 * `width` of each gap.
 */
export const routePen = (
  width: number,
  isShip: boolean,
  colour = INK,
  alpha = ROUTE_ALPHA,
): Pen => ({ colour, alpha, width, dash: isShip ? [SHIP_DOT, SHIP_GAP + width] : [] });

/**
 * The diagonal lines of a vassal in classic style, in its overlord's `colour`, over a square of
 * `size` px. `along` is x + y at its corner, in px of the map, so that the lines join across tiles.
 */
export function vassalLines(
  ctx: CanvasRenderingContext2D,
  colour: string,
  size: number,
  along: number,
  dpr: number,
): void {
  const gap = VASSAL_HATCH_GAP * dpr;
  takePen(ctx, { colour, alpha: VASSAL_HATCH_ALPHA, width: VASSAL_HATCH_LINE, dash: [] }, dpr);
  ctx.beginPath();
  for (let c = ((-along % gap) + gap) % gap; c < 2 * size + gap; c += gap) {
    ctx.moveTo(c, 0);
    ctx.lineTo(c - size, size);
  }
  ctx.stroke();
}
