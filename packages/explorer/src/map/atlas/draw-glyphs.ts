import { compareGlyphs, leansLeft, mountainHalfWidthPx } from "./glyphs.js";
import { GLYPH_HATCH_WIDTH, GLYPH_LINE_WIDTH, INK, LAND, TREE_CROWN } from "./palette.js";
import type { Glyph } from "./scene.js";

const PI = Math.PI;

/** A small variation (0..1) taken from the glyph's rank, so that symbols are not all alike. */
function variant(g: Glyph, salt: number): number {
  const v = Math.sin((g.rank + salt) * 12.9898 * 1000) * 43758.5453;
  return v - Math.floor(v);
}

/** The reference's mountain: an open triangle filled with paper, three hatch strokes on its right flank. */
function mountain(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  const s = mountainHalfWidthPx(size);
  ctx.lineWidth = GLYPH_LINE_WIDTH;
  ctx.beginPath();
  ctx.moveTo(x - s, y + s * 0.55);
  ctx.lineTo(x - s * 0.08, y - s);
  ctx.lineTo(x + s, y + s * 0.55);
  ctx.fillStyle = LAND;
  ctx.fill();
  ctx.stroke();
  ctx.lineWidth = GLYPH_HATCH_WIDTH;
  ctx.beginPath();
  for (let k = 1; k < 4; k++) {
    ctx.moveTo(x - s * 0.08 + k * s * 0.18, y - s + k * s * 0.34);
    ctx.lineTo(x + k * s * 0.12, y + s * 0.55);
  }
  ctx.stroke();
}

/** A hill: one low arc. */
function hill(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.lineWidth = GLYPH_LINE_WIDTH;
  ctx.beginPath();
  ctx.arc(x, y + 3, 4.5, PI * 1.15, PI * 1.85);
  ctx.stroke();
}

/** A small crown on a stem. */
function tree(ctx: CanvasRenderingContext2D, x: number, y: number, pointed: boolean): void {
  ctx.lineWidth = GLYPH_LINE_WIDTH;
  ctx.beginPath();
  ctx.moveTo(x, y + 1.5);
  ctx.lineTo(x, y + 4.5);
  ctx.stroke();
  ctx.beginPath();
  if (pointed) {
    // A conifer: a narrow triangle on the stem.
    ctx.moveTo(x, y - 3.2);
    ctx.lineTo(x + 2.3, y + 1.8);
    ctx.lineTo(x - 2.3, y + 1.8);
    ctx.closePath();
  } else {
    ctx.arc(x, y - 0.5, 2.3, 0, 7);
  }
  ctx.fillStyle = TREE_CROWN;
  ctx.fill();
  ctx.stroke();
}

/** A palm: a bent stem and five fronds that hang from its top. */
function palm(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.lineWidth = GLYPH_LINE_WIDTH - 0.1;
  ctx.beginPath();
  ctx.moveTo(x - 0.8, y + 4.5);
  ctx.quadraticCurveTo(x - 0.6, y + 1, x + 0.6, y - 1.6);
  for (const [bendX, bendY, tipX, tipY] of [
    [-2.4, -3.6, -3.6, 0.2],
    [-1.6, -4.6, -3, -3.4],
    [0.6, -5, 1.4, -5],
    [3, -4.6, 4.2, -3],
    [3.6, -3.2, 4.6, 0.4],
  ] as const) {
    ctx.moveTo(x + 0.6, y - 1.6);
    ctx.quadraticCurveTo(x + bendX, y + bendY, x + tipX, y + tipY);
  }
  ctx.stroke();
}

/** Grass: three blades that lean apart. */
function grass(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.lineWidth = GLYPH_HATCH_WIDTH + 0.1;
  ctx.beginPath();
  for (const [foot, tip, high] of [
    [-1.2, -3.2, 2],
    [0, 0.3, 3.2],
    [1.2, 3.4, 2.2],
  ] as const) {
    ctx.moveTo(x + foot, y + 1.8);
    ctx.quadraticCurveTo(x + foot, y - high / 2, x + tip, y - high);
  }
  ctx.stroke();
}

