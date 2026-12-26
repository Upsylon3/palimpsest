import { LABEL_STYLE, type LabelCandidate, type LabelKind, type Wording } from "./candidates.js";
import { LABEL_SLACK, modelMeasure, type TextMeasure } from "./measure.js";

export { LABEL_SLACK, modelMeasure, type TextMeasure };

/** minX, minY, maxX, maxY, km. */
export type LabelBox = [number, number, number, number];

export interface PlacedLabel extends LabelCandidate {
  /** The text's box, km at the level, with a little air all round. `x`, `y` are its centre. */
  box: LabelBox;
  /** CSS px per km the box was measured at: a camera scaled less than this draws the text smaller. */
  scale: number;
  /** CSS px, the width of the text's longest line at `size`. */
  width: number;
  /** The lines as placed: one of the candidate's wordings (`text` stays the name in full). */
  lines: readonly string[];
  /** Every wording of the name with its size and width (CSS px), in order, the placed one included. */
  options: readonly { lines: readonly string[]; size: number; width: number }[];
}

/** Height of a text box as a multiple of its size, and the air kept round it, CSS px. */
const LINE = 1.15;
const AIR = 2;
/** The gap between a symbol and its label, CSS px. */
const GAP = 1.5;

/** The kinds with a symbol, which their name stands beside: settlements and volcanoes. */
const hasSymbol = (kind: LabelKind): boolean =>
  ["capital", "city", "town", "village", "volcano"].includes(kind);

/** CSS px: two copies of a sea's name stand at least this far apart, so that a small screen has one. */
const SEA_NAMES_APART = 500;

/** Names from this priority on (rivers, lakes and all above them) may stand over a volcano's mark. */
const FIRM = 40;

/** The kinds whose name must win a place: a few nearby tries are made for them. */
const isBig = (kind: LabelKind): boolean =>
  kind === "realm" || kind === "continent" || kind === "water";

/** The CSS px per km boxes are measured at: `scale` when given, else a share of the level's. */
export function referenceScale(level: number, baseScale: number, scale?: number): number {
  return scale ?? baseScale * 2 ** level * LABEL_SLACK;
}

/**
 * The box, in km, of the symbol drawn at a settlement candidate (and, for a realm's seat, its
 * star), with a little air: what the labels of other places keep clear of.
 */
export function symbolBox(
  c: LabelCandidate,
  level: number,
  baseScale: number,
  scale?: number,
): LabelBox {
  const k = 1 / referenceScale(level, baseScale, scale);
  const r = c.anchorRadius * k;
  if (c.star === undefined) return [c.x - r, c.y - r, c.x + r, c.y + r];
  const half = Math.max(c.anchorRadius, c.star.half) * k;
  return [c.x - half, c.y - Math.max(c.anchorRadius, c.star.reach) * k, c.x + half, c.y + r];
}

interface Sized {
  /** CSS px: the longest line. */
  width: number;
  /** CSS px: all the lines. */
  height: number;
  /** Half extents of the (rotated) box, px. */
  hw: number;
  hh: number;
}

/** The ways a candidate may be written, in the order to try them: its own, or the one. */
export function wordingsOf(c: LabelCandidate): readonly Wording[] {
  return (
    c.wordings ?? [
      { lines: [c.text], size: c.size, ...(c.extent !== undefined ? { extent: c.extent } : {}) },
    ]
  );
}

/** CSS px: the longest line of a wording at its size. */
function widthOf(w: Wording, kind: LabelKind, measure: TextMeasure): number {
  let width = 0;
  for (const line of w.lines) width = Math.max(width, measure(line, w.size, LABEL_STYLE[kind]));
  return width;
}

function sizeOf(c: LabelCandidate, w: Wording, measure: TextMeasure): Sized {
  const width = widthOf(w, c.kind, measure);
  const height = w.size * LINE * w.lines.length;
  const cos = Math.abs(Math.cos(c.angle));
  const sin = Math.abs(Math.sin(c.angle));
  return {
    width,
    height,
    hw: (cos * width + sin * height) / 2 + AIR,
    hh: (sin * width + cos * height) / 2 + AIR,
  };
}

