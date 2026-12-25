import type { World, YearState } from "@palimpsest/core";
import { INK } from "../atlas/palette.js";
import { FIRST_STYLE, type MapStyle } from "../style.js";
import { baseScale, TILE_SIZE, tileSizeKm, type TileKey } from "../tiles.js";
import type { OverlayScene } from "./overlay-scene.js";
import {
  BAND_ALPHA,
  BAND_STEPS,
  OTHER_ROUTE_ALPHA,
  TRADE_ROUTE_ALPHA,
  TRADE_ROUTE_WIDTH_SCALE,
  OVERLAY_MARGIN,
  PROVINCE_BORDER_ALPHA,
  PROVINCE_BORDER_DASH,
  PROVINCE_BORDER_LEVEL,
  PAPER,
  PROVINCE_BORDER_WIDTH,
  REALM_BORDER_ALPHA,
  REALM_BORDER_CASING_ALPHA,
  REALM_BORDER_CASING_WIDTH,
  REALM_BORDER_DASH,
  REALM_BORDER_WIDTH,
  ROUTE_CASING_ALPHA,
  ROUTE_CASING_SIDE,
  TINTS,
  VASSAL_HATCH_ALPHA,
  VASSAL_HATCH_GAP,
  VASSAL_HATCH_LINE,
  VASSAL_HATCH_REACH,
  VIEW_BORDER_SCALE,
} from "./palette.js";
import { ROUTE_ALPHA, ROUTE_LEVEL, SEA_ROUTE_DASH, openRoutesIn, routeWidth } from "./routes.js";
import {
  chooseLandmarks,
  chooseSymbols,
  drawLandmark,
  drawSymbol,
  drawVolcano,
  VOLCANO_LEVEL,
  type PlacedLandmark,
  type PlacedSymbol,
} from "./symbols.js";
import type { BorderChain } from "./borders.js";
import { comesUnder, linesOf, washIn, type ViewColouring } from "./views.js";
import { cutToLand, groupLoops, paintWash, unevenPigment, type WashLoop } from "./wash.js";
import { isUnder, ownerOf, sphereOf } from "../../state/year-state.js";

export { TINTS };

interface Frame {
  left: number;
  top: number;
  scale: number; // device px per km
  size: number; // tile px
}

/** The tint index of a realm's band in `state`: its sphere's, so a vassal wears its overlord's. */
export function bandTint(
  scene: Pick<OverlayScene, "realmTint">,
  state: YearState,
  realm: number,
): number {
  return scene.realmTint[sphereOf(state, realm)]! % TINTS.length;
}

/** The political view: a province's group is its living owner, and a realm's band wears its sphere's tint. */
export function politicalColouring(
  scene: Pick<OverlayScene, "realmTint">,
  state: YearState,
): ViewColouring {
  return {
    kind: "political",
    groupOf: (p) => ownerOf(state, p),
    colourOf: (realm) => TINTS[bandTint(scene, state, realm)]!,
    entryOf: (realm) => sphereOf(state, realm),
    // A realm that was chosen as a lord keeps its colour in the years it serves another.
    isIn: (realm, lord) => isUnder(state, realm, lord),
  };
}

/** A stretch of a chain near the tile: vertices `from..to` inclusive, `arc` px along the chain at `from`. */
interface Run {
  from: number;
  to: number;
  arc: number;
}

/** The runs of consecutive segments that come within `margin` px of the tile. */
function runsOf(points: Float32Array, f: Frame, margin: number): Run[] {
  const n = points.length / 2;
  const runs: Run[] = [];
  const lo = -margin;
  const hi = f.size + margin;
  let open = -1;
  let openArc = 0;
  let arc = 0;
  let x0 = (points[0]! - f.left) * f.scale;
  let y0 = (points[1]! - f.top) * f.scale;
  for (let i = 0; i < n - 1; i++) {
    const x1 = (points[2 * i + 2]! - f.left) * f.scale;
    const y1 = (points[2 * i + 3]! - f.top) * f.scale;
    const inside = !(
      (x0 < lo && x1 < lo) ||
      (x0 > hi && x1 > hi) ||
      (y0 < lo && y1 < lo) ||
      (y0 > hi && y1 > hi)
    );
    if (inside) {
      if (open < 0) {
        open = i;
        openArc = arc;
      }
    } else if (open >= 0) {
      runs.push({ from: open, to: i, arc: openArc });
      open = -1;
    }
    arc += Math.hypot(x1 - x0, y1 - y0);
    x0 = x1;
    y0 = y1;
  }
  if (open >= 0) runs.push({ from: open, to: n - 1, arc: openArc });
  return runs;
}

