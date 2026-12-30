import { INK } from "../atlas/palette.js";

export interface Inks {
  ink: string;
  paper: string;
}
export const INKS: Inks = { ink: INK, paper: "#f3ecd8" };

/**
 * A hover is drawn in full and named. The subject of the tour's story stands out too, but only a
 * lost town or a fallen realm is named: the map names the others itself, and the story does. A
 * page's subject, followed through the years, is drawn faintly and unnamed.
 */
export type HighlightStrength = "hover" | "story" | "follow";

/** How much of a hover's ink an outline, a mark (a ring, a cross, a route) and the way of a treasure get. */
export const INK_SHARE: Record<HighlightStrength, { outline: number; mark: number; way: number }> =
  {
    hover: { outline: 1, mark: 1, way: 1 },
    story: { outline: 0.6, mark: 1, way: 1 },
    follow: { outline: 1 / 3, mark: 1 / 3, way: 1 },
  };
/** A war's second side: a red ink, as an atlas marks the other party. */
export const SECOND_INK = "rgb(150, 52, 38)";
/** So much of the ink of its outline covers a land, and less that of a thing which the year has not. */
export const WASH = 0.14;
export const DASHED_WASH = 0.07;
/** CSS px. */
export const OUTLINE_WIDTH = 2.2;
export const ROUTE_WIDTH = 3.5;
export const WAY_WIDTH = 2.6;
/** The halo of a line: so much wider than that, CSS px, and so much of its ink. */
export const HALO_WIDER = 2.5;
export const HALO_SHARE = 0.8;
const RING_PX = 10;
/** The ring of a place where a treasure lay once, and the arrow on its way. */
const SMALL_RING_PX = 4;
const ARROW_PX = 5;
const CROSS_PX = 4;
const DASH = [6, 4];
/** On a globe an outline is broken by a pattern on the ground: from dash to dash, CSS px. */
export const DASH_GAP = 5;

/** Hovers last, so that they are on top. */
export const inOrder = <T extends { strength: HighlightStrength }>(items: readonly T[]): T[] => [
  ...items.filter((i) => i.strength !== "hover"),
  ...items.filter((i) => i.strength === "hover"),
];

/** Draws lines that read on land and sea alike: a halo, then the ink. */
export class HaloPen {
  /** How much of the ink the lines get from now on. */
  alpha = 1;

  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private readonly paper: string,
  ) {}

  line(path: () => void, width: number, colour: string, dashed = false, halo = true): void {
    const { ctx, alpha } = this;
    ctx.setLineDash(dashed ? DASH : []);
    ctx.beginPath();
    path();
    if (halo) {
      ctx.globalAlpha = HALO_SHARE * alpha;
      ctx.strokeStyle = this.paper;
      ctx.lineWidth = width + HALO_WIDER;
      ctx.stroke();
    }
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  /** The arrow on a way at (x, y) that leads to (dx, dy). */
  arrow(x: number, y: number, dx: number, dy: number, colour: string): void {
    const { ctx } = this;
    const [ax, ay] = [dx * ARROW_PX, dy * ARROW_PX];
    const head = (): void => {
      ctx.moveTo(x - ax - ay, y - ay + ax);
      ctx.lineTo(x + ax, y + ay);
      ctx.lineTo(x - ax + ay, y - ay - ax);
    };
    this.line(head, WAY_WIDTH, colour);
  }

  ring(x: number, y: number, colour: string, dashed: boolean, small: boolean): void {
    const { ctx } = this;
    const radius = small ? SMALL_RING_PX : RING_PX;
    const round = (): void => {
      ctx.moveTo(x + radius, y);
      ctx.arc(x, y, radius, 0, 2 * Math.PI);
    };
    this.line(round, 2, colour, dashed);
  }

  /** The cross of a battle. */
  cross(x: number, y: number, colour: string): void {
    const { ctx } = this;
    const both = (): void => {
      ctx.moveTo(x - CROSS_PX, y - CROSS_PX);
      ctx.lineTo(x + CROSS_PX, y + CROSS_PX);
      ctx.moveTo(x + CROSS_PX, y - CROSS_PX);
      ctx.lineTo(x - CROSS_PX, y + CROSS_PX);
    };
    this.line(both, 1.6, colour);
  }
}
