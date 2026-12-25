import { INK, PAINTED_SEA, PAINTED_SEA_MOTTLE, SEA, SEA_MOTTLE } from "../../map/atlas/palette.js";
import { createPaperPattern } from "../../map/atlas/paper.js";
import type { WorldSize } from "../../map/camera.js";
import type { TileLook } from "../../map/tiles.js";
import type { StageProgress } from "../../worker/protocol.js";
import type { ShowName, ShowPart, ShowYear } from "../../worker/show-parts.js";
import { Ground, boxOf, type Box } from "./ground.js";
import { layer, placeOf, type Place } from "./place.js";
import { Rise } from "./rise.js";
import { Washes } from "./washes.js";

/** How long the parts of the show take, ms. */
const RISE_MS = 1000;
const WEAR_MS = 600;
const LAND_MS = 350;
const RIVERS_MS = 750;
const HOMELANDS_MS = 350;
const NAME_MS = 1300;
const NAME_FADE_MS = 500;
/** How fast one year's colours turn into the next's: most of the way in this time, and all in `SETTLED_MS`. */
const WASH_MS = 90;
const SETTLED_MS = 600;
/** Years that have piled up are shown within about this many frames. */
const CATCH_UP = 30;
/** Time a frame may spend on the tiles of the ground, ms; it always draws one. */
const TILES_MS = 8;
/** For a reader who wants less motion, the colours change only this often, ms. */
const STILL_MS = 1000;

/** Radius of a village, a town and a city in CSS px, on a map drawn at `FULL_SIZE` px per km. */
const DOTS = [0.7, 1.4, 2.5] as const;
const FULL_SIZE = 0.2;

const clamp01 = (t: number): number => Math.min(1, Math.max(0, t));
const ease = (t: number): number => 1 - (1 - t) ** 3;

/** What the worker told at one time: how far it is, and what there is to see of it. */
interface Told {
  event: StageProgress;
  parts: readonly ShowPart[];
}

/** When something began, ms; null before it has. */
type Since = number | null;
const share = (now: number, since: Since, ms: number): number =>
  since === null ? 0 : clamp01((now - since) / ms);

/**
 * A world in the making, drawn on a canvas over the whole window as the worker tells of it: the
 * land rises, rivers run, peoples spread and realms grow. On a fast machine the picture is up to
 * a second behind the worker, so that there is something to see; it never holds the worker up. Its
 * land and water have the `look` that the finished map opens with.
 */
export class Show {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly paper: CanvasPattern;
  private place!: Place;
  private box!: Box;
  private waiting: Told[] = [];
  /** What is on show already, kept to draw it again when the window changes. */
  private readonly past = new Map<string, ShowPart>();

  private open!: CanvasRenderingContext2D;
  private rise: Rise | null = null;
  private ground: Ground | null = null;
  private washes: Washes | null = null;
  /** The colours of the year on show, and the canvas on which they turn into each other. */
  private year!: CanvasRenderingContext2D;
  private colours!: CanvasRenderingContext2D;

  private riseSince: Since = null;
  private wearSince: Since = null;
  private landSince: Since = null;
  private yearSince: Since = null;
  private namesSince: Since = null;
  /** The latest year, and the one whose colours are on show. */
  private state: ShowYear | null = null;
  private shown: ShowYear | null = null;
  private names: (ShowName & { leaves: Since })[] = [];
  /** Whether there is something, or a year, that has not been drawn yet. */
  private isNew = true;
  private isNewYear = false;
  private last = 0;

