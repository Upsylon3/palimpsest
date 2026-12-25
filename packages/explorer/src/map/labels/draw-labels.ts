import { screenToWorld, worldToScreen, type Camera, type Viewport } from "../camera.js";
import { LABEL_STYLE, NAME_FLOOR, type LabelKind, type LabelStyle } from "./candidates.js";
import type { PlacedLabel, TextMeasure } from "./place.js";

/** The app's serif, the same stack as `--serif` in the style sheet. */
export const LABEL_FONT_FAMILY = '"Palatino Linotype", "Book Antiqua", Palatino, Georgia, serif';

/** The paper-coloured halo that keeps a name legible over coast lines and borders. */
export const LABEL_HALO = "rgba(243,236,216,0.88)";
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

/** A rectangle in CSS px of the viewport: what a `DOMRectReadOnly` has. */
export interface Rect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/**
 * Whether a point (km) lies in a realm in the year the labels are for; null where no realm does, on
 * water and on land that nobody holds.
 */
export type InRealm = (realm: number, x: number, y: number) => boolean | null;

/** Of the nine points of a moved realm name's box, how many lie in the realm at least. */
const OWN_POINTS = 6;

/** A label that is drawn: where its centre falls on screen (CSS px), the size and the lines it is set in. */
export interface DrawnLabel {
  label: PlacedLabel;
  sx: number;
  sy: number;
  size: number;
  /** CSS px: the width of the longest line at `size`. */
  width: number;
  lines: readonly string[];
}

/**
 * How far a realm, continent or water name may slide from its place to clear an exclusion: up to
 * this share of its width sideways and this many lines up or down. The places tried are every
 * 0.05 of the width and half a line, the nearest first.
 */
export const SLIDE_WIDTH = 0.3;
export const SLIDE_LINES = 1;
const SLIDES: readonly { dx: number; dy: number }[] = (() => {
  const out: { dx: number; dy: number }[] = [];
  for (let i = -6; i <= 6; i++) {
    for (let j = -2; j <= 2; j++) {
      if (i !== 0 || j !== 0) {
        out.push({ dx: (i * SLIDE_WIDTH) / 6, dy: (j * SLIDE_LINES) / 2 });
      }
    }
  }
  const cost = (s: { dx: number; dy: number }): number =>
    Math.abs(s.dx) / SLIDE_WIDTH + Math.abs(s.dy) / SLIDE_LINES;
  return out.sort((p, q) => cost(p) - cost(q) || Math.abs(p.dy) - Math.abs(q.dy) || p.dx - q.dx);
})();

/** Each smaller size a hidden name tries where it stands, as a share of the one before (see `visibleLabels`). */
export const SHRINK = 0.85;

/** The points a realm's name may move to along its own land, CSS px from its place, nearest first. */
const ALONG: readonly { dx: number; dy: number }[] = (() => {
  const out: { dx: number; dy: number }[] = [];
  for (let dx = -240; dx <= 240; dx += 12) {
    for (let dy = -48; dy <= 48; dy += 12) out.push({ dx, dy });
  }
  return out.sort(
    (p, q) => p.dx * p.dx + p.dy * p.dy - (q.dx * q.dx + q.dy * q.dy) || p.dx - q.dx || p.dy - q.dy,
  );
})();

/** The offsets, in lines, a name moved to a spot tries: at the spot, then a little above or below. */
const MOVES: readonly number[] = [0, 0.5, -0.5, 1, -1];

const slides = (kind: LabelKind): boolean =>
  kind === "realm" || kind === "continent" || kind === "water";

const meets = (a: Rect, b: Rect): boolean =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/** A text box on screen: its centre and half extents (rotated), CSS px, and the size it is set at. */
interface Geometry {
  sx: number;
  sy: number;
  size: number;
  /** The text's width and the pitch of its lines, CSS px. */
  width: number;
  line: number;
  hw: number;
  hh: number;
}

/** The text box of `lines` lines `width` px wide set at `size`, centred on (`sx`, `sy`), turned by `angle`. */
function boxOf(
  sx: number,
  sy: number,
  size: number,
  width: number,
  lines: number,
  angle: number,
): Geometry {
  const cos = Math.abs(Math.cos(angle));
  const sin = Math.abs(Math.sin(angle));
  const line = size * 1.15;
  const h = line * lines;
  return {
    sx,
    sy,
    size,
    width,
    line,
    hw: (cos * width + sin * h) / 2,
    hh: (sin * width + cos * h) / 2,
  };
}

