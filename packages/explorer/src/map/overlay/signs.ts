import type { FlatWorld, YearState } from "@palimpsest/core";
import { ownerOf, sphereOf } from "../../state/year-state.js";
import { drawGlyphs } from "../atlas/draw-glyphs.js";
import { RIVER_INK } from "../atlas/palette.js";
import type { GlyphKind } from "../atlas/scene.js";
import { lookOf, type MapStyle } from "../style.js";
import { baseScale } from "../tiles.js";
import type { OverlayScene } from "./overlay-scene.js";
import { BAND_ALPHA, PAINTED_LAND, PROVINCE_BORDER_LEVEL } from "./palette.js";
import {
  canalPens,
  PROVINCE_BORDER,
  realmBorder,
  routePen,
  takePen,
  vassalLines,
  type Pen,
} from "./pens.js";
import { canalsIn, landmarksFor, symbolsFor } from "./render-overlay.js";
import {
  drawLandmark,
  drawSymbol,
  drawVolcano,
  STAR_UP,
  VILLAGE_LEVEL,
  VOLCANO_LEVEL,
  type LandmarkSymbol,
  type PlacedSymbol,
} from "./symbols.js";
import { showsRoutes, washIn, type ViewColouring } from "./views.js";
import { groupLoops, hatch } from "./wash.js";

/** Draws a sign with its middle at (x, y), `k` px per CSS px. */
type Draw = (ctx: CanvasRenderingContext2D, x: number, y: number, k: number) => void;

/** Where the map has a sign, km. */
export interface SignPlaces {
  marks: readonly { x: number; y: number; draw: Draw }[];
  /** For a sign that is a line. */
  lines: readonly Float32Array[];
  /** For a sign that covers land: its closed outlines. */
  land: readonly Float32Array[];
}

/** A sign of the map, as the key lists it. */
export interface Sign {
  id: string;
  text: string;
  /** Its drawing in the key: the map's own. */
  draw: Draw;
  /** Where it stands in the year; null for a sign of the ground, which the key only names. */
  places: (() => SignPlaces) | null;
}

const LANDMARKS: readonly (readonly [LandmarkSymbol, string])[] = [
  ["stones", "Stones or tomb"],
  ["temple", "Holy place"],
  ["castle", "Stronghold"],
  ["tower", "Lighthouse"],
  ["bridge", "Bridge"],
  ["book", "School"],
  ["dome", "Observatory"],
  ["statue", "Statue"],
  ["arena", "Arena"],
  ["mug", "Inn"],
];

const GROUND: readonly (readonly [GlyphKind, string])[] = [
  ["mountain", "Mountain"],
  ["hill", "Hill"],
  ["broadleaf", "Broadleaf wood"],
  ["conifer", "Conifer wood"],
  ["palm", "Palm wood"],
  ["grass", "Grassland"],
  ["marsh", "Marsh"],
  ["dunes", "Dunes"],
  ["ice", "Ice"],
];

/** The box of a sign in the key, CSS px, and how much larger than on the map it is drawn there. */
export const SIGN_WIDTH = 30;
export const SIGN_HEIGHT = 28;
export const KEY_SCALE = 1.2;
/** Half the length of a line in the key, and the size of the patch of a vassal's land, CSS px. */
const HALF_LINE = 12;
const PATCH = { width: 24, height: 14 };
/** The width of a route in the key, CSS px. */
const ROUTE_WIDTH = 1.6;

const line =
  (pens: readonly Pen[]): Draw =>
  (ctx, x, y, k) => {
    ctx.save();
    ctx.lineCap = "round";
    for (const pen of pens) {
      takePen(ctx, pen, k);
      ctx.beginPath();
      ctx.moveTo(x - HALF_LINE * k, y);
      ctx.lineTo(x + HALF_LINE * k, y);
      ctx.stroke();
    }
    ctx.restore();
  };

