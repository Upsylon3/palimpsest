import type { FlatWorld, YearState } from "@palimpsest/core";
import { INK, PAINTED_SEA, SEA } from "../atlas/palette.js";
import type { Camera, Point, Viewport } from "../camera.js";
import type { OverlayScene } from "../overlay/overlay-scene.js";
import {
  LIT_ALPHA,
  LIT_EDGE_INK,
  LIT_EDGE_WIDTH,
  LIT_ROUTE_CASING_WIDTH,
  LIT_ROUTE_WIDTH,
  mixed,
  PAINTED_LAND,
  PAPER,
  VEIL_ALPHA,
} from "../overlay/palette.js";
import { comesUnder, washIn, type MapViewKind, type ViewColouring } from "../overlay/views.js";
import { coastOf, groupLoops } from "../overlay/wash.js";
import type { MapStyle } from "../style.js";
import { onceForBoth } from "../../state/kept.js";
import { outlineChains, outlineLoops, type Highlight } from "./geometry.js";
import type { SignPlaces } from "../overlay/signs.js";
import { screenOf, type Screen } from "./screen.js";

/** What an entry of the legend has on the map: it lights up while the reader points at the entry. */
export interface Light {
  /** The entry's own colour. */
  colour: string;
  /** Its land, as closed outlines (x,y in km). */
  loops: readonly Float32Array[];
  /** Its routes, by id. */
  routes: readonly number[];
  /** The towns that make a good, km. */
  rings: readonly { x: number; y: number }[];
}

const lightsOn = onceForBoth<OverlayScene, ViewColouring, Map<number, Light>>(() => new Map());

/** What the entry `id` of the legend of `view` has on the map in the year of `state`, in `colour`. */
export function lightOf(
  world: FlatWorld,
  scene: OverlayScene,
  state: YearState,
  view: ViewColouring,
  id: number,
  colour: string,
): Light {
  const known = lightsOn(scene, view);
  let light = known.get(id);
  if (light === undefined) {
    const provinces: number[] = [];
    const routes: number[] = [];
    let loops: Float32Array[] = [];
    if (view.kind === "land") {
      const isLit = (biome: number): number => (comesUnder(view, view.groupOf(biome), id) ? 0 : -1);
      const land = groupLoops(scene.climates.chains, isLit).get(0) ?? [];
      loops = land.map((loop) => loop.points);
    } else if (view.kind === "trade") {
      scene.routes.lines.forEach((_, r) => {
        if (state.routeActive[r] === 1 && comesUnder(view, r, id)) routes.push(r);
      });
    } else {
      for (let p = 0; p < world.provinces.provinces.length; p++)
        if (comesUnder(view, view.groupOf(p), id)) provinces.push(p);
      loops = outlineLoops(scene, outlineChains(scene, provinces), provinces);
    }
    known.set(id, (light = { colour, loops, routes, rings: [] }));
  }
  return light;
}

/** The light of a single good in the trade legend: its lands, its towns and its routes. */
export function lightOfGood({ outlines, rings, routes }: Highlight, colour: string): Light {
  return { colour, loops: outlines.flatMap((o) => o.loops), rings, routes };
}

/** CSS px. */
const RING = 9;
const LINE = 1.8;
const LINE_CASING = 4.6;
/** How much larger than on the map a sign is drawn that stands out. */
const SIGN_SCALE = 1.6;

/** Adds closed outlines to the path. */
function addLoops(ctx: CanvasRenderingContext2D, at: Screen, loops: readonly Float32Array[]): void {
  for (const loop of loops) {
    at.line(loop);
    ctx.closePath();
  }
}

/** Lays thin paper over the map, but not over the land inside `clear`. */
function drawVeil(
  ctx: CanvasRenderingContext2D,
  at: Screen,
  scene: OverlayScene,
  vp: Viewport,
  style: MapStyle,
  clear: readonly Float32Array[],
): void {
  const coast = coastOf(scene.chains).map((loop) => loop.points);
  // Even-odd: the lit land lies inside the coast and inside its own outline, so it stays clear.
  ctx.globalAlpha = VEIL_ALPHA;
  ctx.fillStyle = style === "painted" ? PAINTED_LAND : PAPER;
  ctx.beginPath();
  addLoops(ctx, at, coast);
  addLoops(ctx, at, clear);
  ctx.fill("evenodd");
  ctx.fillStyle = style === "painted" ? PAINTED_SEA : SEA;
  ctx.beginPath();
  ctx.rect(0, 0, vp.widthCss, vp.heightCss);
  addLoops(ctx, at, coast);
  ctx.fill("evenodd");
  ctx.globalAlpha = 1;
}

