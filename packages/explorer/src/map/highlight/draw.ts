import type { EntityRef } from "@palimpsest/core";
import { INK } from "../atlas/palette.js";
import type { Camera, Viewport } from "../camera.js";
import type { Rect } from "../labels/draw-labels.js";
import type { OverlayScene } from "../overlay/overlay-scene.js";
import type { Highlight } from "./geometry.js";
import { screenOf } from "./screen.js";

/**
 * A hover is drawn in full and named. The subject of the tour's story stands out too, but only a
 * lost town or a fallen realm is named: the map names the others itself, and the story does. A
 * page's subject, followed through the years, is drawn faintly and unnamed.
 */
export type HighlightStrength = "hover" | "story" | "follow";

export interface DrawnHighlight {
  highlight: Highlight;
  strength: HighlightStrength;
}

/** CSS px the map's edges keep clear of an arrow. */
export const ARROW_EDGE_PX = 24;
/** How much of a hover's ink an outline, a mark (a ring, a cross, a route) and the way of a treasure get. */
const INK_SHARE: Record<HighlightStrength, { outline: number; mark: number; way: number }> = {
  hover: { outline: 1, mark: 1, way: 1 },
  story: { outline: 0.6, mark: 1, way: 1 },
  follow: { outline: 1 / 3, mark: 1 / 3, way: 1 },
};
/** A war's second side: a red ink, as an atlas marks the other party. */
export const SECOND_INK = "rgb(150, 52, 38)";
const RING_PX = 10;
/** The ring of a place where a treasure lay once, and the arrow on its way. */
const SMALL_RING_PX = 4;
const ARROW_PX = 5;
const CROSS_PX = 4;
const NAME_PX = 14;
const DASH = [6, 4];

type Inset = { left: number; top: number; right: number; bottom: number };

export interface Inks {
  ink: string;
  paper: string;
}
const INKS: Inks = { ink: INK, paper: "#f3ecd8" };