  constructor(
    readonly canvas: HTMLCanvasElement,
    private readonly size: WorldSize,
    private readonly look: TileLook,
    private readonly still: boolean,
  ) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("A 2D canvas is not available");
    this.ctx = ctx;
    this.paper = createPaperPattern(ctx);
    this.fit();
  }

  /** Lays the show out anew for the window as it is now. */
  fit(): void {
    const { canvas, size } = this;
    const place = placeOf(size, canvas.clientWidth, canvas.clientHeight, window.devicePixelRatio);
    const was = this.place as Place | undefined;
    if (was?.width === place.width && was.height === place.height) return;
    canvas.width = place.width;
    canvas.height = place.height;
    this.place = place;
    this.box = boxOf(place);
    this.year = layer(this.box.width, this.box.height);
    this.colours = layer(this.box.width, this.box.height);
    this.open = this.sea(place);
    this.ctx.drawImage(this.open.canvas, 0, 0);
    this.rise = this.ground = this.washes = null;
    for (const part of this.past.values()) this.build(part);
    for (const { parts } of this.waiting) this.prepare(parts);
    this.isNew = this.isNewYear = true;
  }

  /** Hears what the worker tells. */
  hear(event: StageProgress, parts: readonly ShowPart[] = []): void {
    this.waiting.push({ event, parts });
    this.prepare(parts);
  }

  /** The ground takes a few frames to draw: it is begun before the show gets to it. */
  private prepare(parts: readonly ShowPart[]): void {
    for (const part of parts) if (part.kind === "lines") this.build(part);
  }

  /** Goes on to `now`, ms, and draws it. Gives what the worker told of the time that it reached. */
  frame(now: number): StageProgress[] {
    const until = performance.now() + TILES_MS;
    while (this.ground && !this.ground.isReady) {
      this.ground.step(this.paper);
      this.isNew = true;
      if (performance.now() > until) break;
    }
    const reached: StageProgress[] = [];
    const years = this.waiting.filter(({ event }) => event.year !== undefined).length;
    let due = this.still ? years : Math.ceil(years / CATCH_UP);
    while (this.waiting.length > 0 && this.isDue(this.waiting[0]!, now)) {
      if (this.waiting[0]!.event.year !== undefined && due-- === 0) break;
      const { event, parts } = this.waiting.shift()!;
      for (const part of parts) this.begin(part, now);
      reached.push(event);
    }
    this.draw(now);
    return reached;
  }

  /** Whether the show may go on to what the worker told next. */
  private isDue({ event, parts }: Told, now: number): boolean {
    if (parts.some(({ kind }) => kind === "lines")) {
      const isUp = this.still || share(now, this.riseSince, RISE_MS) === 1;
      return isUp && this.ground !== null && this.ground.isReady;
    }
    if (event.year === undefined || this.still) return true;
    return share(now, this.namesSince, HOMELANDS_MS) === 1;
  }

  /** Makes what draws a part. */
  private build(part: ShowPart): void {
    const { place, box } = this;
    if (part.kind === "heights") {
      if (this.rise) this.rise.wear(part.heights);
      else this.rise = new Rise(part.heights, place, this.paper);
    } else if (part.kind === "lines") {
      this.ground = new Ground(part.view, part.land, this.look, place, box);
    } else if (part.kind === "borders") {
      const { scale, left, top, overlayPx } = place;
      this.washes = new Washes(part.borders, scale, left - box.x, top - box.y, overlayPx);
    }
  }

  private begin(part: ShowPart, now: number): void {
    if (part.kind === "year") {
      this.state = part.state;
      this.isNewYear = true;
      return;
    }
    this.isNew = true;
    if (part.kind === "heights") {
      this.past.set(this.rise ? "worn" : "rough", part);
      if (this.riseSince === null) this.riseSince = now;
      else this.wearSince = now;
      this.build(part);
    } else if (part.kind === "names") {
      this.namesSince = now;
      this.names = part.names.map((name) => ({ ...name, leaves: null }));
    } else {
      this.past.set(part.kind, part);
      if (part.kind === "lines") this.landSince = now;
      else this.build(part);
    }
  }

  /** The paper's pattern where the map will have it. */
  private anchored(): CanvasPattern {
    const { left, top, basePx } = this.place;
    this.paper.setTransform(new DOMMatrix().translate(left, top).scale(basePx));
    return this.paper;
  }

  /** The open sea over the whole window. */
  private sea({ width, height }: Place): CanvasRenderingContext2D {
    const sea = layer(width, height);
    const [colour, mottle] =
      this.look === "painted" ? [PAINTED_SEA, PAINTED_SEA_MOTTLE] : [SEA, SEA_MOTTLE];
    sea.fillStyle = colour;
    sea.fillRect(0, 0, width, height);
    sea.globalAlpha = mottle;
    sea.fillStyle = this.anchored();
    sea.fillRect(0, 0, width, height);
    return sea;
  }

  /** Whether anything still moves. */
  private moves(now: number): boolean {
    const running = (since: Since, ms: number): boolean => since !== null && now - since < ms + 50;
    return (
      running(this.riseSince, RISE_MS) ||
      running(this.wearSince, WEAR_MS) ||
      running(this.landSince, RIVERS_MS) ||
      running(this.yearSince, SETTLED_MS) ||
      this.names.some(({ leaves }) => running(leaves, NAME_FADE_MS))
    );
  }

  private draw(now: number): void {
    const { ctx, box, still, state } = this;
    const step = now - this.last;
    this.last = now;
    this.leaveNames(now);
    const waits = still && this.yearSince !== null && now - this.yearSince < STILL_MS;
    const isYearDue = this.isNewYear && !waits;
    if (!this.isNew && !isYearDue && !this.moves(now)) return;
    this.isNew = false;

    const land = still ? Number(this.landSince !== null) : share(now, this.landSince, LAND_MS);
    // Also while the ground is drawn anew for another window: what lies on it would pile up.
    if (land < 1 || !this.ground?.isReady) {
      ctx.drawImage(this.open.canvas, 0, 0);
      const risen = still ? 1 : ease(share(now, this.riseSince, RISE_MS));
      const worn = still ? 1 : share(now, this.wearSince, WEAR_MS);
      this.rise?.draw(ctx, risen, worn);
    }
    if (land === 0 || !this.ground) return;

    ctx.globalAlpha = land;
    ctx.drawImage(this.ground.ground.canvas, box.x, box.y);
    if (state && this.washes) {
      if (isYearDue) {
        this.washes.paint(this.year, state);
        this.shown = state;
        this.yearSince = now;
        this.isNewYear = false;
      }
      this.turnColours(now, step);
      ctx.drawImage(this.colours.canvas, box.x, box.y);
    }
    this.ground.runRivers(still ? 1 : share(now, this.landSince, RIVERS_MS));
    ctx.drawImage(this.ground.ink.canvas, box.x, box.y);
    if (this.shown) this.drawPlaces(this.shown);
    this.drawNames(now);
    ctx.globalAlpha = 1;
  }

  /** Lets the colours on show turn a little further into those of the year. */
  private turnColours(now: number, step: number): void {
    const { colours } = this;
    const { width, height } = colours.canvas;
    const isLast = this.still || share(now, this.yearSince, SETTLED_MS) === 1;
    const turn = isLast ? 1 : 1 - Math.exp(-step / WASH_MS);
    // What was there fades by the share that the new colours take.
    colours.globalAlpha = turn;
    colours.globalCompositeOperation = "destination-out";
    colours.fillRect(0, 0, width, height);
    colours.globalCompositeOperation = "lighter";
    colours.drawImage(this.year.canvas, 0, 0);
  }

  private drawPlaces({ places, roles }: ShowYear): void {
    const { ctx, place } = this;
    const { scale, left, top, density } = place;
    const small = Math.min(1, scale / density / FULL_SIZE) ** 2;
    const { globalAlpha } = ctx;
    ctx.fillStyle = INK;
    DOTS.forEach((radius, role) => {
      const r = radius * small * density;
      if (r < 0.6) return;
      ctx.beginPath();
      for (let i = 0; i < roles.length; i++) {
        if (roles[i] !== role) continue;
        const x = left + places[2 * i]! * scale;
        const y = top + places[2 * i + 1]! * scale;
        ctx.moveTo(x + r, y);
        ctx.arc(x, y, r, 0, 2 * Math.PI);
      }
      ctx.globalAlpha = globalAlpha * (role === 0 ? 0.55 : 1);
      ctx.fill();
    });
    ctx.globalAlpha = globalAlpha;
  }

  /** A name goes once a realm rules the people's homeland, but stays long enough to be read. */
  private leaveNames(now: number): void {
    if (share(now, this.namesSince, NAME_MS) < 1) return;
    for (const name of this.names) {
      if (name.leaves === null && this.state && this.state.owner[name.home]! >= 0) {
        name.leaves = now;
        this.isNew ||= this.still;
      }
    }
  }

  private drawNames(now: number): void {
    const { ctx, place } = this;
    const { scale, left, top, density } = place;
    const { globalAlpha } = ctx;
    const isNarrow = place.width / density < 600;
    ctx.font = `italic ${(isNarrow ? 15 : 19) * density}px "Palatino Linotype", Palatino, Georgia, serif`;
    if ("letterSpacing" in ctx) ctx.letterSpacing = `${2.5 * density}px`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    for (const { text, x, y, leaves } of this.names) {
      const stays = leaves === null ? 1 : this.still ? 0 : 1 - share(now, leaves, NAME_FADE_MS);
      if (stays === 0) continue;
      const at = [left + x * scale, top + y * scale - 13 * density] as const;
      ctx.globalAlpha = globalAlpha * stays;
      ctx.strokeStyle = "rgba(243,236,216,.85)";
      ctx.lineWidth = 4 * density;
      ctx.strokeText(text, ...at);
      ctx.fillStyle = "rgb(82,62,40)";
      ctx.fillText(text, ...at);
    }
    ctx.globalAlpha = globalAlpha;
  }
}