function geometryOf(p: PlacedLabel, camera: Camera, vp: Viewport): Geometry {
  const { sx, sy } = worldToScreen(camera, vp, p.x, p.y);
  const f = Math.min(1, camera.scale / p.scale);
  return boxOf(sx, sy, p.size * f, p.width * f, p.lines.length, p.angle);
}

const around = (g: Geometry, dx: number, dy: number, air: number): Rect => ({
  left: g.sx + dx - g.hw - air,
  right: g.sx + dx + g.hw + air,
  top: g.sy + dy - g.hh - air,
  bottom: g.sy + dy + g.hh + air,
});

/**
 * Which of the placed labels are drawn, and where: the one rule `drawLabels` paints and the test
 * hook reports. The labels are in order of importance. A label wholly outside the viewport is not
 * drawn, and one the window's edge cuts is drawn and clipped there. A label whose drawn extent
 * meets an exclusion rectangle (the controls on the map, in CSS px of the viewport) is not drawn
 * where it is placed. A realm, continent or water name then tries, in this order:
 *
 * 1. to slide to the nearest of the places up to `SLIDE_WIDTH` of its width sideways and
 *    `SLIDE_LINES` lines up or down;
 * 2. to move to one of the other places of its realm or landmass (`LabelCandidate.spots`), the
 *    nearest first, set in each of its wordings in turn and, where the place is narrower, shrunk
 *    as far as the kind's smallest size (`NAME_FLOOR`) allows;
 * 3. to stay where it is set smaller: each wording in turn, `SHRINK` times smaller at each step
 *    down to `NAME_FLOOR`, where it stands and at every slide (a realm crowded by its neighbours
 *    next to a control);
 * 4. with `inRealm`, a realm's name to move along its own land, up to `ALONG` from its place, as
 *    large as it fits there (a wide realm half under a control).
 *
 * A slide is tried in the wording the name was placed in, then in each shorter wording after it
 * (the order of `LabelCandidate.wordings`), before the name moves. A new place must clear every exclusion and every label
 * already drawn. A slide must also keep clear of the places of all the labels after it, so it
 * never takes a lesser name's place, while a moved name keeps clear of the other realm, continent
 * and water names only and a lesser name it covers is not drawn (a realm's name outranks the
 * villages in it). With `inRealm`, a realm's name that slides must also
 * have the centre of its box and `OWN_POINTS` of its nine points (corners, edge middles, centre)
 * inside its own realm and none in another: it may reach over a coast but never slides across a
 * border (a spot is a row of the realm's land with room for the name). A spot must hold the name
 * wholly inside the window. A name for which none does is not drawn.
 */
