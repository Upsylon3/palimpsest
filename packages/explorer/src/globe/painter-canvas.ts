import { GROUND } from "../map/atlas/climate.js";
import { INK, LAND, RIPPLE_HALF_WIDTH, RIPPLES } from "../map/atlas/palette.js";
import type { Viewport } from "../map/camera.js";
import { context2d, type AnyCanvas } from "../map/canvas.js";
import { DASH_GAP, OUTLINE_WIDTH } from "../map/highlight/ink.js";
import {
  HATCH_GAP,
  HATCH_LINE,
  HATCH_THINNER,
  LIT_EDGE_WIDTH,
  PAINTED_LAND,
  PAPER,
  VEIL_ALPHA,
} from "../map/overlay/palette.js";
import { strokeLines } from "./canvas-lines.js";
import {
  HATCHED,
  LIT,
  NO_COLOURS,
  NOBODY,
  REGION_BYTES,
  WHICH,
  type MarkedLands,
} from "./colours.js";
import { dotAngle, SHALLOW, shoreDots, type GlobeFaces, type Paper } from "./faces.js";
import type { GlobeCamera } from "./globe-camera.js";
import type { GlobePainter } from "./painter.js";
import {
  ballLight,
  BLOTCH,
  BLOTCH_MOST,
  CLOSE_PX,
  FAR_PX,
  gazeOf,
  LIGHT_FULL,
  NET_DEG,
  NET_THINS_DEG,
  paintsOf,
  rgbOf,
  RING_INK,
  RING_PX,
  SHADE,
  SHADOW,
  STAIN,
  STAIN_MOST,
  SUNLIGHT,
  type Gaze,
  type GlobeLook,
  type Rgb,
} from "./look.js";

const SHORE_DOTS = Float32Array.from({ length: 256 }, (_, code) => shoreDots(code));
const [INKED, PLAIN] = [rgbOf(INK), rgbOf(LAND)];
/** Farther out than this, px, no line runs along a shore. */
const LAST_RIPPLE = RIPPLES.at(-1)![0] + RIPPLE_HALF_WIDTH + 1;

/** What a px shows: nothing beside the ball, or water, or land. */
const WATER = 1;
const DRY = 2;

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** `Math.atan` of a number from -1 to 1, right to a hundred-thousandth, and several times as fast. */
function quickAtan(v: number): number {
  const q = v * v;
  const rest = 0.19354346 + q * (-0.11643287 + q * (0.05265332 - q * 0.0117212));
  return v * (0.99997726 + q * (-0.33262347 + q * rest));
}

/** The angle of (x, y), as `quickAtan` has it, or the one across from it. */
function quickAngle(y: number, x: number): number {
  if (Math.abs(y) <= Math.abs(x)) return quickAtan(y / (x || 1));
  return Math.PI / 2 - quickAtan(x / y);
}

/**
 * The globe painted dot by dot, without a graphics card and without its lines: RGBA, as many px as
 * the view has, clear beside the ball. What lies around a px is looked up in the picture itself, so
 * its edges are plainer than those of `painter-gl.ts`; away from them both paint the same.
 */
export function globePicture(
  faces: GlobeFaces,
  regions: Uint8Array,
  camera: GlobeCamera,
  vp: Viewport,
  look: GlobeLook,
  lands: MarkedLands | null = null,
): Uint8ClampedArray<ArrayBuffer> {
  const picture = new Picture(faces, vp);
  picture.lay(gazeOf(camera, vp, faces.radius, look.under), look);
  return picture.painted(regions, look, lands);
}

/** Where a px looks: a side of the cube, and how far along its rows and columns, from 0 to 1. */
class Spot {
  side = 0;
  s = 0;
  t = 0;
  /** The same place on the unit sphere, or a little inside it. */
  x = 0;
  y = 0;
  z = 0;

  /** (x, y) is on the disc of the ball, whose radius is 1, and `sine` is 1 in its middle. */
  look(gaze: Gaze, x: number, y: number, sine: number): void {
    const { right, up, at, flat } = gaze;
    this.x = right.x * x + up.x * y + at.x * sine;
    this.y = right.y * x + up.y * y + at.y * sine;
    this.z = right.z * x + up.z * y + at.z * sine;
    if (flat > 0) this.unroll(gaze, x, y);
    const [ax, ay, az] = [Math.abs(this.x), Math.abs(this.y), Math.abs(this.z)];
    if (ax >= ay && ax >= az) this.on(this.x > 0 ? 0 : 1, this.y / ax, this.z / ax);
    else if (ay >= az) this.on(this.y > 0 ? 2 : 3, this.x / ay, this.z / ay);
    else this.on(this.z > 0 ? 4 : 5, this.x / az, this.y / az);
  }