/**
 * Draws a light under the names, on a context set to CSS px: the land, the water and the routes
 * pale as if under thin paper, and what is lit stands in its own colour, a little stronger than
 * the map has it, with an edge in a darker shade of it. `isFilled` says whether the map has filled
 * the land with that colour already.
 */
export function drawLight(
  ctx: CanvasRenderingContext2D,
  light: Light,
  scene: OverlayScene,
  camera: Camera,
  vp: Viewport,
  kind: MapViewKind,
  style: MapStyle,
  isFilled: boolean,
): void {
  if (light.loops.length === 0 && light.routes.length === 0 && light.rings.length === 0) return;
  const at = screenOf(ctx, camera, vp);
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.setLineDash([]);
  drawVeil(ctx, at, scene, vp, style, light.loops);
  if (light.loops.length > 0) {
    ctx.beginPath();
    addLoops(ctx, at, light.loops);
    ctx.globalAlpha = isFilled ? LIT_ALPHA : (washIn(kind, style, true)?.alpha ?? LIT_ALPHA);
    ctx.fillStyle = light.colour;
    ctx.fill("evenodd");
    ctx.globalAlpha = 1;
    ctx.strokeStyle = edgeOf(light.colour);
    ctx.lineWidth = LIT_EDGE_WIDTH;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  if (light.routes.length > 0) {
    ctx.beginPath();
    for (const r of light.routes) {
      const { roads, ships } = scene.routes.lines[r]!;
      for (const piece of [...roads, ...ships]) at.line(piece);
    }
    ctx.strokeStyle = PAPER;
    ctx.lineWidth = LIT_ROUTE_CASING_WIDTH;
    ctx.stroke();
    ctx.strokeStyle = light.colour;
    ctx.lineWidth = LIT_ROUTE_WIDTH;
    ctx.stroke();
  }
  for (const { x, y } of light.rings) ringTown(ctx, { x: at.x(x), y: at.y(y) }, light.colour);
  ctx.restore();
}

/** The edge of what is lit in a colour. */
const edgeOf = (colour: string): string => mixed(colour, INK, LIT_EDGE_INK);

/** Draws a ring round a town, CSS px, that makes the good which is lit in `colour`. */
export function ringTown(ctx: CanvasRenderingContext2D, { x, y }: Point, colour: string): void {
  ctx.beginPath();
  ctx.arc(x, y, RING, 0, 2 * Math.PI);
  ctx.strokeStyle = PAPER;
  ctx.lineWidth = 4.5;
  ctx.stroke();
  ctx.strokeStyle = edgeOf(colour);
  ctx.lineWidth = 2;
  ctx.stroke();
}

/**
 * Draws the map pale, with one of its signs standing out wherever the map has it: a sign larger
 * than on the map, a line in full ink, and the land that a sign covers clear, with an edge.
 */
export function drawSign(
  ctx: CanvasRenderingContext2D,
  { marks, lines, land }: SignPlaces,
  scene: OverlayScene,
  camera: Camera,
  vp: Viewport,
  style: MapStyle,
): void {
  const at = screenOf(ctx, camera, vp);
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.setLineDash([]);
  drawVeil(ctx, at, scene, vp, style, land);
  ctx.beginPath();
  for (const line of lines) at.line(line);
  addLoops(ctx, at, land);
  ctx.strokeStyle = PAPER;
  ctx.lineWidth = LINE_CASING;
  ctx.stroke();
  ctx.strokeStyle = INK;
  ctx.lineWidth = LINE;
  ctx.stroke();
  for (const { x, y, draw } of marks) draw(ctx, at.x(x), at.y(y), SIGN_SCALE);
  ctx.restore();
}
