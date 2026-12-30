import type { LabelStyle } from "../map/labels/candidates.js";
import { fontOf, LABEL_HALO } from "../map/labels/draw-labels.js";

/**
 * Letters are drawn a little larger than they are shown, so that they are sharp aslant as well, and
 * in so many sizes from one to its double. Much larger ones would lose their thin strokes.
 */
const FINER = 1.25;
const SIZES = 4;
/** The width of the halo round a letter, for a size of 1. */
const HALO = 0.3;
/** A side of the sheet, px, and the air round what stands on it. */
const SIDE = 2048;
const AIR = 2;

/** Where a letter stands on the sheet, px: its halo, and its ink right beside that. */
export interface SheetLetter {
  x: number;
  y: number;
  width: number;
  height: number;
  /** From the left and from the top to the middle of the letter, as a line of text counts it. */
  left: number;
  top: number;
  /** The size that it is drawn in, sheet px. */
  size: number;
}

/**
 * Letters that are drawn once and then only copied. Names on a turning globe lie a little
 * differently in every picture, and a browser needs a hundred times as long to draw them afresh.
 */
export class LetterSheet {
  readonly canvas = document.createElement("canvas");
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly letters = new Map<string, Map<string, SheetLetter>>();
  private x = 0;
  private y = 0;
  private row = 0;

  constructor(private readonly family: string) {
    this.canvas.width = SIDE;
    this.canvas.height = SIDE;
    this.ctx = this.canvas.getContext("2d");
  }

  /** What gives the letters of a style for names of `size` CSS px. */
  of(style: LabelStyle, size: number, dpr: number): (letter: string) => SheetLetter {
    const px = Math.round(2 ** (Math.ceil(Math.log2(size * dpr * FINER) * SIZES) / SIZES));
    const font = fontOf(style, px, this.family);
    const key = `${font} ${style.colour}`;
    return (letter) => {
      let known = this.letters.get(key);
      if (known === undefined) this.letters.set(key, (known = new Map()));
      let place = known.get(letter);
      if (place === undefined) {
        place = this.draw(letter, font, style.colour, px);
        // The sheet may have been full, and is a new one now.
        const now = this.letters.get(key) ?? new Map<string, SheetLetter>();
        this.letters.set(key, now.set(letter, place));
      }
      return place;
    };
  }

  private draw(letter: string, font: string, colour: string, size: number): SheetLetter {
    const { ctx } = this;
    if (ctx === null) return { x: 0, y: 0, width: 1, height: 1, left: 0, top: 0, size };
    ctx.font = font;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.lineWidth = size * HALO;
    const round = ctx.lineWidth / 2 + AIR;
    const box = ctx.measureText(letter);
    const left = Math.ceil(box.actualBoundingBoxLeft + round);
    const top = Math.ceil(box.actualBoundingBoxAscent + round);
    const width = left + Math.ceil(box.actualBoundingBoxRight + round);
    const height = top + Math.ceil(box.actualBoundingBoxDescent + round);
    if (this.x + 2 * width > SIDE) [this.x, this.y, this.row] = [0, this.y + this.row, 0];
    if (this.y + height > SIDE) {
      ctx.clearRect(0, 0, SIDE, SIDE);
      this.letters.clear();
      [this.x, this.y, this.row] = [0, 0, 0];
    }
    const { x, y } = this;
    ctx.strokeStyle = LABEL_HALO;
    ctx.strokeText(letter, x + left, y + top);
    ctx.fillStyle = colour;
    ctx.fillText(letter, x + width + left, y + top);
    this.x += 2 * width;
    this.row = Math.max(this.row, height);
    return { x, y, width, height, left, top, size };
  }
}
