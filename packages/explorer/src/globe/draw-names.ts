import type { Place } from "@palimpsest/core";
import type { Viewport } from "../map/camera.js";
import type { LabelStyle } from "../map/labels/candidates.js";
import { fontOf } from "../map/labels/draw-labels.js";
import { sameRef } from "../ui/refs.js";
import { northOf, rightOf, type GlobeCamera } from "./globe-camera.js";
import { LINE, type GlobeName } from "./globe-names.js";
import { LetterSheet } from "./letter-sheet.js";

/** How long a name takes to come, to go, or to glide to another place, ms. */
const CHANGE_MS = 160;
/** A name glides no farther than this, radians: one from the other side of a land fades out and in. */
const FARTHEST_GLIDE = 0.5;

/** A name as it is drawn now. */
export interface DrawnName extends GlobeName {
  /** From 0 to 1. */
  ink: number;
}

interface Kept {
  /** What it changes into, from what it was at a time. */
  name: GlobeName;
  was: DrawnName;
  since: number;
  isLeaving: boolean;
}

/**
 * Takes the names from one year or zoom to the next: those that stay glide to their new places,
 * others fade out while new ones come.
 */
export class NameKeeper {
  private kept: Kept[] = [];
  private names: readonly GlobeName[] = [];

  /** The names now. `isStill` for a reader who asks for less motion: all is in place at once. */
  at(names: readonly GlobeName[], now: number, isStill: boolean): readonly DrawnName[] {
    if (isStill) {
      this.kept = [];
      this.names = names;
      return names.map((name) => ({ ...name, ink: 1 }));
    }
    if (names !== this.names) this.change(names, now);
    this.names = names;
    this.kept = this.kept.filter((k) => !k.isLeaving || now < k.since + CHANGE_MS);
    return this.kept.map((k) => drawnAt(k, now));
  }

  /** Whether some of them still change. */
  isChanging(now: number): boolean {
    return this.kept.some((k) => now < k.since + CHANGE_MS);
  }

  private change(names: readonly GlobeName[], now: number): void {
    const before = this.kept;
    const next: Kept[] = names.map((name) => {
      let best = -1;
      let nearest = Math.cos(FARTHEST_GLIDE);
      before.forEach(({ name: old }, i) => {
        const near = dot(old.at, name.at);
        if (near <= nearest || !sameRef(old.ref, name.ref)) return;
        if (old.lines.length !== name.lines.length) return;
        if (old.lines.some((line, k) => line !== name.lines[k])) return;
        [best, nearest] = [i, near];
      });
      const [k] = best < 0 ? [] : before.splice(best, 1);
      if (k === undefined) return { name, was: { ...name, ink: 0 }, since: now, isLeaving: false };
      const isSame = !k.isLeaving && k.name.at === name.at && k.name.size === name.size;
      return isSame ? { ...k, name } : { name, was: drawnAt(k, now), since: now, isLeaving: false };
    });
    const leaving = before.map((k): Kept => {
      return k.isLeaving ? k : { ...k, was: drawnAt(k, now), since: now, isLeaving: true };
    });
    this.kept = [...leaving, ...next];
  }
}

const dot = (a: Place, b: Place): number => a.x * b.x + a.y * b.y + a.z * b.z;

function drawnAt({ name, was, since, isLeaving }: Kept, now: number): DrawnName {
  const t = Math.min(1, Math.max(0, (now - since) / CHANGE_MS));
  const share = t * t * (3 - 2 * t);
  if (isLeaving) return { ...was, ink: was.ink * (1 - share) };
  if (share === 1) return { ...name, ink: 1 };
  const between = (a: number, b: number): number => a + (b - a) * share;
  const [x, y, z] = [
    between(was.at.x, name.at.x),
    between(was.at.y, name.at.y),
    between(was.at.z, name.at.z),
  ];
  const k = 1 / Math.hypot(x, y, z);
  return {
    ...name,
    at: { x: x * k, y: y * k, z: z * k },
    size: between(was.size, name.size),
    width: between(was.width, name.width),
    ink: between(was.ink, 1),
  };
}

