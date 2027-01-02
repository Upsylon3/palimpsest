import type { EntityRef, Place } from "@palimpsest/core";
import type { Inset, Point, Viewport } from "../map/camera.js";
import { arrowTo, freeIn, isNamed, nameAt, nameBy, type LitName } from "../map/highlight/draw.js";
import { HaloPen, INK_SHARE, INKS, inOrder, SECOND_INK, WAY_WIDTH } from "../map/highlight/ink.js";
import { ringTown } from "../map/highlight/light.js";
import type { Rect } from "../map/labels/draw-labels.js";
import { sameRef } from "../ui/refs.js";
import type { DrawnName } from "./draw-names.js";
import { LINE } from "./globe-names.js";
import type { EntryOnGlobe, LitOnGlobe } from "./lights.js";
import { seenIn, type Gaze } from "./look.js";

/** What is lit over the globe: its painter has the lands and the routes, and the rest is drawn here. */
export interface GlobeLights {
  things: readonly LitOnGlobe[];
  /** What the reader points at in the legend. */
  entry: EntryOnGlobe | null;
}
export const NOTHING_LIT: GlobeLights = { things: [], entry: null };

/** A mark comes up as its place turns round the rim: from nothing to all of its ink. */
const LEAST_FACING = 0.02;
const FULL_FACING = 0.16;
/** The name of a place that faces the reader less than this makes way for an arrow. */
const NAMED_FACING = 0.1;
/** An arrow at the rim stands so far inside it, CSS px. */
const INSIDE_RIM_PX = 12;
/** A way is drawn in pieces so long, radians, that it bends with the ground. */
const BEND = 0.03;

/** Where a place is seen, CSS px, and how much it faces the reader. */
const spotIn = (gaze: Gaze, { widthCss, heightCss }: Viewport, { x, y, z }: Place) => {
  const [right, up, facing] = seenIn(gaze, x, y, z);
  return { x: widthCss / 2 + right, y: heightCss / 2 - up, facing };
};

/** The way over the ground from one place to another, straight ahead, in short pieces. */
function straight(a: Place, b: Place): Place[] {
  const angle = Math.acos(Math.min(1, Math.max(-1, a.x * b.x + a.y * b.y + a.z * b.z)));
  // Two ends of a planet have no one way between them.
  if (angle < 1e-6 || Math.PI - angle < 1e-6) return [a, b];
  const parts = Math.ceil(angle / BEND);
  return Array.from({ length: parts + 1 }, (_, k) => {
    const [from, to] = [Math.sin(angle * (1 - k / parts)), Math.sin((angle * k) / parts)];
    const s = 1 / Math.sin(angle);
    return {
      x: s * (from * a.x + to * b.x),
      y: s * (from * a.y + to * b.y),
      z: s * (from * a.z + to * b.z),
    };
  });
}

/**
 * Draws the marks of what is lit: rings, the crosses of battles and the way of a treasure. `gaze`
 * is that of a view with CSS px. What the open sheet has makes way for it: of that only `share` of
 * the ink is left.
 */
export function drawLights(
  ctx: CanvasRenderingContext2D,
  { things, entry }: GlobeLights,
  gaze: Gaze,
  vp: Viewport,
  share: number,
): void {
  const pen = new HaloPen(ctx, INKS.paper);
  const spot = (at: Place) => spotIn(gaze, vp, at);
  /** Where a mark is to be drawn, with so much of `most` ink as it has there; null out of sight. */
  const mark = (at: Place, most: number): Point | null => {
    const { facing, ...on } = spot(at);
    const come = (facing - LEAST_FACING) / (FULL_FACING - LEAST_FACING);
    pen.alpha = most * Math.min(1, Math.max(0, come));
    return pen.alpha === 0 ? null : on;
  };
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  for (const town of entry?.towns ?? []) {
    const on = mark(town, share);
    if (on === null) continue;
    ctx.globalAlpha = pen.alpha;
    ringTown(ctx, on, entry!.colour);
  }
  for (const { light, strength, isOnSheet } of inOrder(things)) {
    const left = isOnSheet ? share : 1;
    if (left === 0) continue;
    const isWay = light.ways.length > 0;
    for (const { from, to, ink, dashed } of light.ways) {
      pen.alpha = left * INK_SHARE[strength].way * ink;
      const line = straight(from, to).map(spot);
      const path = (): void =>
        line.forEach(({ x, y, facing }, i) => {
          if (facing <= 0) return;
          if ((line[i - 1]?.facing ?? 0) > 0) ctx.lineTo(x, y);
          else ctx.moveTo(x, y);
        });
      pen.line(path, WAY_WIDTH, SECOND_INK, dashed);
      const [a, b] = line.slice((line.length >> 1) - 1);
      const long = Math.hypot(b!.x - a!.x, b!.y - a!.y);
      if (a!.facing > 0 && b!.facing > 0 && long > 0.1) {
        const [dx, dy] = [(b!.x - a!.x) / long, (b!.y - a!.y) / long];
        pen.arrow((a!.x + b!.x) / 2, (a!.y + b!.y) / 2, dx, dy, SECOND_INK);
      }
    }
    const most = left * INK_SHARE[strength][isWay ? "way" : "mark"];
    for (const { at, dashed, small } of light.rings) {
      const on = mark(at, most);
      if (on !== null) pen.ring(on.x, on.y, isWay ? SECOND_INK : INKS.ink, dashed, small);
    }
    for (const at of light.crosses) {
      const on = mark(at, most);
      if (on !== null) pen.cross(on.x, on.y, INKS.ink);
    }
  }
  ctx.restore();
}