  private unroll({ middle, east, north, flat, ...on }: Gaze, x: number, y: number): void {
    const [e, n] = [on.x + x, on.y + y];
    const far = Math.sqrt(e * e + n * n);
    const near = Math.cos(far);
    const out = far < 1e-9 ? 1 : Math.sin(far) / far;
    this.x = lerp(this.x, near * middle.x + out * (e * east.x + n * north.x), flat);
    this.y = lerp(this.y, near * middle.y + out * (e * east.y + n * north.y), flat);
    this.z = lerp(this.z, near * middle.z + out * (e * east.z + n * north.z), flat);
  }

  private on(side: number, a: number, b: number): void {
    this.side = side;
    this.s = quickAtan(a) / (Math.PI / 2) + 0.5;
    this.t = quickAtan(b) / (Math.PI / 2) + 0.5;
  }
}

/** The four dots of a picture around a spot, and how much each of them counts. */
class Dots {
  /** The first of them: the next is beside it, and the other two a row on. */
  first = 0;
  nearest = 0;
  private size = 0;
  private fu = 0;
  private fv = 0;

  find({ side, s, t }: Spot, { size, rim }: Pick<Paper, "size" | "rim">): void {
    const u = rim + s * (size - 2 * rim) - 0.5;
    const v = rim + t * (size - 2 * rim) - 0.5;
    const [i, j] = [Math.floor(u), Math.floor(v)];
    this.size = size;
    this.fu = u - i;
    this.fv = v - j;
    this.first = (side * size + j) * size + i;
    this.nearest = this.first + (this.fu < 0.5 ? 0 : 1) + (this.fv < 0.5 ? 0 : size);
  }

  /** The mean of a picture with `step` numbers a dot, of which this is number `k`. */
  mean(of: Uint8Array, step = 1, k = 0): number {
    const { fu, fv } = this;
    const at = step * this.first + k;
    const next = at + step * this.size;
    const here = of[at]! + (of[at + step]! - of[at]!) * fu;
    return here + (of[next]! + (of[next + step]! - of[next]!) * fu - here) * fv;
  }

  /** The mean of the colours of the four. */
  mix(of: (dot: number) => Rgb, to: Float64Array): void {
    const { fu, fv, first, size } = this;
    to.fill(0);
    for (let q = 0; q < 4; q++) {
      const share = ((q & 1) === 0 ? 1 - fu : fu) * (q < 2 ? 1 - fv : fv);
      const rgb = of(first + (q & 1) + (q < 2 ? 0 : size));
      for (let k = 0; k < 3; k++) to[k]! += share * rgb[k]!;
    }
  }
}

/** A picture of the ball: laid down for one view, and painted for every year. */
class Picture {
  readonly width: number;
  readonly height: number;
  /** The water and the bare land, before it is lit; clear beside the ball. */
  private readonly bare: Uint8ClampedArray<ArrayBuffer>;
  // Per px: what it shows, the region of its land and the province, how far inland it is in px as
  // they are in the middle of the ball, how much of the paint is missing, how much of a vassal's is
  // left, and how bright the ball is.
  private readonly shows: Uint8Array;
  private readonly region: Uint16Array;
  private readonly province: Uint16Array;
  private readonly inland: Float32Array;
  private readonly missing: Float32Array;
  private readonly hatched: Float32Array;
  private readonly bright: Float32Array;
  private readonly colour = new Float64Array(3);

  constructor(
    private readonly faces: GlobeFaces,
    private readonly vp: Viewport,
  ) {
    this.width = Math.round(vp.widthCss * vp.dpr);
    this.height = Math.round(vp.heightCss * vp.dpr);
    const px = this.width * this.height;
    this.bare = new Uint8ClampedArray(4 * px);
    this.shows = new Uint8Array(px);
    this.region = new Uint16Array(px);
    this.province = new Uint16Array(px);
    this.inland = new Float32Array(px);
    this.missing = new Float32Array(px);
    this.hatched = new Float32Array(px);
    this.bright = new Float32Array(px);
  }

