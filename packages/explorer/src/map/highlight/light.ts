import type { World, YearState } from "@palimpsest/core";
import { INK, PAINTED_SEA, SEA } from "../atlas/palette.js";
import type { Camera, Viewport } from "../camera.js";
import type { OverlayScene } from "../overlay/overlay-scene.js";
import {
  LIT_ALPHA,
  LIT_EDGE_INK,
  mixed,
  PAINTED_LAND,
  PAPER,
  VEIL_ALPHA,
} from "../overlay/palette.js";
import { comesUnder, washIn, type MapViewKind, type ViewColouring } from "../overlay/views.js";
import type { MapStyle } from "../style.js";
import { outlineChains, outlineLoops, type Highlight } from "./geometry.js";
import { screenOf } from "./screen.js";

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

const lights = new WeakMap<ViewColouring, Map<number, Light>>();

/** What the entry `id` of the legend of `view` has on the map in the year of `state`, in `colour`. */
export function lightOf(
  world: World,
  scene: OverlayScene,
  state: YearState,
  view: ViewColouring,
  id: number,
  colour: string,
): Light {
  let known = lights.get(view);
  if (known === undefined) lights.set(view, (known = new Map()));
  let light = known.get(id);
  if (light === undefined) {
    const provinces: number[] = [];
    const routes: number[] = [];
    if (view.kind === "trade") {
      scene.routes.lines.forEach((line, r) => {
        if (state.routeActive[r] === 1 && line.pieces.length > 0 && comesUnder(view, r, id))
          routes.push(r);
      });
    } else {
      for (let p = 0; p < world.provinces.provinces.length; p++)
        if (comesUnder(view, view.groupOf(p), id)) provinces.push(p);
    }
    const loops = outlineLoops(scene, outlineChains(scene, provinces), provinces);
    known.set(id, (light = { colour, loops, routes, rings: [] }));
  }
  return light;
}

/** The light of a single good in the trade legend: its lands, its towns and its routes. */
export function lightOfGood({ outlines, rings, routes }: Highlight, colour: string): Light {
  return { colour, loops: outlines.flatMap((o) => o.loops), rings, routes };
}

const coasts = new WeakMap<OverlayScene, Float32Array[]>();

/** The outlines of all the land. */
function coastOf(scene: OverlayScene): Float32Array[] {
  let loops = coasts.get(scene);
  if (loops === undefined) {
    const all = [...scene.chainsOfProvince.start.keys()].slice(0, -1);
    coasts.set(scene, (loops = outlineLoops(scene, outlineChains(scene, all), all)));
  }
  return loops;
}

/** CSS px. */
const OUTLINE = 1.6;
const ROUTE = 3.4;
const ROUTE_CASING = 7;
const RING = 9;

/**
 * Draws a light under the names, on a context set to CSS px: the rest of the land pales as if
 * under thin paper (the water as well when the light has routes, which cross it), and what is lit
 * stands in its own colour, a little stronger than the map has it, with an edge of the same colour
 * in a darker shade. `isFilled` says whether the map has filled the land with that colour already.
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
  const shade = mixed(light.colour, INK, LIT_EDGE_INK);
  const closed = (loops: readonly Float32Array[]): void => {
    for (const loop of loops) {
      at.line(loop);
      ctx.closePath();
    }
  };
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.setLineDash([]);
  // Even-odd: the lit land lies inside the coast and inside its own outline, so it stays clear.
  ctx.globalAlpha = VEIL_ALPHA;
  ctx.fillStyle = style === "painted" ? PAINTED_LAND : PAPER;
  ctx.beginPath();
  closed(coastOf(scene));
  closed(light.loops);
  ctx.fill("evenodd");
  if (light.routes.length > 0) {
    ctx.fillStyle = style === "painted" ? PAINTED_SEA : SEA;
    ctx.beginPath();
    ctx.rect(0, 0, vp.widthCss, vp.heightCss);
    closed(coastOf(scene));
    ctx.fill("evenodd");
  }
  if (light.loops.length > 0) {
    ctx.beginPath();
    closed(light.loops);
    ctx.globalAlpha = isFilled ? LIT_ALPHA : (washIn(kind, style, true)?.alpha ?? LIT_ALPHA);
    ctx.fillStyle = light.colour;
    ctx.fill("evenodd");
    ctx.globalAlpha = 1;
    ctx.strokeStyle = shade;
    ctx.lineWidth = OUTLINE;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  if (light.routes.length > 0) {
    ctx.beginPath();
    for (const r of light.routes) for (const piece of scene.routes.lines[r]!.pieces) at.line(piece);
    ctx.strokeStyle = PAPER;
    ctx.lineWidth = ROUTE_CASING;
    ctx.stroke();
    ctx.strokeStyle = light.colour;
    ctx.lineWidth = ROUTE;
    ctx.stroke();
  }
  for (const { x, y } of light.rings) {
    ctx.beginPath();
    ctx.arc(at.x(x), at.y(y), RING, 0, 2 * Math.PI);
    ctx.strokeStyle = PAPER;
    ctx.lineWidth = 4.5;
    ctx.stroke();
    ctx.strokeStyle = shade;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.restore();
}