export function visibleLabels(
  placed: readonly PlacedLabel[],
  camera: Camera,
  exclusions: readonly Rect[],
  vp: Viewport,
  inRealm?: InRealm,
): DrawnLabel[] {
  const geos = placed.map((p) => geometryOf(p, camera, vp));
  const drawn: Rect[] = [];
  const out: DrawnLabel[] = [];
  const onScreen = (r: Rect): boolean =>
    !(r.right < 0 || r.bottom < 0 || r.left > vp.widthCss || r.top > vp.heightCss);
  const inside = (r: Rect): boolean =>
    r.left >= 0 && r.top >= 0 && r.right <= vp.widthCss && r.bottom <= vp.heightCss;
  const clear = (r: Rect): boolean => !exclusions.some((x) => meets(r, x));
  // Whether a realm name's box lies in its realm: its middle and most of its nine points, and the
  // others on no other realm's land, so that a name on a coast may reach over the water.
  const withinRealm = (p: PlacedLabel, g: Geometry, dx: number, dy: number): boolean => {
    if (inRealm === undefined || p.kind !== "realm" || p.ref.kind !== "realm") return true;
    const realm = p.ref.id;
    let own = 0;
    for (const fx of [-1, 0, 1]) {
      for (const fy of [-1, 0, 1]) {
        const w = screenToWorld(camera, vp, g.sx + dx + fx * g.hw, g.sy + dy + fy * g.hh);
        const lies = inRealm(realm, w.x, w.y);
        if (lies === false || (lies === null && fx === 0 && fy === 0)) return false;
        if (lies) own++;
      }
    }
    return own >= OWN_POINTS;
  };
  // A new place for label `i`: on screen (wholly, for a spot), clear of the controls, of the
  // names drawn and of the places of the names after it, and for a realm inside the realm.
  const free = (i: number, g: Geometry, dx: number, dy: number, moved: boolean): boolean => {
    const r = around(g, dx, dy, MARGIN);
    if (moved ? !inside(r) : !onScreen(r)) return false;
    if (!clear(r)) return false;
    const text = around(g, dx, dy, SLIDE_AIR);
    if (drawn.some((d) => meets(text, d))) return false;
    for (let j = i + 1; j < placed.length; j++) {
      if (moved && !slides(placed[j]!.kind)) continue;
      if (meets(text, around(geos[j]!, 0, 0, SLIDE_AIR))) return false;
    }
    // A spot is a row of the realm's own land with room for the name, so only a slide is checked.
    return moved || withinRealm(placed[i]!, g, dx, dy);
  };
  // The places of the moved names: the lesser names they cover are not drawn.
  const covered: Rect[] = [];
  const relocated = (i: number): DrawnLabel | null => {
    const p = placed[i]!;
    const f = Math.min(1, camera.scale / p.scale);
    const at = worldToScreen(camera, vp, p.x, p.y);
    const near = (p.spots ?? [])
      .map((s) => ({ ...worldToScreen(camera, vp, s.x, s.y), px: s.extent * camera.scale }))
      .sort(
        (a, b) => Math.hypot(a.sx - at.sx, a.sy - at.sy) - Math.hypot(b.sx - at.sx, b.sy - at.sy),
      );
    for (const o of p.options) {
      for (const s of near) {
        // The largest size the wording can be set at in the room the spot has (never over its own).
        const k = Math.min(1, (0.98 * s.px) / (o.width * f));
        if (o.size * k < (NAME_FLOOR[p.kind] ?? 0) - 1e-9) continue;
        const g = boxOf(s.sx, s.sy, o.size * f * k, o.width * f * k, o.lines.length, p.angle);
        // At the spot, or half a line or a line above or below it.
        for (const lines of MOVES) {
          const dy = lines * g.line;
          if (free(i, g, 0, dy, true)) {
            return {
              label: p,
              sx: s.sx,
              sy: s.sy + dy,
              size: g.size,
              width: g.width,
              lines: o.lines,
            };
          }
        }
      }
    }
    return null;
  };
  // Label `i` set smaller where it stands, clear of everything a slide keeps clear of.
  const shrunk = (i: number): DrawnLabel | null => {
    const p = placed[i]!;
    const g = geos[i]!;
    const f = Math.min(1, camera.scale / p.scale);
    const floor = NAME_FLOOR[p.kind] ?? 0;
    for (const o of p.options) {
      for (let k = SHRINK; o.size * f * k >= floor - 1e-9; k *= SHRINK) {
        const geo = boxOf(g.sx, g.sy, o.size * f * k, o.width * f * k, o.lines.length, p.angle);
        for (const s of [{ dx: 0, dy: 0 }, ...SLIDES]) {
          const dx = s.dx * geo.width;
          const dy = s.dy * geo.line;
          if (free(i, geo, dx, dy, false)) {
            return {
              label: p,
              sx: geo.sx + dx,
              sy: geo.sy + dy,
              size: geo.size,
              width: geo.width,
              lines: o.lines,
            };
          }
        }
      }
    }
    return null;
  };
  // Label `i`, a realm's, at another point of its realm. The points where even its smallest setting
  // is not free are left out first, so a realm with no room costs one look at each.
  const along = (i: number): DrawnLabel | null => {
    const p = placed[i]!;
    if (inRealm === undefined || p.kind !== "realm" || p.ref.kind !== "realm") return null;
    const realm = p.ref.id;
    const { sx, sy } = geos[i]!;
    const f = Math.min(1, camera.scale / p.scale);
    const floor = NAME_FLOOR.realm!;
    const set = (o: PlacedLabel["options"][number], k: number): Geometry =>
      boxOf(sx, sy, o.size * f * k, o.width * f * k, o.lines.length, p.angle);
    const least = p.options
      .map((o) => set(o, Math.min(1, floor / (o.size * f))))
      .reduce((a, b) => (b.hw * b.hh < a.hw * a.hh ? b : a));
    const points = ALONG.filter(({ dx, dy }) => {
      const at = screenToWorld(camera, vp, sx + dx, sy + dy);
      return inRealm(realm, at.x, at.y) && free(i, least, dx, dy, false);
    });
    if (points.length === 0) return null;
    for (const o of p.options) {
      for (let k = 1; o.size * f * k >= floor - 1e-9; k *= SHRINK) {
        const g = set(o, k);
        const at = points.find(({ dx, dy }) => free(i, g, dx, dy, false));
        if (at === undefined) continue;
        const { size, width } = g;
        return { label: p, sx: sx + at.dx, sy: sy + at.dy, size, width, lines: o.lines };
      }
    }
    return null;
  };
  for (let i = 0; i < placed.length; i++) {
    const p = placed[i]!;
    const g = geos[i]!;
    // A name the window's edge cuts is clipped there, as an atlas's page edge does.
    if (!onScreen(around(g, 0, 0, MARGIN))) continue;
    let shown: DrawnLabel | null = clear(around(g, 0, 0, MARGIN))
      ? { label: p, sx: g.sx, sy: g.sy, size: g.size, width: g.width, lines: p.lines }
      : null;
    if (shown === null && slides(p.kind)) {
      // The placed wording first, then the shorter ones after it, each at every slide.
      const f = Math.min(1, camera.scale / p.scale);
      const at = p.options.findIndex((o) => o.lines.join("\n") === p.lines.join("\n"));
      const tries = [
        { lines: p.lines, geo: g },
        ...(at < 0 ? [] : p.options.slice(at + 1)).map((o) => ({
          lines: o.lines,
          geo: boxOf(g.sx, g.sy, o.size * f, o.width * f, o.lines.length, p.angle),
        })),
      ];
      search: for (const [k, { lines, geo }] of tries.entries()) {
        // A shorter wording is tried where the name stands before it slides.
        for (const s of k === 0 ? SLIDES : [{ dx: 0, dy: 0 }, ...SLIDES]) {
          const dx = s.dx * geo.width;
          const dy = s.dy * geo.line;
          if (free(i, geo, dx, dy, false)) {
            shown = {
              label: p,
              sx: geo.sx + dx,
              sy: geo.sy + dy,
              size: geo.size,
              width: geo.width,
              lines,
            };
            break search;
          }
        }
      }
    }
    if (shown === null && slides(p.kind)) {
      shown = relocated(i) ?? shrunk(i) ?? along(i);
      if (shown !== null) {
        covered.push(
          around(
            boxOf(shown.sx, shown.sy, shown.size, shown.width, shown.lines.length, p.angle),
            0,
            0,
            SLIDE_AIR,
          ),
        );
      }
    } else if (shown !== null && covered.length > 0) {
      const text = around(
        boxOf(shown.sx, shown.sy, shown.size, shown.width, shown.lines.length, p.angle),
        0,
        0,
        0,
      );
      if (covered.some((c) => meets(text, c))) shown = null;
    }
    if (shown === null) continue;
    drawn.push(
      around(
        boxOf(shown.sx, shown.sy, shown.size, shown.width, shown.lines.length, p.angle),
        0,
        0,
        0,
      ),
    );
    out.push(shown);
  }
  return out;
}

