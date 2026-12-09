import { LABEL_STYLE, type LabelCandidate, type LabelKind } from "./candidates.js";
import { LABEL_SLACK, modelMeasure, type TextMeasure } from "./measure.js";

export { LABEL_SLACK, modelMeasure, type TextMeasure };

/** minX, minY, maxX, maxY, km. */
export type LabelBox = [number, number, number, number];

export interface PlacedLabel extends LabelCandidate {
  /** The text's box, km at the level, with a little air all round. `x`, `y` are its centre. */
  box: LabelBox;
  /** CSS px per km the box was measured at: a camera scaled less than this draws the text smaller. */
  scale: number;
  /** CSS px, the text's width at `size`. */
  width: number;
}

/** Height of a text box as a multiple of its size, and the air kept round it, CSS px. */
const LINE = 1.15;
const AIR = 2;
/** The gap between a symbol and its label, CSS px. */
const GAP = 1.5;

const isSettlement = (kind: LabelKind): boolean =>
  kind === "capital" || kind === "city" || kind === "town" || kind === "village";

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
  width: number;
  height: number;
  /** Half extents of the (rotated) box, px. */
  hw: number;
  hh: number;
}

function sizeOf(c: LabelCandidate, measure: TextMeasure): Sized {
  const width = measure(c.text, c.size, LABEL_STYLE[c.kind]);
  const height = c.size * LINE;
  const cos = Math.abs(Math.cos(c.angle));
  const sin = Math.abs(Math.sin(c.angle));
  return {
    width,
    height,
    hw: (cos * width + sin * height) / 2 + AIR,
    hh: (sin * width + cos * height) / 2 + AIR,
  };
}

/** The places a candidate's box may take, in km, in the order it tries them. Empty for a symbol or a name with no room. */
export function labelBoxes(
  c: LabelCandidate,
  level: number,
  baseScale: number,
  measure: TextMeasure = modelMeasure,
  scale?: number,
): LabelBox[] {
  if (c.text === "") return [];
  const ref = referenceScale(level, baseScale, scale);
  const z = sizeOf(c, measure);
  if (c.extent !== undefined && z.width / ref > c.extent) return [];
  const k = 1 / ref;
  const box = (cx: number, cy: number): LabelBox => [
    cx - z.hw * k,
    cy - z.hh * k,
    cx + z.hw * k,
    cy + z.hh * k,
  ];
  if (isSettlement(c.kind)) {
    const s = symbolBox(c, level, baseScale, scale);
    const gap = GAP * k;
    const midY = c.y;
    return [
      box(s[2] + gap + z.hw * k, midY),
      box(s[0] - gap - z.hw * k, midY),
      box(c.x, s[1] - gap - z.hh * k),
      box(c.x, s[3] + gap + z.hh * k),
    ];
  }
  if (isBig(c.kind)) {
    const w = z.width * k;
    const h = z.height * k * 1.2;
    return [
      box(c.x, c.y),
      box(c.x, c.y - h),
      box(c.x, c.y + h),
      box(c.x - 0.3 * w, c.y),
      box(c.x + 0.3 * w, c.y),
      box(c.x - 0.3 * w, c.y - h),
      box(c.x + 0.3 * w, c.y + h),
    ];
  }
  return [box(c.x, c.y)];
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
 * the big three (realm, continent, water), free of the symbols too. A name wider than the room
 * it has (`extent`) is dropped. `baseScale` is the CSS px per km of level 0; a level doubles it.
 * Candidates with empty text are symbols: they only keep labels off them. Measured at
 * `LABEL_SLACK` of the level's scale, so the boxes hold at every scale the level is used for.
 */
export function placeLabels(
  cands: readonly LabelCandidate[],
  level: number,
  baseScale: number,
  measure: TextMeasure = modelMeasure,
  scale?: number,
): PlacedLabel[] {
  const ref = referenceScale(level, baseScale, scale);
  const cellKm = 64 / ref;
  const symbols = new BoxGrid(cellKm);
  const taken = new BoxGrid(cellKm);
  for (const c of cands) {
    if (isSettlement(c.kind) && c.anchorRadius > 0)
      symbols.add(symbolBox(c, level, baseScale, scale));
  }
  const order = cands
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => c.text !== "")
    .sort((p, q) => q.c.priority - p.c.priority || p.i - q.i);
  const placed: PlacedLabel[] = [];
  for (const { c } of order) {
    const boxes = labelBoxes(c, level, baseScale, measure, scale);
    let at = boxes.find((b) => !taken.hits(b) && !symbols.hits(b));
    // The big names go over a symbol rather than go missing.
    if (at === undefined && isBig(c.kind)) at = boxes.find((b) => !taken.hits(b));
    if (at === undefined) continue;
    taken.add(at);
    placed.push({
      ...c,
      x: (at[0] + at[2]) / 2,
      y: (at[1] + at[3]) / 2,
      box: at,
      scale: ref,
      width: measure(c.text, c.size, LABEL_STYLE[c.kind]),
    });
  }
  return placed;
}