/** The run's vertices in tile px, dropping those closer than `minStep` to the last kept; the last always stays. */
function runPixels(points: Float32Array, run: Run, f: Frame, minStep: number): number[] {
  const out: number[] = [];
  const m2 = minStep * minStep;
  for (let i = run.from; i <= run.to; i++) {
    const x = (points[2 * i]! - f.left) * f.scale;
    const y = (points[2 * i + 1]! - f.top) * f.scale;
    const last = i === run.to;
    if (out.length === 0) {
      out.push(x, y);
    } else if (last || (x - out[out.length - 2]!) ** 2 + (y - out[out.length - 1]!) ** 2 >= m2) {
      if (last && out.length > 2) {
        const dx = x - out[out.length - 2]!;
        const dy = y - out[out.length - 1]!;
        // A last vertex on top of the previous one replaces it instead of doubling it.
        if (dx * dx + dy * dy < 1e-6) {
          out[out.length - 2] = x;
          out[out.length - 1] = y;
          continue;
        }
      }
      out.push(x, y);
    }
  }
  return out;
}

/** The line of a stretch as a subpath. */
function addLine(ctx: CanvasRenderingContext2D, pts: readonly number[]): void {
  ctx.moveTo(pts[0]!, pts[1]!);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i]!, pts[i + 1]!);
}

/** A stretch with, per vertex, the offset toward the realm's side for a one-px-wide band (mitred, capped at 2). */
export interface Strip {
  pts: number[];
  off: number[];
  /** +1 when the realm is on the left of the chain, -1 on the right. */
  side: number;
}

export function stripOf(pts: number[], side: number): Strip | null {
  const m = pts.length / 2;
  if (m < 2) return null;
  // Left unit normal of each segment.
  const nx = new Array<number>(m - 1);
  const ny = new Array<number>(m - 1);
  for (let i = 0; i < m - 1; i++) {
    const dx = pts[2 * i + 2]! - pts[2 * i]!;
    const dy = pts[2 * i + 3]! - pts[2 * i + 1]!;
    const len = Math.hypot(dx, dy) || 1;
    nx[i] = -dy / len;
    ny[i] = dx / len;
  }
  const off = new Array<number>(2 * m);
  for (let i = 0; i < m; i++) {
    const a = Math.max(0, i - 1);
    const b = Math.min(m - 2, i);
    let ox = nx[a]! + nx[b]!;
    let oy = ny[a]! + ny[b]!;
    const len = Math.hypot(ox, oy);
    if (len < 1e-6) {
      ox = nx[b]!;
      oy = ny[b]!;
    } else {
      ox /= len;
      oy /= len;
      // Scale so the offset keeps its width along both segments, but never more than twice.
      const mitre = 1 / Math.max(0.5, ox * nx[b]! + oy * ny[b]!);
      ox *= mitre;
      oy *= mitre;
    }
    off[2 * i] = ox;
    off[2 * i + 1] = oy;
  }
  return { pts, off, side };
}

/**
 * The strip between the chain and the chain moved `d` px toward the realm, as one closed polygon
 * (x,y pairs). Every strip has the same winding whichever side the realm is on, so strips that
 * overlap (at a realm's corners) add up under the nonzero fill instead of cancelling.
 */