  /** Lays down the water and the bare land, and finds out whose land it is. */
  lay(gaze: Gaze, look: GlobeLook): void {
    const { width, height, faces, colour, bare, shows } = this;
    const paints = paintsOf(look);
    const { perPx, flat } = gaze;
    const { dpr } = this.vp;
    const first = faces.levels[0]!;
    const dotsPerPx = perPx / dotAngle(first);
    const last = faces.levels.length - 1;
    const level = faces.levels[Math.min(last, Math.max(0, Math.round(Math.log2(dotsPerPx))))]!;
    const region = look.kind === "land" ? level.ground : level.province;
    const { grain } = faces.paper;
    const gap = 2 ** Math.round(Math.log2(HATCH_GAP * dpr * dotsPerPx)) / dotsPerPx;
    const across = Math.PI / 2 / perPx;
    const [spot, dots, paper] = [new Spot(), new Dots(), new Dots()];
    const climate = (dot: number): Rgb => GROUND[level.ground[dot]!] ?? PLAIN;
    bare.fill(0);
    shows.fill(0);
    for (let row = 0; row < height; row++) {
      const y = (height / 2 - row - 0.5) * perPx;
      for (let col = 0; col < width; col++) {
        const x = (col + 0.5 - width / 2) * perPx;
        const r2 = x * x + y * y;
        if (r2 >= 1 && flat === 0) continue;
        const sine = Math.sqrt(Math.max(0, 1 - r2));
        spot.look(gaze, x, y, sine);
        dots.find(spot, level);
        paper.find(spot, faces.paper);
        const px = row * width + col;
        const inland = SHORE_DOTS[Math.round(dots.mean(level.shore))]! / dotsPerPx;
        const blotch = (paper.mean(grain, 2, 0) - 128) / 127;
        this.inland[px] = inland;
        this.bright[px] = lerp(ballLight(x, y, sine), 1, flat);
        if (inland > 0) {
          shows[px] = DRY;
          this.region[px] = region[dots.nearest]!;
          this.province[px] = level.province[dots.nearest]!;
          if (paints.isPainted) colour.set(PLAIN);
          else dots.mix(climate, colour);
          this.mottle(blotch, paints.landMottle);
          if (paints.isPainted) {
            const lit = (dots.mean(level.light) - 128) / LIGHT_FULL;
            this.over(lit < 0 ? SHADE : SUNLIGHT, Math.abs(lit));
          }
          this.missing[px] = paper.mean(grain, 2, 1) / 255;
          const along = ((spot.s + spot.t) * across) % gap;
          const off = Math.min(along, gap - along) * Math.SQRT1_2;
          this.hatched[px] = 1 - HATCH_THINNER * clamp01((HATCH_LINE * dpr + 1) / 2 - off);
        } else {
          shows[px] = WATER;
          colour.set(paints.sea);
          this.over(paints.deepSea, clamp01((dots.mean(level.ground) - SHALLOW) / (255 - SHALLOW)));
          this.mottle(blotch, paints.seaMottle);
          this.over(INKED, paints.net * netAt(spot, perPx));
          if (inland > -LAST_RIPPLE)
            for (const [away, ink] of RIPPLES)
              this.over(INKED, ink * clamp01(RIPPLE_HALF_WIDTH + 0.5 - Math.abs(inland + away)));
        }
        bare[4 * px] = colour[0]!;
        bare[4 * px + 1] = colour[1]!;
        bare[4 * px + 2] = colour[2]!;
        bare[4 * px + 3] = flat > 0 ? 255 : 255 * Math.min(1, (1 - Math.sqrt(r2)) / perPx + 0.5);
      }
    }
  }