/** Hovers last, so that they are on top. */
const inOrder = (items: readonly DrawnHighlight[]): DrawnHighlight[] => [
  ...items.filter((i) => i.strength !== "hover"),
  ...items.filter((i) => i.strength === "hover"),
];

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
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  for (const { highlight: lit, strength } of inOrder(items)) {
    if (lit.bounds === null) continue;
    let alpha = INK_SHARE[strength].outline;
    // Halo then ink: a line that reads on land and sea alike.
    const inkLine = (
      path: () => void,
      width: number,
      colour: string,
      dashed: boolean,
      halo = true,
    ): void => {
      ctx.setLineDash(dashed ? DASH : []);
      ctx.beginPath();
      path();
      if (halo) {
        ctx.globalAlpha = 0.8 * alpha;
        ctx.strokeStyle = inks.paper;
        ctx.lineWidth = width + 2.5;
        ctx.stroke();
      }
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = colour;
      ctx.lineWidth = width;
      ctx.stroke();
    };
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
      ctx.globalAlpha = (o.dashed ? 0.07 : 0.14) * alpha;
      ctx.fillStyle = colour;
      ctx.fill("nonzero");
      inkLine(
        () => {
          for (const c of o.chains) if (onMap(c)) at.line(scene.chains[c]!.points);
        },
        2.2,
        colour,
        o.dashed,
        // The wash sets an outline off the map; a halo along a whole realm would double the cost.
        false,
      );
    }
    const isWay = lit.ways.length > 0;
    for (const { line, ink, dashed, arrow } of lit.ways) {
      alpha = INK_SHARE[strength].way * ink;
      const way = (): void => {
        for (const piece of [...line.roads, ...line.ships]) at.line(piece);
      };
      inkLine(way, 2.6, SECOND_INK, dashed);
      if (arrow === null) continue;
      const [x, y] = [at.x(arrow.x), at.y(arrow.y)];
      const [dx, dy] = [arrow.dx * ARROW_PX, arrow.dy * ARROW_PX];
      const head = (): void => {
        ctx.moveTo(x - dx - dy, y - dy + dx);
        ctx.lineTo(x + dx, y + dy);
        ctx.lineTo(x - dx + dy, y - dy - dx);
      };
      inkLine(head, 2.6, SECOND_INK, false);
    }
    alpha = INK_SHARE[strength][isWay ? "way" : "mark"];
    for (const r of lit.routes) {
      inkLine(
        () => {
          const { roads, ships } = scene.routes.lines[r]!;
          for (const piece of [...roads, ...ships]) at.line(piece);
        },
        3.5,
        inks.ink,
        false,
      );
    }
    for (const ring of lit.rings) {
      inkLine(
        () => {
          const radius = ring.small === true ? SMALL_RING_PX : RING_PX;
          ctx.moveTo(at.x(ring.x) + radius, at.y(ring.y));
          ctx.arc(at.x(ring.x), at.y(ring.y), radius, 0, 2 * Math.PI);
        },
        2,
        isWay ? SECOND_INK : inks.ink,
        ring.dashed,
      );
    }
    for (const c of lit.crosses) {
      const x = at.x(c.x);
      const y = at.y(c.y);
      inkLine(
        () => {
          ctx.moveTo(x - CROSS_PX, y - CROSS_PX);
          ctx.lineTo(x + CROSS_PX, y + CROSS_PX);
          ctx.moveTo(x + CROSS_PX, y - CROSS_PX);
          ctx.lineTo(x - CROSS_PX, y + CROSS_PX);
        },
        1.6,
        inks.ink,
        false,
      );
    }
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
  const sx = (x: number): number => vp.widthCss / 2 + (x - camera.centerX) * camera.scale;
  const sy = (y: number): number => vp.heightCss / 2 + (y - camera.centerY) * camera.scale;
  const visible = {
    left: inset.left,
    top: inset.top,
    right: vp.widthCss - inset.right,
    bottom: vp.heightCss - inset.bottom,
  };
  for (const { highlight: lit, strength } of inOrder(items)) {
    if (lit.bounds === null) continue;
    const lost =
      (lit.ref.kind === "settlement" || lit.ref.kind === "realm") &&
      [...lit.outlines, ...lit.rings].some((mark) => mark.dashed);
    if (lit.name === null || strength === "follow" || (strength === "story" && !lost)) continue;
    const { ref } = lit;
    const { text } = lit.name;
    const [x0, y0, x1, y1] = lit.bounds;
    const off =
      sx(x1) < visible.left ||
      sx(x0) > visible.right ||
      sy(y1) < visible.top ||
      sy(y0) > visible.bottom;
    if (!off) {
      // Partly in view: a name that falls under the panel or off the edge is kept on the map.
      const keep = (v: number, lo: number, hi: number): number =>
        lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v));
      const x = sx(lit.name.x);
      const y = sy(lit.name.y);
      names.push({
        ref,
        text,
        x: keep(x, visible.left + ARROW_EDGE_PX * 2, visible.right - ARROW_EDGE_PX * 2),
        y: keep(y, visible.top + ARROW_EDGE_PX, visible.bottom - ARROW_EDGE_PX),
        arrow: null,
      });
      continue;
    }
    if (strength === "story") continue;
    // An arrow from the middle of what is visible toward the thing, at the edge of the map.
    const cx = (visible.left + visible.right) / 2;
    const cy = (visible.top + visible.bottom) / 2;
    let dx = (sx(x0) + sx(x1)) / 2 - cx;
    let dy = (sy(y0) + sy(y1)) / 2 - cy;
    const len = Math.hypot(dx, dy) || 1;
    dx /= len;
    dy /= len;
    const reachX = (visible.right - visible.left) / 2 - ARROW_EDGE_PX;
    const reachY = (visible.bottom - visible.top) / 2 - ARROW_EDGE_PX;
    const t = Math.max(
      0,
      Math.min(
        dx === 0 ? Infinity : reachX / Math.abs(dx),
        dy === 0 ? Infinity : reachY / Math.abs(dy),
      ),
    );
    const x = cx + dx * t;
    const y = cy + dy * t;
    // The name sits on the map's side of the arrow.
    names.push({ ref, text, x: x - dx * 26, y: y - dy * 22, arrow: { x, y, dx, dy } });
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