/** Air kept between a slid name and the names round it, CSS px. */
const SLIDE_AIR = 1;

/** The rectangle a drawn name covers, CSS px of the viewport (turned names: the box that holds them). */
export function drawnBox(d: DrawnLabel): Rect {
  return around(boxOf(d.sx, d.sy, d.size, d.width, d.lines.length, d.label.angle), 0, 0, 0);
}

/**
 * Draws the placed labels into a canvas whose context is scaled to CSS px (the caller applies
 * the device pixel ratio), so a label's `size` is its true size in CSS px. A label sits where its
 * km position falls under `camera`, in a paper halo, one line under another when it has two;
 * below the scale its box was measured at it is drawn smaller (never under 0.8 x, which the
 * level scheme guarantees), so it never grows out of its box. Which labels are drawn, and
 * where, is `visibleLabels`.
 */
export function drawLabels(
  ctx: CanvasRenderingContext2D,
  placed: readonly PlacedLabel[],
  camera: Camera,
  exclusions: readonly Rect[],
  vp: Viewport,
  family: string = LABEL_FONT_FAMILY,
  inRealm?: InRealm,
): void {
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  for (const { label: p, sx, sy, size, lines } of visibleLabels(
    placed,
    camera,
    exclusions,
    vp,
    inRealm,
  )) {
    const style = LABEL_STYLE[p.kind];
    ctx.font = fontOf(style, size, family);
    if ("letterSpacing" in ctx) ctx.letterSpacing = `${style.spacing * size}px`;
    ctx.save();
    ctx.translate(sx, sy);
    if (p.angle !== 0) ctx.rotate(p.angle);
    ctx.strokeStyle = LABEL_HALO;
    ctx.lineWidth = Math.max(2.5, size * 0.3);
    ctx.fillStyle = style.colour;
    const pitch = size * 1.15;
    const at = (i: number): number => (i - (lines.length - 1) / 2) * pitch;
    lines.forEach((line, i) => ctx.strokeText(line, 0, at(i)));
    lines.forEach((line, i) => ctx.fillText(line, 0, at(i)));
    ctx.restore();
  }
  ctx.restore();
}