  /** The picture with the paint on the land, the ink between its regions, and the light. */
  painted(
    regions: Uint8Array,
    look: GlobeLook,
    lands: MarkedLands | null,
  ): Uint8ClampedArray<ArrayBuffer> {
    const { width, height, vp, colour, bare, shows, region, inland, bright } = this;
    const paints = paintsOf(look);
    const rgba = new Uint8ClampedArray(bare);
    const px = (css: number): number => Math.max(1, Math.round(css * vp.dpr));
    const [close, far, dash] = [px(CLOSE_PX), px(FAR_PX), px(DASH_GAP)];
    const lines = paints.borders.map((pen) => ({
      reach: px(pen.width / 2),
      rgb: rgbOf(pen.colour),
      ink: pen.alpha,
    }));
    const [thinPaper, thinSea] = [rgbOf(paints.isPainted ? PAINTED_LAND : PAPER), paints.sea];
    /** What the table says of a region, in the fourth number: 0 for nothing. */
    const marksOf = (of: number): number => regions[REGION_BYTES * of + 3] ?? 0;
    const whichOf = (of: number): number => marksOf(of) & WHICH;
    const isLit = (of: number): number => marksOf(of) & LIT;
    const realmOf = (of: number): number => {
      const at = REGION_BYTES * of;
      return at < regions.length ? regions[at + 4]! + 256 * regions[at + 5]! : NOBODY;
    };
    /** In how many of the four directions the land `away` px off is told apart by `tell`. */
    const others = (
      p: number,
      col: number,
      row: number,
      away: number,
      tell: (of: number) => number,
      by = region,
    ): number => {
      const own = by[p]!;
      const here = tell(own);
      const isOther = (q: number): number =>
        shows[q] === DRY && by[q] !== own && tell(by[q]!) !== here ? 1 : 0;
      return (
        (col >= away ? isOther(p - away) : 0) +
        (col + away < width ? isOther(p + away) : 0) +
        (row >= away ? isOther(p - away * width) : 0) +
        (row + away < height ? isOther(p + away * width) : 0)
      );
    };

    for (let row = 0; row < height; row++) {
      for (let col = 0; col < width; col++) {
        const p = row * width + col;
        if (shows[p] === 0) continue;
        colour[0] = bare[4 * p]!;
        colour[1] = bare[4 * p + 1]!;
        colour[2] = bare[4 * p + 2]!;
        const isLand = shows[p] === DRY;
        const marks = isLand ? marksOf(region[p]!) : 0;
        if (isLand) {
          if ((marks & WHICH) > 0) {
            const at = REGION_BYTES * region[p]!;
            let thin =
              1 - (paints.wash?.alpha ?? 0) * ((marks & HATCHED) > 0 ? this.hatched[p]! : 1);
            for (const [reach, share] of paints.rims)
              thin *= 1 - share * clamp01(reach * vp.dpr - inland[p]! + 0.5);
            thin *= 1 - paints.close * Math.min(1, others(p, col, row, close, whichOf) / 2);
            thin *= 1 - paints.far * Math.min(1, others(p, col, row, far, whichOf) / 2);
            const share = (1 - thin) * (1 - (paints.wash?.uneven ?? 0) * this.missing[p]!);
            for (let k = 0; k < 3; k++) colour[k]! += (regions[at + k]! - colour[k]!) * share;
          }
          for (const { reach, rgb, ink } of lines)
            if (others(p, col, row, reach, realmOf) > 0) this.over(rgb, ink);
        }
        this.over(INKED, clamp01(paints.coast / 2 + 0.5 - Math.abs(inland[p]!)));
        if (paints.lit !== null) {
          if ((marks & LIT) > 0) this.over(paints.lit.rgb, paints.lit.share);
          else this.over(isLand ? thinPaper : thinSea, VEIL_ALPHA);
          const half = (LIT_EDGE_WIDTH * vp.dpr) / 2;
          const isEdge = isLand && others(p, col, row, px(half / vp.dpr), isLit) > 0;
          const shore = (marks & LIT) > 0 ? clamp01(half + 0.5 - inland[p]!) : 0;
          this.over(paints.lit.edge, isEdge ? 1 : shore);
        }
        lands?.outlines.forEach(({ rgb, ink, wash, dashed }, k) => {
          if (!isLand) return;
          const isIn = (of: number): number => ((lands.of[of] ?? 0) >> k) & 1;
          const half = (OUTLINE_WIDTH * vp.dpr) / 2;
          const own = isIn(this.province[p]!);
          this.over(rgb, wash * own);
          const isEdge = others(p, col, row, px(OUTLINE_WIDTH / 2), isIn, this.province) > 0;
          const line = isEdge ? 1 : own * clamp01(half + 0.5 - inland[p]!);
          const isGap = dashed && (Math.floor(col / dash) + Math.floor(row / dash)) % 2 === 0;
          this.over(rgb, isGap ? 0 : ink * line);
        });
        for (let k = 0; k < 3; k++) rgba[4 * p + k] = colour[k]! * bright[p]!;
      }
    }
    return rgba;
  }