/** A name whose end faces the reader less than this is not drawn, and from the other on it is in full ink. */
const LEAST_FACING = 0.25;
const FULL_FACING = 0.45;
/** The letters of a line, and how far the middle of each is from that of the line at a size of 1. */
type Letters = readonly { letter: string; at: number }[];

/** Writes names on the globe: each lies on the ground like the lettering on a globe of paper. */
export class NameBrush {
  private readonly sheet: LetterSheet;
  private readonly lines = new Map<string, Letters>();

  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private readonly family: string,
  ) {
    this.sheet = new LetterSheet(family);
  }

  /** `share` of the ink, for names that make way for those of a sheet. */
  write(
    names: readonly DrawnName[],
    camera: GlobeCamera,
    vp: Viewport,
    radius: number,
    share = 1,
  ): void {
    const { ctx, sheet } = this;
    const px = radius / camera.kmPerPx;
    const right = rightOf(camera);
    const { at: middle, up } = camera;
    const { widthCss, heightCss, dpr } = vp;
    ctx.save();
    for (const { at, lines, size, width, style, ink } of names) {
      const north = northOf(at);
      const east = rightOf({ at, up: north });
      const angle = width / 2 / px;
      const [facing, turning] = [dot(at, middle), dot(east, middle)];
      // The end that lies farther round the globe.
      const least = facing * Math.cos(angle) - Math.abs(turning) * Math.sin(angle);
      const seen = Math.min(1, (least - LEAST_FACING) / (FULL_FACING - LEAST_FACING));
      if (seen <= 0) continue;
      // Right and up on the screen, of the place and of the two ways from there.
      const [atX, atY] = [dot(at, right), dot(at, up)];
      const [eastX, eastY] = [dot(east, right), dot(east, up)];
      const [northX, northY] = [dot(north, right), dot(north, up)];
      const reach = width / 2 + size * lines.length;
      if (Math.abs(atX * px) > widthCss / 2 + reach) continue;
      if (Math.abs(atY * px) > heightCss / 2 + reach) continue;

      const letterOf = sheet.of(style, size, dpr);
      const written = lines.map((line) => this.lettersOf(line, style));
      // The halo goes before the ink does, or it would stay as a pale patch near the rim.
      for (const isInk of [false, true]) {
        ctx.globalAlpha = ink * share * (isInk ? seen : seen * seen);
        written.forEach((letters, i) => {
          const down = (i - (lines.length - 1) / 2) * size * LINE;
          for (const { letter, at: along } of letters) {
            // Each letter stands flat on the ground, so far round the globe to the east.
            const turn = (along * size) / px;
            const [c, s] = [Math.cos(turn), Math.sin(turn)];
            const from = letterOf(letter);
            const k = size / from.size;
            ctx.setTransform(
              dpr * k * (eastX * c - atX * s),
              -dpr * k * (eastY * c - atY * s),
              -dpr * k * northX,
              dpr * k * northY,
              dpr * (widthCss / 2 + (atX * c + eastX * s) * px - down * northX),
              dpr * (heightCss / 2 - (atY * c + eastY * s) * px + down * northY),
            );
            const { x, y, width: w, height: h, left, top } = from;
            ctx.drawImage(sheet.canvas, isInk ? x + w : x, y, w, h, -left, -top, w, h);
          }
        });
      }
    }
    ctx.restore();
  }

  private lettersOf(line: string, style: LabelStyle): Letters {
    const font = fontOf(style, 100, this.family);
    const key = `${font} ${style.spacing} ${line}`;
    let letters = this.lines.get(key);
    if (letters === undefined) {
      const { ctx } = this;
      ctx.font = font;
      const all = [...line];
      // Measured from the start each time, so that two letters stand as close as the face has them.
      const ends = all.map((_, i) => ctx.measureText(all.slice(0, i + 1).join("")).width / 100);
      const middle = (ends.at(-1)! + style.spacing * all.length) / 2;
      letters = all.map((letter, i) => {
        const at = ((ends[i - 1] ?? 0) + ends[i]!) / 2 + style.spacing * i;
        return { letter, at: at - middle };
      });
      this.lines.set(key, letters);
    }
    return letters;
  }
}
