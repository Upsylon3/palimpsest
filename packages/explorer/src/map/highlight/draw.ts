import type { EntityRef } from "@palimpsest/core";
import { worldToScreen, type Camera, type Inset, type Point, type Viewport } from "../camera.js";
import type { Rect } from "../labels/draw-labels.js";
import type { OverlayScene } from "../overlay/overlay-scene.js";
import type { Highlight } from "./geometry.js";
import {
  DASHED_WASH,
  HaloPen,
  INK_SHARE,
  INKS,
  inOrder,
  OUTLINE_WIDTH,
  ROUTE_WIDTH,
  SECOND_INK,
  WASH,
  WAY_WIDTH,
  type HighlightStrength,
  type Inks,
} from "./ink.js";
import { screenOf } from "./screen.js";

export interface DrawnHighlight {
  highlight: Highlight;
  strength: HighlightStrength;
}

/** CSS px the map's edges keep clear of an arrow. */
export const ARROW_EDGE_PX = 24;
const NAME_PX = 14;

/**
 * Draws the marks of what names in text light up, on a context set to CSS px: each outline washed
 * and inked, rings, battle crosses and bold routes. They lie under the names of the map.
 */
export function drawMarks(
  ctx: CanvasRenderingContext2D,
  items: readonly DrawnHighlight[],
  scene: OverlayScene,
  camera: Camera,
  vp: Viewport,
  inks: Inks = INKS,
): void {
  const at = screenOf(ctx, camera, vp);
  const pen = new HaloPen(ctx, inks.paper);
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  for (const { highlight: lit, strength } of inOrder(items)) {
    if (lit.bounds === null) continue;
    pen.alpha = INK_SHARE[strength].outline;
    // Whether a chain's bounds meet the map, with room for the line's width.
    const cb = scene.chainBounds;
    const pad = 4 / camera.scale;
    const x0v = camera.centerX - vp.widthCss / 2 / camera.scale - pad;
    const x1v = camera.centerX + vp.widthCss / 2 / camera.scale + pad;
    const y0v = camera.centerY - vp.heightCss / 2 / camera.scale - pad;
    const y1v = camera.centerY + vp.heightCss / 2 / camera.scale + pad;
    const onMap = (c: number): boolean =>
      cb[4 * c]! <= x1v && cb[4 * c + 2]! >= x0v && cb[4 * c + 1]! <= y1v && cb[4 * c + 3]! >= y0v;

    for (const o of lit.outlines) {
      const colour = o.ink === 1 ? SECOND_INK : inks.ink;
      // The soft wash over the provinces, lighter for a thing that does not exist in the year.
      ctx.setLineDash([]);
      ctx.beginPath();
      for (const loop of o.loops) {
        at.line(loop);
        ctx.closePath();
      }
      ctx.globalAlpha = (o.dashed ? DASHED_WASH : WASH) * pen.alpha;
      ctx.fillStyle = colour;
      ctx.fill("nonzero");
      const border = (): void => {
        for (const c of o.chains) if (onMap(c)) at.line(scene.chains[c]!.points);
      };
      // The wash sets an outline off the map; a halo along a whole realm would double the cost.
      pen.line(border, OUTLINE_WIDTH, colour, o.dashed, false);
    }
    const along =
      ({ roads, ships }: Highlight["ways"][number]["line"]) =>
      (): void => {
        for (const piece of [...roads, ...ships]) at.line(piece);
      };
    const isWay = lit.ways.length > 0;
    for (const { line, ink, dashed, arrow } of lit.ways) {
      pen.alpha = INK_SHARE[strength].way * ink;
      pen.line(along(line), WAY_WIDTH, SECOND_INK, dashed);
      if (arrow === null) continue;
      pen.arrow(at.x(arrow.x), at.y(arrow.y), arrow.dx, arrow.dy, SECOND_INK);
    }
    pen.alpha = INK_SHARE[strength][isWay ? "way" : "mark"];
    for (const r of lit.routes) pen.line(along(scene.routes.lines[r]!), ROUTE_WIDTH, inks.ink);
    for (const { x, y, dashed, small } of lit.rings)
      pen.ring(at.x(x), at.y(y), isWay ? SECOND_INK : inks.ink, dashed, small);
    for (const { x, y } of lit.crosses) pen.cross(at.x(x), at.y(y), inks.ink);
  }
  ctx.restore();
}

/** The name of something lit, CSS px: where it is, or beside an arrow toward it. */
export interface LitName {
  ref: EntityRef;
  text: string;
  /** The middle of the text. */
  x: number;
  y: number;
  /** An arrow at the edge of the map, with its direction, when the thing is wholly out of sight. */
  arrow: { x: number; y: number; dx: number; dy: number } | null;
}

/** The part of a view that the panels leave free, CSS px. */
export const freeIn = (vp: Viewport, inset: Inset): Rect => ({
  ...{ left: inset.left, top: inset.top },
  ...{ right: vp.widthCss - inset.right, bottom: vp.heightCss - inset.bottom },
});