/**
 * The places a candidate's box may take written as `wording` (default: its first), in km, in the
 * order it tries them. Empty for a symbol or a name with no room (a realm's or landmass's other
 * spots are still tried when its own place has none). Where `bounds` (km: the map's
 * edges) are given, a place that sticks out of them is left out as long as another is within.
 */
/** How far past the room at its place a realm's name may run: 1.25 times the width of the run. */
export const REALM_OVERFLOW = 1.25;

export function labelBoxes(
  c: LabelCandidate,
  level: number,
  baseScale: number,
  measure: TextMeasure = modelMeasure,
  scale?: number,
  bounds?: LabelBox,
  wording: Wording = wordingsOf(c)[0]!,
): LabelBox[] {
  if (c.text === "") return [];
  const ref = referenceScale(level, baseScale, scale);
  const z = sizeOf(c, wording, measure);
  // Room at the name's own place; a realm or landmass may still fit at one of its other spots.
  // A realm's name may run a little past its widest run, as on a printed map.
  const slack = c.kind === "realm" ? REALM_OVERFLOW : 1;
  const roomHere = wording.extent === undefined || z.width / ref <= wording.extent * slack;
  if (!roomHere && !isBig(c.kind)) return [];
  const k = 1 / ref;
  const box = (cx: number, cy: number): LabelBox => [
    cx - z.hw * k,
    cy - z.hh * k,
    cx + z.hw * k,
    cy + z.hh * k,
  ];
  let boxes: LabelBox[];
  if (hasSymbol(c.kind)) {
    const s = symbolBox(c, level, baseScale, scale);
    const gap = GAP * k;
    const midY = c.y;
    boxes = [
      box(s[2] + gap + z.hw * k, midY),
      box(s[0] - gap - z.hw * k, midY),
      box(c.x, s[1] - gap - z.hh * k),
      box(c.x, s[3] + gap + z.hh * k),
    ];
    // A volcano's own cell has no town, but its corners often have room where its sides have none.
    if (c.kind === "volcano")
      for (const cy of [s[1], s[3]]) boxes.push(box(s[2] + z.hw * k, cy), box(s[0] - z.hw * k, cy));
  } else if (isBig(c.kind)) {
    const w = z.width * k;
    const h = z.height * k * 1.2;
    boxes = !roomHere
      ? []
      : [
          box(c.x, c.y),
          box(c.x, c.y - h),
          box(c.x, c.y + h),
          box(c.x - 0.3 * w, c.y),
          box(c.x + 0.3 * w, c.y),
          box(c.x - 0.3 * w, c.y - h),
          box(c.x + 0.3 * w, c.y + h),
          box(c.x + 0.3 * w, c.y - h),
          box(c.x - 0.3 * w, c.y + h),
        ];
    // Then the other places of the realm or landmass that have room for the name.
    for (const spot of c.spots ?? []) {
      if (spot.extent * slack >= z.width / ref) boxes.push(box(spot.x, spot.y));
    }
  } else {
    boxes = [box(c.x, c.y)];
  }
  if (bounds === undefined) return boxes;
  const air = AIR * k;
  const within = boxes.filter(
    (b) =>
      b[0] + air >= bounds[0] &&
      b[1] + air >= bounds[1] &&
      b[2] - air <= bounds[2] &&
      b[3] - air <= bounds[3],
  );
  return within.length > 0 ? within : boxes;
}

/** A uniform grid of boxes. */
class BoxGrid {
  private readonly cells = new Map<number, LabelBox[]>();
  constructor(private readonly size: number) {}

  private key(gx: number, gy: number): number {
    return (gx + 32768) * 65536 + (gy + 32768);
  }

  add(b: LabelBox): void {
    const s = this.size;
    for (let gx = Math.floor(b[0] / s); gx <= Math.floor(b[2] / s); gx++) {
      for (let gy = Math.floor(b[1] / s); gy <= Math.floor(b[3] / s); gy++) {
        const key = this.key(gx, gy);
        const list = this.cells.get(key);
        if (list === undefined) this.cells.set(key, [b]);
        else list.push(b);
      }
    }
  }