export function stripPolygon(s: Strip, d: number): number[] {
  const m = s.pts.length / 2;
  const k = s.side * d;
  const along: number[] = [];
  const back: number[] = [];
  for (let i = 0; i < m; i++) along.push(s.pts[2 * i]!, s.pts[2 * i + 1]!);
  for (let i = m - 1; i >= 0; i--) {
    back.push(s.pts[2 * i]! + k * s.off[2 * i]!, s.pts[2 * i + 1]! + k * s.off[2 * i + 1]!);
  }
  const poly = [...along, ...back];
  if (s.side >= 0) return poly;
  // The same polygon walked the other way round.
  const rev: number[] = [];
  for (let i = poly.length / 2 - 1; i >= 0; i--) rev.push(poly[2 * i]!, poly[2 * i + 1]!);
  return rev;
}

function addStrip(ctx: CanvasRenderingContext2D, s: Strip, d: number): void {
  const poly = stripPolygon(s, d);
  ctx.moveTo(poly[0]!, poly[1]!);
  for (let i = 2; i < poly.length; i += 2) ctx.lineTo(poly[i]!, poly[i + 1]!);
  ctx.closePath();
}

/** Symbols per state, level and dpr: the same for every tile, so a tile never recomputes them. */
const symbolCache = new WeakMap<YearState, Map<string, PlacedSymbol[]>>();
const landmarkCache = new WeakMap<YearState, Map<string, PlacedLandmark[]>>();

/** The landmarks drawn at level `z` (`scale` device px per km) on a screen of `dpr`, as `symbolsFor`. */
export function landmarksFor(
  scene: OverlayScene,
  world: World,
  state: YearState,
  z: number,
  scale: number,
  dpr = 1,
): PlacedLandmark[] {
  let byLevel = landmarkCache.get(state);
  if (!byLevel) landmarkCache.set(state, (byLevel = new Map()));
  const key = `${z}/${dpr}`;
  let list = byLevel.get(key);
  if (!list) {
    const h = world.society.history;
    list = chooseLandmarks(h.landmarks, h.settlements, scene.spotXY, state, z, scale / dpr);
    byLevel.set(key, list);
  }
  return list;
}

/**
 * The symbols drawn at level `z` (`scale` device px per km) on a screen of `dpr` device px per
 * CSS px. Symbols are sized in CSS px, so they are thinned at `scale / dpr`, the CSS px per km.
 */
export function symbolsFor(
  scene: OverlayScene,
  world: World,
  state: YearState,
  z: number,
  scale: number,
  dpr = 1,
): PlacedSymbol[] {
  let byLevel = symbolCache.get(state);
  if (!byLevel) {
    byLevel = new Map();
    symbolCache.set(state, byLevel);
  }
  const key = `${z}/${dpr}`;
  let list = byLevel.get(key);
  if (!list) {
    list = chooseSymbols(
      world.society.history.settlements,
      scene.settlementXY,
      state,
      z,
      scale / dpr,
      world.society.peoples,
    );
    byLevel.set(key, list);
  }
  return list;
}

const BANDS = BAND_STEPS.map((d) => [d, BAND_ALPHA] as const);

/** The outlines of every group's land per colouring: the same for every tile of the year. */
const washCache = new WeakMap<ViewColouring, Map<number, WashLoop[]>>();
function washesOf(
  chains: readonly BorderChain[],
  colouring: ViewColouring,
): Map<number, WashLoop[]> {
  let washes = washCache.get(colouring);
  if (!washes) {
    washes = groupLoops(chains, colouring.groupOf);
    washCache.set(colouring, washes);
  }
  return washes;
}

/** Strokes dotted lines along the given chains; each stretch carries its distance along the chain, so dots join across tiles. */
function strokeDotted(
  ctx: CanvasRenderingContext2D,
  scene: OverlayScene,
  ids: readonly number[],
  f: Frame,
  margin: number,
): boolean {
  let any = false;
  for (const id of ids) {
    const points = scene.chains[id]!.points;
    for (const run of runsOf(points, f, margin)) {
      const pts = runPixels(points, run, f, 0.6);
      if (pts.length < 4) continue;
      ctx.beginPath();
      addLine(ctx, pts);
      ctx.lineDashOffset = run.arc;
      ctx.stroke();
      any = true;
    }
  }
  return any;
}