/** A patch of a vassal's land, in its overlord's `colour`. */
const vassalLand =
  (colour: string, view: ViewColouring, style: MapStyle): Draw =>
  (ctx, x, y, k) => {
    const wash = washIn(view.kind, style);
    const [w, h] = [PATCH.width * k, PATCH.height * k];
    ctx.save();
    ctx.translate(x - w / 2, y - h / 2);
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.clip();
    ctx.globalAlpha = wash?.alpha ?? 2 * BAND_ALPHA;
    ctx.fillStyle = colour;
    ctx.fillRect(0, 0, w, h);
    if (wash === null) vassalLines(ctx, colour, w, 0, k);
    else hatch(ctx, k, () => ctx.fillRect(0, 0, w, h));
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "destination-over";
    ctx.fillStyle = PAINTED_LAND;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  };

const NOWHERE: SignPlaces = { marks: [], lines: [], land: [] };

/**
 * The signs that the map draws at tile level `level` on a screen of `dpr` device px per CSS px, for
 * the world as `state` has it, in `view` and `style`: what people built, from the capitals down,
 * then the lines, then the signs of the ground. A sign that is nowhere on the map is left out.
 */
export function signsOf(
  world: FlatWorld,
  scene: OverlayScene,
  state: YearState,
  view: ViewColouring,
  style: MapStyle,
  level: number,
  dpr: number,
): Sign[] {
  const { width, height } = world.geography.mesh;
  const scale = baseScale({ width, height }) * 2 ** level;
  const signs: Sign[] = [];
  const add = (id: string, text: string, draw: Draw, places: Sign["places"] = null): void => {
    signs.push({ id, text, draw, places });
  };

  const symbols = symbolsFor(scene, world, state, level, scale, dpr);
  const place = (id: string, text: string, is: (s: PlacedSymbol) => boolean): void => {
    const all = symbols.filter(is);
    const [first] = all;
    if (first === undefined) return;
    const capital = id === "capital";
    // A star stands above its sign: the two are drawn round their common middle, no larger than on
    // the map, or they would not fit.
    const down = capital && first.kind !== "ruin" ? STAR_UP[first.kind] / 2 : 0;
    const size = capital ? 1 / KEY_SCALE : 1;
    const marks = all.map((s) => ({
      ...{ x: s.x, y: s.y },
      draw: ((ctx, x, y, k) => drawSymbol(ctx, s, x, y, k, true)) as Draw,
    }));
    add(
      id,
      text,
      (ctx, x, y, k) => drawSymbol(ctx, { ...first, capital }, x, y + down * k * size, k * size),
      () => ({ ...NOWHERE, marks }),
    );
  };
  const isVillage = (s: PlacedSymbol, look: PlacedSymbol["look"]): boolean =>
    s.kind === "village" && s.look === look;
  place("capital", "Capital", (s) => s.capital);
  place("city", "City", (s) => s.kind === "city");
  place("town", "Town", (s) => s.kind === "town");
  place("village", "Village", (s) => isVillage(s, "dot"));
  place("herders", "Herders' village", (s) => isVillage(s, "tent"));
  place("hill-people", "Hill village", (s) => isVillage(s, "tower"));
  place("ruin", "Ruins", (s) => s.kind === "ruin");

  const landmarks = landmarksFor(scene, world, state, level, scale, dpr);
  const landmark = (id: string, text: string, all: typeof landmarks): void => {
    const [first] = all;
    if (first === undefined) return;
    const ruined = id === "in-ruins";
    const marks = all.map((l) => ({
      ...{ x: l.x, y: l.y },
      draw: ((ctx, x, y, k) => drawLandmark(ctx, l, x, y, k, true)) as Draw,
    }));
    add(
      id,
      text,
      (ctx, x, y, k) => drawLandmark(ctx, { ...first, ruined }, x, y, k),
      () => ({ ...NOWHERE, marks }),
    );
  };
  for (const [symbol, text] of LANDMARKS)
    landmark(
      symbol,
      text,
      landmarks.filter((l) => l.symbol === symbol),
    );
  landmark(
    "in-ruins",
    "Faint: in ruins",
    landmarks.filter((l) => l.ruined),
  );

  if (view.kind !== "land") {
    const between = (test: (a: number, b: number) => boolean): Float32Array[] =>
      scene.chains
        .filter((c) => c.b >= 0 && test(ownerOf(state, c.a), ownerOf(state, c.b)))
        .map((c) => c.points);
    const lines = (id: string, text: string, pens: readonly Pen[], all: Float32Array[]): void => {
      if (all.length > 0) add(id, text, line(pens), () => ({ ...NOWHERE, lines: all }));
    };
    lines(
      "realm-border",
      "Realm's border",
      realmBorder(view.kind === "political", washIn(view.kind, style) !== null),
      between((a, b) => a !== b),
    );
    if (level >= PROVINCE_BORDER_LEVEL)
      lines(
        "province-border",
        "Province's border",
        [PROVINCE_BORDER],
        between((a, b) => a === b && a >= 0),
      );
    const vassal = view.kind === "political" ? vassalOf(state) : -1;
    if (vassal >= 0) {
      const isVassals = (p: number): number => {
        const owner = ownerOf(state, p);
        return owner >= 0 && sphereOf(state, owner) !== owner ? 0 : -1;
      };
      add("vassal", "Vassal's land", vassalLand(view.colourOf(vassal), view, style), () => ({
        ...NOWHERE,
        land: (groupLoops(scene.chains, isVassals).get(0) ?? []).map((loop) => loop.points),
      }));
    }
    lines(
      "canal",
      "Canal",
      canalPens(false),
      canalsIn(scene, state, view.kind, level).flatMap((c) => c.line.roads),
    );
    if (showsRoutes(view.kind, level)) {
      const open = scene.routes.lines.filter((_, r) => state.routeActive[r] === 1);
      const [roads, ships] = [open.flatMap((l) => l.roads), open.flatMap((l) => l.ships)];
      lines("road", "Road", [routePen(ROUTE_WIDTH, false)], roads);
      lines("sea-route", "Sea route", [routePen(ROUTE_WIDTH, true)], ships);
    }
  }

  if (scene.riverLevel.some((from) => from <= level))
    add("river", "River", line([{ colour: RIVER_INK, alpha: 1, width: 1.4, dash: [] }]));
  if (level >= VOLCANO_LEVEL && world.geography.volcanoes.length > 0) {
    const marks = Array.from(world.geography.volcanoes, (c) => ({
      ...{ x: scene.spotXY[2 * c]!, y: scene.spotXY[2 * c + 1]! },
      draw: drawVolcano,
    }));
    add(
      "volcano",
      "Volcano",
      (ctx, x, y, k) => drawVolcano(ctx, x, y + 4 * k, k),
      () => ({ ...NOWHERE, marks }),
    );
  }
  if (lookOf(style, view.kind === "land") !== "painted") {
    for (const [kind, text] of GROUND) {
      if (!((scene.groundLevel[kind] ?? Infinity) <= level)) continue;
      add(kind, text, (ctx, x, y, k) => {
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(k, k);
        drawGlyphs(ctx, [{ kind, x: 0, y: 0, size: 0.4, rank: 0.5, level: 0 }], (gx, gy) => [
          gx,
          gy,
        ]);
        ctx.restore();
      });
    }
  }
  return signs;
}

/** Whether a closer look may show signs that this level leaves out. */
export const hasMoreSigns = (level: number): boolean => level < VILLAGE_LEVEL;

/** A living realm that serves another, or -1. */
function vassalOf(state: YearState): number {
  return state.realmAlive.findIndex((alive, r) => alive === 1 && sphereOf(state, r) !== r);
}