  hits(b: LabelBox): boolean {
    const s = this.size;
    for (let gx = Math.floor(b[0] / s); gx <= Math.floor(b[2] / s); gx++) {
      for (let gy = Math.floor(b[1] / s); gy <= Math.floor(b[3] / s); gy++) {
        const list = this.cells.get(this.key(gx, gy));
        if (list === undefined) continue;
        for (const o of list) {
          if (b[0] < o[2] && o[0] < b[2] && b[1] < o[3] && o[1] < b[3]) return true;
        }
      }
    }
    return false;
  }
}

/**
 * Greedy placement: the labels in order of priority (ties to the earlier candidate), each at the
 * first of its places that is free of the boxes already placed and, for a name that is not one of
 * the big three (realm, continent, water), free of the symbols too. A name with several
 * wordings (a realm) tries them in order, each in all its places, before it goes over a symbol or
 * is dropped; a wording wider than the room it has (`extent`) has no place. `bounds` (km) are the
 * map's edges: a place outside them is only used when none is inside. `baseScale` is the CSS px
 * per km of level 0; a level doubles it.
 * A sea's name is not repeated within `SEA_NAMES_APART`.
 * Candidates with empty text are symbols: they only keep labels off them. Measured at
 * `LABEL_SLACK` of the level's scale, so the boxes hold at every scale the level is used for.
 */
export function placeLabels(
  cands: readonly LabelCandidate[],
  level: number,
  baseScale: number,
  measure: TextMeasure = modelMeasure,
  scale?: number,
  bounds?: LabelBox,
): PlacedLabel[] {
  const ref = referenceScale(level, baseScale, scale);
  const cellKm = 64 / ref;
  const symbols = new BoxGrid(cellKm);
  // The marks of volcanoes, which keep off only names no more important than theirs.
  const marks = new BoxGrid(cellKm);
  const taken = new BoxGrid(cellKm);
  for (const c of cands) {
    if (!hasSymbol(c.kind) || c.anchorRadius <= 0) continue;
    (c.kind === "volcano" ? marks : symbols).add(symbolBox(c, level, baseScale, scale));
  }
  const order = cands
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => c.text !== "")
    .sort((p, q) => q.c.priority - p.c.priority || p.i - q.i);
  const placed: PlacedLabel[] = [];
  for (const { c } of order) {
    if (
      c.kind === "water" &&
      placed.some(
        (p) =>
          p.kind === "water" &&
          p.ref.id === c.ref.id &&
          Math.hypot(p.x - c.x, p.y - c.y) * ref < SEA_NAMES_APART,
      )
    )
      continue;
    const wordings = wordingsOf(c);
    const tries = wordings.map((w) => ({
      w,
      boxes: labelBoxes(c, level, baseScale, measure, scale, bounds, w),
    }));
    let at: LabelBox | undefined;
    let used: Wording | undefined;
    for (const { w, boxes } of tries) {
      at = boxes.find(
        (b) => !taken.hits(b) && !symbols.hits(b) && (c.priority >= FIRM || !marks.hits(b)),
      );
      if (at !== undefined) used = w;
      if (at !== undefined) break;
    }
    // The big names go over a symbol rather than go missing.
    if (at === undefined && isBig(c.kind)) {
      for (const { w, boxes } of tries) {
        at = boxes.find((b) => !taken.hits(b));
        if (at !== undefined) used = w;
        if (at !== undefined) break;
      }
    }
    if (at === undefined || used === undefined) continue;
    taken.add(at);
    const width = widthOf(used, c.kind, measure);
    placed.push({
      ...c,
      size: used.size,
      x: (at[0] + at[2]) / 2,
      y: (at[1] + at[3]) / 2,
      box: at,
      scale: ref,
      width,
      lines: used.lines,
      options: wordings.map((w) => ({
        lines: w.lines,
        size: w.size,
        width: widthOf(w, c.kind, measure),
      })),
    });
  }
  return placed;
}