/**
 * Paints the political layer of one tile into a transparent TILE_SIZE canvas, for the world as
 * `state` has it: for each living realm a watercolour tint band along its edge (inside the realm
 * only; a vassal's in its overlord's tint with a hatched inner edge), the inked dotted borders
 * where realms meet each other or unowned land, faint dotted province borders inside realms from
 * level 3, the trade routes open in the year from level 1, the volcanoes from level 1, the
 * landmarks from level 2, and the settlement symbols (villages from level 4, towns from level 2, cities always, ruins from level 3, a star on each living realm's capital),
 * thinned to one per 24 px. Lengths are CSS px: a tile drawn for a screen of `dpr` device px per
 * CSS px draws them `dpr` times wider, so borders and symbols are the same size on every screen
 * (the atlas below still draws in tile px). Returns false when the
 * tile came out empty (open sea, a stretch of unowned land with no symbol), so the caller can
 * share one blank tile instead of keeping a canvas.
 *
 * `view` (the political view when left out) picks what the bands follow: they run inside each
 * group's edge where two groups meet, in the group's colour. In any view but the political one
 * there is no vassal hatching and the realm borders are drawn `VIEW_BORDER_SCALE` as wide; the
 * trade view has no bands and draws every open route from the first level, in its main good's ink;
 * the land view has neither borders nor routes, and its bands part the climates.
 *
 * In the painted `style` a wash covers the whole land of each group instead of the bands: a realm,
 * a faith or a people in its tint with the hills showing through (a vassal's hatched, in its
 * overlord's tint), a step of people or wealth strong and even. What is drawn in ink then has
 * paper round it, since the land under it can be dark: the small signs, the roads and, in every
 * view but the political one, the borders of realms.
 */