  private mottle(blotch: number, amount: number): void {
    if (blotch > 0) this.over(BLOTCH, blotch * BLOTCH_MOST * amount);
    else this.over(STAIN, -blotch * STAIN_MOST * amount);
  }

  private over(rgb: Rgb, share: number): void {
    const { colour } = this;
    colour[0]! += (rgb[0] - colour[0]!) * share;
    colour[1]! += (rgb[1] - colour[1]!) * share;
    colour[2]! += (rgb[2] - colour[2]!) * share;
  }
}

/** How much of a line of the net lies on a spot. */
function netAt({ x, y, z }: Spot, perPx: number): number {
  const NET = (NET_DEG * Math.PI) / 180;
  const around = Math.sqrt(x * x + y * y);
  const north = quickAngle(z, around);
  const east = quickAngle(y, x);
  // Both ways round a pole the net stands in the same places, so the angle across will do.
  const off = (angle: number, step: number): number =>
    Math.abs(angle - step * Math.round(angle / step));
  const step = around < Math.cos((NET_THINS_DEG * Math.PI) / 180) ? 3 * NET : NET;
  return clamp01(1 - Math.min(off(north, NET), off(east, step) * around) / perPx);
}

/** The ink around the ball and its shadow on the page, where its middle is (0, 0). */
function drawRing(ctx: CanvasRenderingContext2D, radius: number, dpr: number): void {
  ctx.setLineDash([]);
  ctx.globalAlpha = RING_INK;
  ctx.strokeStyle = INK;
  ctx.lineWidth = RING_PX * dpr;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, 2 * Math.PI);
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "destination-over";
  const [x, y, out] = [SHADOW.x * radius, -SHADOW.y * radius, (1 + SHADOW.reach) * radius];
  const soft = ctx.createRadialGradient(x, y, radius, x, y, out);
  for (let k = 0; k <= 8; k++)
    soft.addColorStop(k / 8, `rgba(${SHADE.join(",")},${SHADOW.share * (1 - k / 8) ** 2})`);
  ctx.fillStyle = soft;
  ctx.beginPath();
  ctx.arc(x, y, out, 0, 2 * Math.PI);
  ctx.fill();
  ctx.globalCompositeOperation = "source-over";
}

/** More px along a side than this are not painted: the picture is drawn larger instead, */
const MOST_PX = 1000;
/** and even fewer while the globe moves. */
const MOST_PX_MOVING = 500;

/** Draws the globe where a page has no graphics card. */
export function createCanvasPainter(canvas: AnyCanvas, faces: GlobeFaces): GlobePainter {
  const ctx = context2d(canvas);
  if (ctx === null) throw new Error("A 2D canvas is not available");
  let colours = NO_COLOURS;
  /** The picture as it was laid last, and for what. */
  let picture: Picture | null = null;
  let laidFor = "";
  return {
    colour(next) {
      colours = next;
    },
    draw(camera, vp, look, isMoving = false) {
      const most = isMoving ? MOST_PX_MOVING : MOST_PX;
      const on = { ...vp, dpr: Math.min(vp.dpr, most / Math.max(vp.widthCss, vp.heightCss)) };
      const { dpr } = on;
      const gaze = gazeOf(camera, on, faces.radius, look.under);
      if (
        picture?.width !== Math.round(vp.widthCss * dpr) ||
        picture.height !== Math.round(vp.heightCss * dpr)
      ) {
        picture = new Picture(faces, on);
        laidFor = "";
      }
      const now = JSON.stringify([gaze, dpr, look.style, look.kind === "land"]);
      if (now !== laidFor) picture.lay(gaze, look);
      laidFor = now;

      const { width, height } = picture;
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      const { regions, lands } = colours;
      ctx.putImageData(new ImageData(picture.painted(regions, look, lands), width, height), 0, 0);
      ctx.save();
      ctx.translate(width / 2, height / 2);
      strokeLines(ctx, faces.lines, colours, gaze, paintsOf(look), camera.kmPerPx, dpr);
      if (look.under === null) drawRing(ctx, 1 / gaze.perPx, dpr);
      ctx.restore();
    },
    dispose() {
      picture = null;
    },
  };
}
