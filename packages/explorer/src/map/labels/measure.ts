import type { LabelStyle } from "./candidates.js";

/** The width in CSS px of `text` set at `size` px in `style`. */
export type TextMeasure = (text: string, size: number, style: LabelStyle) => number;

/**
 * A level is used for scales from half its own up to its own, so a box is measured at this
 * share of the level's scale: text at a camera scale below it is drawn smaller (never under
 * 0.8 x), text above it sits in a box that is a little too big, and nothing ever overlaps.
 */
export const LABEL_SLACK = 0.625;
const NARROW = new Set("iljtfrI.,'’:;!-");
const WIDE = new Set("mwMW");

/**
 * An estimate of a serif face's advance widths, em per character: used where there is no canvas
 * (tests, and tools). The app measures the real face.
 */
export const modelMeasure: TextMeasure = (text, size, style) => {
  let em = 0;
  for (const ch of text) {
    if (ch === " ") em += 0.25;
    else if (NARROW.has(ch)) em += 0.3;
    else if (WIDE.has(ch)) em += ch === ch.toUpperCase() ? 0.95 : 0.8;
    else if (ch !== ch.toLowerCase()) em += 0.7;
    else em += 0.5;
  }
  em *= style.bold ? 1.07 : 1;
  em += style.spacing * [...text].length;
  return em * size;
};