/** The name of what is in view at (x, y): kept clear of the panels and of the edges. */
export function nameAt(free: Rect, ref: EntityRef, text: string, { x, y }: Point): LitName {
  const keep = (v: number, lo: number, hi: number): number =>
    lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v));
  return {
    ...{ ref, text, arrow: null },
    x: keep(x, free.left + ARROW_EDGE_PX * 2, free.right - ARROW_EDGE_PX * 2),
    y: keep(y, free.top + ARROW_EDGE_PX, free.bottom - ARROW_EDGE_PX),
  };
}

/** The name of what is out of sight beside an arrow toward it, on the side that the view is on. */
export function nameBy(
  ref: EntityRef,
  text: string,
  arrow: NonNullable<LitName["arrow"]>,
): LitName {
  return { ref, text, x: arrow.x - arrow.dx * 26, y: arrow.y - arrow.dy * 22, arrow };
}

/** An arrow from the middle of what is free toward a point beside it, at the edge. */
export function arrowTo(free: Rect, to: Point): NonNullable<LitName["arrow"]> {
  const middle = { x: (free.left + free.right) / 2, y: (free.top + free.bottom) / 2 };
  const far = Math.hypot(to.x - middle.x, to.y - middle.y) || 1;
  const [dx, dy] = [(to.x - middle.x) / far, (to.y - middle.y) / far];
  const reachX = (free.right - free.left) / 2 - ARROW_EDGE_PX;
  const reachY = (free.bottom - free.top) / 2 - ARROW_EDGE_PX;
  const t = Math.max(
    0,
    Math.min(
      dx === 0 ? Infinity : reachX / Math.abs(dx),
      dy === 0 ? Infinity : reachY / Math.abs(dy),
    ),
  );
  return { x: middle.x + dx * t, y: middle.y + dy * t, dx, dy };
}

/** Whether something so strong is named: a story's thing only when the map has no name for it. */
export const isNamed = (strength: HighlightStrength, ref: EntityRef, dashed: boolean): boolean =>
  strength === "hover" ||
  (strength === "story" && dashed && (ref.kind === "settlement" || ref.kind === "realm"));

/**
 * Where the names go of what names in text light up: for a hover, its name, or an arrow toward it
 * at the edge of the map when it lies wholly outside the part the panels leave visible.
 */
export function litNames(
  items: readonly DrawnHighlight[],
  camera: Camera,
  vp: Viewport,
  inset: Inset,
): LitName[] {
  const names: LitName[] = [];
  const free = freeIn(vp, inset);
  const seen = (x: number, y: number): Point => {
    const { sx, sy } = worldToScreen(camera, vp, x, y);
    return { x: sx, y: sy };
  };
  for (const { highlight: lit, strength } of inOrder(items)) {
    if (lit.bounds === null || lit.name === null) continue;
    const dashed = [...lit.outlines, ...lit.rings].some((mark) => mark.dashed);
    if (!isNamed(strength, lit.ref, dashed)) continue;
    const { ref } = lit;
    const { text, x, y } = lit.name;
    const [x0, y0, x1, y1] = lit.bounds;
    const [first, last] = [seen(x0, y0), seen(x1, y1)];
    const isOff =
      last.x < free.left || first.x > free.right || last.y < free.top || first.y > free.bottom;
    if (!isOff) names.push(nameAt(free, ref, text, seen(x, y)));
    else if (strength === "hover")
      names.push(nameBy(ref, text, arrowTo(free, seen((x0 + x1) / 2, (y0 + y1) / 2))));
  }
  return names;
}

/** Draws the names of what is lit, and their arrows, over all else. */
export function drawLitNames(
  ctx: CanvasRenderingContext2D,
  names: readonly LitName[],
  family: string,
  inks: Inks = INKS,
): void {
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.strokeStyle = inks.paper;
  ctx.fillStyle = inks.ink;
  for (const { text, x, y, arrow } of names) {
    if (arrow !== null) {
      const { x: ax, y: ay, dx, dy } = arrow;
      ctx.beginPath();
      ctx.moveTo(ax + dx * 10, ay + dy * 10);
      ctx.lineTo(ax - dx * 6 - dy * 7, ay - dy * 6 + dx * 7);
      ctx.lineTo(ax - dx * 6 + dy * 7, ay - dy * 6 - dx * 7);
      ctx.closePath();
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fill();
    }
    ctx.font = litFont(family);
    ctx.lineWidth = 3.5;
    ctx.strokeText(text, x, y);
    ctx.fillText(text, x, y);
  }
  ctx.restore();
}

const litFont = (family: string): string => `600 ${NAME_PX}px ${family}`;

/** The boxes the names of what is lit take up: the map's own names keep clear of them. */
export function boxesOf(
  ctx: CanvasRenderingContext2D,
  names: readonly LitName[],
  family: string,
): Rect[] {
  if (names.length === 0) return [];
  ctx.font = litFont(family);
  return names.map(({ text, x, y }) => {
    const half = ctx.measureText(text).width / 2 + 3;
    return {
      ...{ left: x - half, right: x + half },
      ...{ top: y - NAME_PX * 0.7, bottom: y + NAME_PX * 0.7 },
    };
  });
}