/** Two trees, as in the reference: the second a little to the side and below the first. */
function trees(ctx: CanvasRenderingContext2D, g: Glyph, x: number, y: number): void {
  const pointed = g.kind === "conifer";
  tree(ctx, x, y, pointed);
  tree(ctx, x + (leansLeft(g) ? -5 : 5), y + 3, pointed);
}

/** Marsh: three short horizontal strokes, the middle one the longest, each with a tuft above it. */
function marsh(ctx: CanvasRenderingContext2D, g: Glyph, x: number, y: number): void {
  const shift = (variant(g, 1) - 0.5) * 2;
  ctx.lineWidth = GLYPH_HATCH_WIDTH + 0.1;
  ctx.beginPath();
  ctx.moveTo(x - 4, y + 3);
  ctx.lineTo(x + 3, y + 3);
  ctx.moveTo(x - 6 + shift, y);
  ctx.lineTo(x + 5 + shift, y);
  ctx.moveTo(x - 3, y - 3);
  ctx.lineTo(x + 4, y - 3);
  // Tufts: a stem with two blades, over the first and the last stroke.
  for (const [tx, ty] of [
    [x - 1, y + 3],
    [x + 1.5, y - 3],
  ] as const) {
    ctx.moveTo(tx, ty);
    ctx.lineTo(tx, ty - 2.5);
    ctx.moveTo(tx - 1.5, ty);
    ctx.lineTo(tx - 1.5, ty - 1.6);
    ctx.moveTo(tx + 1.5, ty);
    ctx.lineTo(tx + 1.5, ty - 1.6);
  }
  ctx.stroke();
}

/** Dunes: two or three small shallow arcs, stepped. */
function dunes(ctx: CanvasRenderingContext2D, g: Glyph, x: number, y: number): void {
  const three = variant(g, 2) > 0.5;
  ctx.lineWidth = GLYPH_LINE_WIDTH - 0.1;
  ctx.beginPath();
  ctx.arc(x - 2.5, y + 4, 4, PI * 1.2, PI * 1.8);
  ctx.moveTo(x + 6.2, y + 1.5);
  ctx.arc(x + 2.5, y + 1.5, 3.7, PI * 1.2, PI * 1.8);
  if (three) {
    ctx.moveTo(x - 1.5, y - 3);
    ctx.arc(x - 4, y - 1.2, 3, PI * 1.2, PI * 1.8);
  }
  ctx.stroke();
}

/** Ice: two small open triangles, one behind the other, drawn finer than the ink of a mountain. */
function ice(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.lineWidth = GLYPH_HATCH_WIDTH + 0.1;
  ctx.beginPath();
  ctx.moveTo(x - 4.5, y + 3);
  ctx.lineTo(x - 1.5, y - 3);
  ctx.lineTo(x + 1.5, y + 3);
  ctx.moveTo(x - 0.5, y + 3);
  ctx.lineTo(x + 2.5, y - 1.5);
  ctx.lineTo(x + 4.5, y + 3);
  ctx.stroke();
}

/**
 * Draws terrain symbols back to front (by y, ties by x and rank, so that every tile stacks the
 * same glyphs the same way). `toPx` maps a point in km to device px on the target canvas.
 */
export function drawGlyphs(
  ctx: CanvasRenderingContext2D,
  glyphs: Glyph[],
  toPx: (x: number, y: number) => [number, number],
): void {
  if (glyphs.length === 0) return;
  ctx.save();
  ctx.strokeStyle = INK;
  ctx.lineJoin = "round";
  ctx.lineCap = "butt";
  for (const g of [...glyphs].sort(compareGlyphs)) {
    const [x, y] = toPx(g.x, g.y);
    switch (g.kind) {
      case "mountain":
        mountain(ctx, x, y, g.size);
        break;
      case "hill":
        hill(ctx, x, y);
        break;
      case "broadleaf":
      case "conifer":
        trees(ctx, g, x, y);
        break;
      case "palm":
        palm(ctx, x, y);
        palm(ctx, x + (leansLeft(g) ? -5.5 : 5.5), y + 3);
        break;
      case "grass":
        grass(ctx, x, y);
        break;
      case "marsh":
        marsh(ctx, g, x, y);
        break;
      case "dunes":
        dunes(ctx, g, x, y);
        break;
      case "ice":
        ice(ctx, x, y);
        break;
    }
  }
  ctx.restore();
}