export function renderOverlayTile(
  ctx: CanvasRenderingContext2D,
  scene: OverlayScene,
  world: World,
  state: YearState,
  key: TileKey,
  dpr = 1,
  view?: ViewColouring,
  style: MapStyle = FIRST_STYLE,
): boolean {
  let drew = false;
  const colouring = view ?? politicalColouring(scene, state);
  const political = colouring.kind === "political";
  const trade = colouring.kind === "trade";
  const land = colouring.kind === "land";
  const { only } = colouring;
  const wash = washIn(colouring.kind, style, only !== undefined);
  // Every realm in its colour: its groups are the owners, which the borders need as well.
  const realms = political && only === undefined;
  const mesh = world.geography.mesh;
  const dims = { width: mesh.width, height: mesh.height };
  const km = tileSizeKm(key.z, dims);
  const f: Frame = {
    left: key.tx * km,
    top: key.ty * km,
    scale: baseScale(dims) * 2 ** key.z,
    size: TILE_SIZE,
  };
  const margin = OVERLAY_MARGIN * dpr;
  const marginKm = margin / f.scale;

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, TILE_SIZE, TILE_SIZE);
  ctx.globalAlpha = 1;
  ctx.lineJoin = "round";

  const { chains, bounds: b } = linesOf(scene, colouring.kind);
  if (wash !== null) {
    for (const [group, loops] of washesOf(chains, colouring)) {
      const hatched = political && sphereOf(state, group) !== group ? dpr : 0;
      drew = paintWash(ctx, loops, f, colouring.colourOf(group), wash.alpha, hatched) || drew;
    }
  }

  // Sort the chains that reach the tile by what they are in this year.
  const bands = new Map<number, Array<{ id: number; side: number }>>();
  const realmBorders: number[] = [];
  const provinceBorders: number[] = [];
  let hasCoast = false;
  for (let id = 0; id < chains.length; id++) {
    if (
      (b[4 * id + 2]! - f.left) * f.scale < -margin ||
      b[4 * id]! > f.left + km + marginKm ||
      (b[4 * id + 3]! - f.top) * f.scale < -margin ||
      b[4 * id + 1]! > f.top + km + marginKm
    )
      continue;
    const chain = chains[id]!;
    const ra = land ? -1 : ownerOf(state, chain.a);
    const ga = realms ? ra : colouring.groupOf(chain.a);
    const addBand = (group: number, side: number): void => {
      let list = bands.get(group);
      if (!list) bands.set(group, (list = []));
      list.push({ id, side });
    };
    if (chain.b < 0) {
      hasCoast = true;
      if (ga >= 0) addBand(ga, 1);
      continue;
    }
    const rb = land ? -1 : ownerOf(state, chain.b);
    const gb = realms ? rb : colouring.groupOf(chain.b);
    if (ga !== gb) {
      if (ga >= 0) addBand(ga, 1);
      if (gb >= 0) addBand(gb, -1);
    }
    if (ra === rb) {
      if (ra >= 0 && key.z >= PROVINCE_BORDER_LEVEL) provinceBorders.push(id);
      continue;
    }
    realmBorders.push(id);
  }

  // Tint bands: per group, nested strips along its edges, strongest at the edge. On painted land
  // they are the pigment that gathers at the edge of a wash.
  const steps = wash?.rims ?? BANDS;
  for (const [group, items] of bands) {
    const strips: Strip[] = [];
    for (const { id, side } of items) {
      const points = chains[id]!.points;
      for (const run of runsOf(points, f, margin)) {
        const s = stripOf(runPixels(points, run, f, 1), side);
        if (s) strips.push(s);
      }
    }
    if (strips.length === 0) continue;
    drew = true;
    const colour = colouring.colourOf(group);
    ctx.fillStyle = colour;
    for (const [d, alpha] of steps) {
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      for (const s of strips) addStrip(ctx, s, d * dpr);
      ctx.fill();
    }
    if (political && wash === null && sphereOf(state, group) !== group) {
      // A vassal: diagonal hatching along the inner edge of the band, in the overlord's tint,
      // lines x + y = c in the map's px so that they join across tiles.
      ctx.save();
      ctx.beginPath();
      for (const s of strips) addStrip(ctx, s, VASSAL_HATCH_REACH * dpr);
      ctx.clip();
      ctx.globalAlpha = VASSAL_HATCH_ALPHA;
      ctx.strokeStyle = colour;
      ctx.lineWidth = VASSAL_HATCH_LINE * dpr;
      const gap = VASSAL_HATCH_GAP * dpr;
      const start = (((-(f.left + f.top) * f.scale) % gap) + gap) % gap;
      ctx.beginPath();
      for (let c = start; c < 2 * f.size + gap; c += gap) {
        ctx.moveTo(c, 0);
        ctx.lineTo(c - f.size, f.size);
      }
      ctx.stroke();
      ctx.restore();
    }
  }

  if (wash !== null && drew) {
    if (hasCoast) cutToLand(ctx, scene.chains, f);
    unevenPigment(ctx, key.tx, key.ty, TILE_SIZE, wash.uneven);
  }

  ctx.strokeStyle = INK;
  ctx.lineCap = "round";
  if (provinceBorders.length > 0) {
    ctx.globalAlpha = PROVINCE_BORDER_ALPHA;
    ctx.lineWidth = PROVINCE_BORDER_WIDTH * dpr;
    ctx.setLineDash(PROVINCE_BORDER_DASH.map((d) => d * dpr));
    drew = strokeDotted(ctx, scene, provinceBorders, f, margin) || drew;
  }
  if (realmBorders.length > 0) {
    if (wash !== null && !political) {
      ctx.setLineDash([]);
      ctx.strokeStyle = PAPER;
      ctx.globalAlpha = REALM_BORDER_CASING_ALPHA;
      ctx.lineWidth = REALM_BORDER_CASING_WIDTH * dpr;
      strokeDotted(ctx, scene, realmBorders, f, margin);
      ctx.strokeStyle = INK;
    }
    const thin = political === (wash !== null);
    ctx.globalAlpha = REALM_BORDER_ALPHA;
    ctx.lineWidth = REALM_BORDER_WIDTH * (thin ? VIEW_BORDER_SCALE : 1) * dpr;
    ctx.setLineDash(REALM_BORDER_DASH.map((d) => d * dpr));
    drew = strokeDotted(ctx, scene, realmBorders, f, margin) || drew;
  }
  ctx.setLineDash([]);
  ctx.lineDashOffset = 0;
  ctx.globalAlpha = 1;

  // Trade routes open in the year, from the second level (the first in the trade view): ink lines
  // (in the trade view, their main good's ink) as wide as their trade, a sea route dotted.
  if (!land && key.z >= (trade ? 0 : ROUTE_LEVEL)) {
    const routes = world.society.history.routes;
    const open = openRoutesIn(
      scene.routes,
      state,
      f.left,
      f.top,
      f.left + km,
      f.top + km,
      marginKm,
    );
    if (open.length > 0) {
      const coloured = (id: number): boolean =>
        trade && (only === undefined || comesUnder(colouring, id, only));
      // What has its colour lies on top of what has none.
      if (only !== undefined) open.sort((p, q) => +coloured(p) - +coloured(q) || p - q);
      const widthOf = (id: number): number =>
        routeWidth(scene.routes, routes[id]!.volume, state.year) *
        (coloured(id) ? TRADE_ROUTE_WIDTH_SCALE : 1);
      const strokeRoute = (id: number): void => {
        for (const piece of scene.routes.lines[id]!.pieces) {
          for (const run of runsOf(piece, f, margin)) {
            const pts = runPixels(piece, run, f, 0.6);
            if (pts.length < 4) continue;
            ctx.beginPath();
            addLine(ctx, pts);
            ctx.lineDashOffset = run.arc;
            ctx.stroke();
            drew = true;
          }
        }
      };
      if (wash !== null) {
        ctx.strokeStyle = PAPER;
        ctx.globalAlpha = ROUTE_CASING_ALPHA;
        for (const id of open) {
          if (scene.routes.lines[id]!.sea) continue;
          ctx.lineWidth = (widthOf(id) + 2 * ROUTE_CASING_SIDE) * dpr;
          strokeRoute(id);
        }
      }
      for (const id of open) {
        ctx.strokeStyle = coloured(id) ? colouring.colourOf(id) : INK;
        ctx.globalAlpha = coloured(id)
          ? TRADE_ROUTE_ALPHA
          : trade
            ? OTHER_ROUTE_ALPHA
            : ROUTE_ALPHA;
        ctx.lineWidth = widthOf(id) * dpr;
        ctx.setLineDash(scene.routes.lines[id]!.sea ? SEA_ROUTE_DASH.map((d) => d * dpr) : []);
        strokeRoute(id);
      }
      ctx.setLineDash([]);
      ctx.lineDashOffset = 0;
      ctx.globalAlpha = 1;
    }
  }

  // Volcanoes, from the second level, under all that people built.
  for (const c of key.z >= VOLCANO_LEVEL ? world.geography.volcanoes : []) {
    const x = (scene.spotXY[2 * c]! - f.left) * f.scale;
    const y = (scene.spotXY[2 * c + 1]! - f.top) * f.scale;
    if (x < -margin || x > TILE_SIZE + margin || y < -margin || y > TILE_SIZE + margin) continue;
    drawVolcano(ctx, x, y, dpr);
    drew = true;
  }

  // Landmarks, from the third level, under the settlement symbols.
  for (const l of landmarksFor(scene, world, state, key.z, f.scale, dpr)) {
    const x = (l.x - f.left) * f.scale;
    const y = (l.y - f.top) * f.scale;
    if (x < -margin || x > TILE_SIZE + margin || y < -margin || y > TILE_SIZE + margin) continue;
    drawLandmark(ctx, l, x, y, dpr, wash !== null);
    drew = true;
  }

  // Settlement symbols.
  const lo = -margin;
  const hi = TILE_SIZE + margin;
  for (const s of symbolsFor(scene, world, state, key.z, f.scale, dpr)) {
    const x = (s.x - f.left) * f.scale;
    const y = (s.y - f.top) * f.scale;
    if (x < lo || x > hi || y < lo || y > hi) continue;
    drawSymbol(ctx, s, x, y, dpr, wash !== null);
    drew = true;
  }
  ctx.restore();
  return drew;
}
