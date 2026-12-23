import { INK } from "../atlas/palette.js";
import type { Camera, Viewport } from "../camera.js";
import type { OverlayScene } from "../overlay/overlay-scene.js";
import type { Highlight } from "./geometry.js";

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
/** How much of a hover's ink an outline and a mark (a ring, a cross, a route) get. */
const INK_SHARE: Record<HighlightStrength, { outline: number; mark: number }> = {
  hover: { outline: 1, mark: 1 },
  story: { outline: 0.6, mark: 1 },
  follow: { outline: 1 / 3, mark: 1 / 3 },
};
/** A war's second side: a red ink, as an atlas marks the other party. */
export const SECOND_INK = "rgb(150, 52, 38)";
const RING_PX = 10;
const CROSS_PX = 4;
const NAME_PX = 14;
const DASH = [6, 4];
/** CSS px: a vertex nearer than this to the last one drawn is left out. */
const MIN_STEP_PX = 1.5;

type Inset = { left: number; top: number; right: number; bottom: number };

export interface Inks {
  ink: string;
  paper: string;
}

/**
 * Draws what names in text light up, on a context set to CSS px: each outline washed and inked,
 * rings, battle crosses and bold routes, and for a hover its name, or an arrow toward it at the
 * edge of the map when it lies wholly outside the part the panels leave visible. Hovers are drawn
 * last, so they are on top. Returns the names and arrows drawn.
 */
export function drawHighlights(
  ctx: CanvasRenderingContext2D,
  items: readonly DrawnHighlight[],
  scene: OverlayScene,
  camera: Camera,
  vp: Viewport,
  inset: Inset,
  family: string,
  inks: Inks = { ink: INK, paper: "#f3ecd8" },
): { names: string[]; arrows: { text: string; x: number; y: number }[] } {
  const drawn = { names: [] as string[], arrows: [] as { text: string; x: number; y: number }[] };
  const sx = (x: number): number => vp.widthCss / 2 + (x - camera.centerX) * camera.scale;
  const sy = (y: number): number => vp.heightCss / 2 + (y - camera.centerY) * camera.scale;
  const visible = {
    left: inset.left,
    top: inset.top,
    right: vp.widthCss - inset.right,
    bottom: vp.heightCss - inset.bottom,
  };
  const ordered = [
    ...items.filter((i) => i.strength !== "hover"),
    ...items.filter((i) => i.strength === "hover"),
  ];
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  for (const { highlight: lit, strength } of ordered) {
    if (lit.bounds === null) continue;
    let alpha = INK_SHARE[strength].outline;
    // Halo then ink: a line that reads on land, sea and names alike.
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
    // A vertex within MIN_STEP_PX of the last one drawn is skipped (the last vertex never is): at
    // fit a realm's coast has far more vertices than pixels.
    const polyline = (pts: Float32Array, join = false): void => {
      let lx = sx(pts[0]!);
      let ly = sy(pts[1]!);
      if (join) ctx.lineTo(lx, ly);
      else ctx.moveTo(lx, ly);
      const last = pts.length - 2;
      for (let i = 2; i <= last; i += 2) {
        const x = sx(pts[i]!);
        const y = sy(pts[i + 1]!);
        if (i < last && Math.abs(x - lx) + Math.abs(y - ly) < MIN_STEP_PX) continue;
        ctx.lineTo(x, y);
        lx = x;
        ly = y;
      }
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
        polyline(loop);
        ctx.closePath();
      }
      ctx.globalAlpha = (o.dashed ? 0.07 : 0.14) * alpha;
      ctx.fillStyle = colour;
      ctx.fill("nonzero");
      inkLine(
        () => {
          for (const c of o.chains) if (onMap(c)) polyline(scene.chains[c]!.points);
        },
        2.2,
        colour,
        o.dashed,
        // The wash sets an outline off the map; a halo along a whole realm would double the cost.
        false,
      );
    }
    alpha = INK_SHARE[strength].mark;
    for (const r of lit.routes) {
      inkLine(
        () => {
          for (const piece of scene.routes.lines[r]!.pieces) polyline(piece);
        },
        3.5,
        inks.ink,
        false,
      );
    }
    for (const ring of lit.rings) {
      inkLine(
        () => ctx.arc(sx(ring.x), sy(ring.y), RING_PX, 0, 2 * Math.PI),
        2,
        inks.ink,
        ring.dashed,
      );
    }
    for (const c of lit.crosses) {
      const x = sx(c.x);
      const y = sy(c.y);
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
    const lost =
      (lit.ref.kind === "settlement" || lit.ref.kind === "realm") &&
      [...lit.outlines, ...lit.rings].some((mark) => mark.dashed);
    if (lit.name === null || strength === "follow" || (strength === "story" && !lost)) continue;

    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
    ctx.font = `600 ${NAME_PX}px ${family}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const label = (text: string, x: number, y: number): void => {
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = inks.paper;
      ctx.strokeText(text, x, y);
      ctx.fillStyle = inks.ink;
      ctx.fillText(text, x, y);
    };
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
      label(
        lit.name.text,
        keep(sx(lit.name.x), visible.left + ARROW_EDGE_PX * 2, visible.right - ARROW_EDGE_PX * 2),
        keep(sy(lit.name.y), visible.top + ARROW_EDGE_PX, visible.bottom - ARROW_EDGE_PX),
      );
      drawn.names.push(lit.name.text);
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
    const ax = cx + dx * t;
    const ay = cy + dy * t;
    ctx.beginPath();
    ctx.moveTo(ax + dx * 10, ay + dy * 10);
    ctx.lineTo(ax - dx * 6 - dy * 7, ay - dy * 6 + dx * 7);
    ctx.lineTo(ax - dx * 6 + dy * 7, ay - dy * 6 - dx * 7);
    ctx.closePath();
    ctx.lineWidth = 3;
    ctx.strokeStyle = inks.paper;
    ctx.stroke();
    ctx.fillStyle = inks.ink;
    ctx.fill();
    // The name sits on the map's side of the arrow.
    label(lit.name.text, ax - dx * 26, ay - dy * 22);
    drawn.arrows.push({ text: lit.name.text, x: ax, y: ay });
  }
  ctx.restore();
  return drawn;
}
