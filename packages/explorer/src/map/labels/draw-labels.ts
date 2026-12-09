import { worldToScreen, type Camera, type Viewport } from "../camera.js";
import { LABEL_STYLE, type LabelStyle } from "./candidates.js";
import type { PlacedLabel, TextMeasure } from "./place.js";

/** The app's serif, the same stack as `--serif` in the style sheet. */
export const LABEL_FONT_FAMILY = '"Palatino Linotype", "Book Antiqua", Palatino, Georgia, serif';

/** The paper-coloured halo that keeps a name legible over coast lines and borders. */
const HALO = "rgba(243,236,216,0.88)";
/** Air kept between a drawn name and an exclusion, CSS px. */
const MARGIN = 3;

/** The CSS font of a label of `size` px. */
export function fontOf(style: LabelStyle, size: number, family: string): string {
  return `${style.italic ? "italic " : ""}${style.bold ? "bold " : ""}${size}px ${family}`;
}

/**
 * A measure that asks a scratch canvas for the real width in the real face, once per text and
 * style at 100 px (widths grow in step with the size, letter spacing included).
 */
export function canvasMeasure(family: string = LABEL_FONT_FAMILY): TextMeasure {
  const ctx = document.createElement("canvas").getContext("2d");
  const cache = new Map<string, number>();
  return (text, size, style) => {
    const key = `${style.italic ? "i" : ""}${style.bold ? "b" : ""}${style.spacing}|${text}`;
    let w = cache.get(key);
    if (w === undefined) {
      if (ctx === null) return size * text.length * 0.55;
      ctx.font = fontOf(style, 100, family);
      if ("letterSpacing" in ctx) ctx.letterSpacing = `${style.spacing * 100}px`;
      // Without letter spacing in the browser the text is narrower than its box, which is safe.
      w =
        ctx.measureText(text).width +
        ("letterSpacing" in ctx ? 0 : style.spacing * 100 * text.length);
      cache.set(key, w);
    }
    return (w * size) / 100;
  };
}

/**
 * Draws the placed labels into a canvas whose context is scaled to CSS px (the caller applies
 * the device pixel ratio), so a label's `size` is its true size in CSS px. A label sits where its
 * km position falls under `camera`, in a paper halo; below the scale its box was measured at it is
 * drawn smaller (never under 0.8 x, which the level scheme guarantees), so it never grows out of
 * its box. A label wholly outside the viewport is skipped, and one the window's edge cuts is
 * clipped there by the canvas. A label whose drawn extent meets an exclusion rectangle (the
 * controls on the map, in CSS px of the viewport) is skipped.
 */
export function drawLabels(
  ctx: CanvasRenderingContext2D,
  placed: readonly PlacedLabel[],
  camera: Camera,
  exclusions: readonly DOMRectReadOnly[],
  vp: Viewport,
  family: string = LABEL_FONT_FAMILY,
): void {
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  for (const p of placed) {
    const { sx, sy } = worldToScreen(camera, vp, p.x, p.y);
    const f = Math.min(1, camera.scale / p.scale);
    const size = p.size * f;
    const cos = Math.abs(Math.cos(p.angle));
    const sin = Math.abs(Math.sin(p.angle));
    const w = p.width * f;
    const h = size * 1.15;
    const hw = (cos * w + sin * h) / 2 + MARGIN;
    const hh = (sin * w + cos * h) / 2 + MARGIN;
    const left = sx - hw;
    const right = sx + hw;
    const top = sy - hh;
    const bottom = sy + hh;
    // A name the window's edge cuts is clipped there, as an atlas's page edge does.
    if (right < 0 || bottom < 0 || left > vp.widthCss || top > vp.heightCss) continue;
    if (
      exclusions.some((r) => left < r.right && r.left < right && top < r.bottom && r.top < bottom)
    ) {
      continue;
    }
    const style = LABEL_STYLE[p.kind];
    ctx.font = fontOf(style, size, family);
    if ("letterSpacing" in ctx) ctx.letterSpacing = `${style.spacing * size}px`;
    ctx.save();
    ctx.translate(sx, sy);
    if (p.angle !== 0) ctx.rotate(p.angle);
    ctx.strokeStyle = HALO;
    ctx.lineWidth = Math.max(2.5, size * 0.3);
    ctx.strokeText(p.text, 0, 0);
    ctx.fillStyle = style.colour;
    ctx.fillText(p.text, 0, 0);
    ctx.restore();
  }
  ctx.restore();
}