const dot = (a: Place, b: Place): number => a.x * b.x + a.y * b.y + a.z * b.z;

/**
 * Where the names go of what is lit: over it where `written` has its name on the globe, or over its
 * place; when nothing of it is in view, beside an arrow. That stands at the rim of the ball and
 * says which way to turn it, or at the edge of the view when that is nearer.
 */
export function namesOnGlobe(
  lit: readonly LitOnGlobe[],
  written: readonly { ref: EntityRef; at: Place }[],
  gaze: Gaze,
  vp: Viewport,
  inset: Inset,
): LitName[] {
  const free = freeIn(vp, inset);
  const isFree = ({ x, y }: Point, air: number): boolean =>
    x >= free.left + air && x <= free.right - air && y >= free.top + air && y <= free.bottom - air;
  const isSeen = (at: Place): boolean => {
    const on = spotIn(gaze, vp, at);
    return on.facing > NAMED_FACING && isFree(on, 0);
  };
  const names: LitName[] = [];
  for (const { light, strength } of inOrder(lit)) {
    const { ref, name, dashed, places } = light;
    if (name === null || !isNamed(strength, ref, dashed)) continue;
    const own = written.find((w) => sameRef(w.ref, ref))?.at ?? name.at;
    let at = isSeen(own) ? own : null;
    if (at === null)
      for (const other of places)
        if ((at === null || dot(other, own) > dot(at, own)) && isSeen(other)) at = other;
    if (at !== null) names.push(nameAt(free, ref, name.text, spotIn(gaze, vp, at)));
    else if (strength === "hover") names.push(nameBy(ref, name.text, arrowToward(own)));
  }
  return names;

  function arrowToward(place: Place): NonNullable<LitName["arrow"]> {
    const { facing, x, y } = spotIn(gaze, vp, place);
    if (facing > NAMED_FACING) return arrowTo(free, { x, y });
    const [cx, cy] = [vp.widthCss / 2, vp.heightCss / 2];
    const far = Math.hypot(x - cx, y - cy);
    // From the far end of the planet every way is as long.
    const [dx, dy] = far < 1e-6 ? [0, -1] : [(x - cx) / far, (y - cy) / far];
    const rim = 1 / gaze.perPx - INSIDE_RIM_PX;
    const arrow = { x: cx + dx * rim, y: cy + dy * rim, dx, dy };
    return isFree(arrow, 0) ? arrow : arrowTo(free, arrow);
  }
}

/** The globe's own names but for those of what is lit, and those under the names of that. */
export function besideLit(
  names: readonly DrawnName[],
  lit: readonly LitName[],
  boxes: readonly Rect[],
  gaze: Gaze,
  vp: Viewport,
): readonly DrawnName[] {
  if (lit.length === 0) return names;
  return names.filter(({ ref, at, lines, size, width }) => {
    if (lit.some((name) => sameRef(name.ref, ref))) return false;
    const { x, y } = spotIn(gaze, vp, at);
    const [across, along] = [width / 2, (size * LINE * lines.length) / 2];
    return boxes.every(
      ({ left, top, right, bottom }) =>
        x + across < left || x - across > right || y + along < top || y - along > bottom,
    );
  });
}
