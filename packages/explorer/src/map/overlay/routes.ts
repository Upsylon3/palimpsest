import { TRADE_INTERVAL, meshFromData, type World, type YearState } from "@palimpsest/core";
import { waterside } from "./on-the-shore.js";
import { SeaWays } from "./sea-ways.js";

/** The first tile level that draws trade routes (the second level). */
export const ROUTE_LEVEL = 1;
/** A route's width, CSS px: the thinnest at no trade, the widest at the busiest route of the world. */
export const ROUTE_WIDTH_MIN = 0.75;
export const ROUTE_WIDTH_MAX = 2.5;
export const ROUTE_ALPHA = 0.7;
/** The dots of a sea route, CSS px. */
export const SEA_ROUTE_DASH: readonly number[] = [1, 3];

/**
 * A route as the map draws it: the stretches of its line, x, y km pairs, that lie where it may be
 * drawn (over land for a land or river route, over water for a sea route), and their bounds.
 */
export interface RouteLine {
  pieces: Float32Array[];
  /** minX, minY, maxX, maxY, km; all Infinity for a route with no piece. */
  bounds: Float32Array;
  sea: boolean;
}

export interface RouteLayer {
  lines: RouteLine[];
  /** The most any route carried in any decade, for the widths. */
  maxVolume: number;
}

/** Two rounds of corner cutting, the ends kept: a path through province seats becomes a curve. */
function smooth(points: number[]): number[] {
  let pts = points;
  for (let round = 0; round < 2; round++) {
    if (pts.length < 6) return pts;
    const out = [pts[0]!, pts[1]!];
    for (let i = 0; i + 3 < pts.length; i += 2) {
      const [x0, y0, x1, y1] = [pts[i]!, pts[i + 1]!, pts[i + 2]!, pts[i + 3]!];
      out.push(
        0.75 * x0 + 0.25 * x1,
        0.75 * y0 + 0.25 * y1,
        0.25 * x0 + 0.75 * x1,
        0.25 * y0 + 0.75 * y1,
      );
    }
    out.push(pts[pts.length - 2]!, pts[pts.length - 1]!);
    pts = out;
  }
  return pts;
}

/** The line resampled every `step` km or closer, its vertices kept. */
function densify(pts: readonly number[], step: number): number[] {
  const out = [pts[0]!, pts[1]!];
  for (let i = 2; i < pts.length; i += 2) {
    const [x0, y0, x1, y1] = [pts[i - 2]!, pts[i - 1]!, pts[i]!, pts[i + 1]!];
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / step));
    for (let k = 1; k <= n; k++) out.push(x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n);
  }
  return out;
}

/**
 * Every route's line, once per world: from its first market through the seats of the provinces
 * it runs through to its last, smoothed, then cut to the stretches over land. A sea route goes
 * round by water from port to port, or from the nearest shore of a market that is no port.
 */
export function buildRouteLayer(world: World, settlementXY: Float32Array): RouteLayer {
  const h = world.society.history;
  const g = world.geography;
  const mesh = meshFromData(g.mesh);
  const pm = world.provinces.provinces;
  const step = Math.max(1, Math.sqrt((g.mesh.width * g.mesh.height) / g.mesh.x.length) / 2);
  let maxVolume = 0;
  const ways = new SeaWays(g, (x, y) => mesh.cellAt(x, y), step);
  const isSea = (cell: number): boolean => ways.isSea(cell);
  const lines = h.routes.map((r): RouteLine => {
    for (const v of r.volume) maxVolume = Math.max(maxVolume, v);
    const from = h.settlements[r.from]!;
    const to = h.settlements[r.to]!;
    const sea = r.mode === "sea";
    const [start, end] = [r.from, r.to].map((id) => [
      settlementXY[2 * id]!,
      settlementXY[2 * id + 1]!,
    ]) as [number[], number[]];
    let path = start;
    let isWhole = false;
    if (sea) {
      const [a, b] = [from, to].map(({ cell }) => {
        const beside = waterside(g, cell, isSea);
        return { isPort: beside >= 0, off: beside >= 0 ? beside : ways.offShore(cell) };
      }) as [{ isPort: boolean; off: number }, { isPort: boolean; off: number }];
      const way = a.off < 0 || b.off < 0 ? null : ways.between(a.off, b.off);
      if (way !== null) {
        path = [...(a.isPort ? start : []), ...way, ...(b.isPort ? end : [])];
        isWhole = true;
      }
    }
    if (!isWhole) {
      const seats = r.provinces.filter((p) => p !== from.province && p !== to.province);
      path = [
        ...start,
        ...seats.flatMap((p) => [g.mesh.x[pm[p]!.seat]!, g.mesh.y[pm[p]!.seat]!]),
        ...end,
      ];
    }
    // Round a cape only the corner itself is cut, or the line would run over the land behind it.
    const pts = densify(smooth(isWhole ? densify(path, 2 * step) : path), step);
    const n = pts.length / 2;
    const keep = (i: number): boolean =>
      isWhole || isSea(mesh.cellAt(pts[2 * i]!, pts[2 * i + 1]!)) === sea;
    const pieces: Float32Array[] = [];
    const bounds = new Float32Array([Infinity, Infinity, -Infinity, -Infinity]);
    let run: number[] = [];
    const close = () => {
      if (run.length >= 4) {
        pieces.push(Float32Array.from(run));
        for (let i = 0; i < run.length; i += 2) {
          bounds[0] = Math.min(bounds[0]!, run[i]!);
          bounds[1] = Math.min(bounds[1]!, run[i + 1]!);
          bounds[2] = Math.max(bounds[2]!, run[i]!);
          bounds[3] = Math.max(bounds[3]!, run[i + 1]!);
        }
      }
      run = [];
    };
    for (let i = 0; i < n; i++) {
      if (keep(i)) run.push(pts[2 * i]!, pts[2 * i + 1]!);
      else close();
    }
    close();
    return { pieces, bounds, sea };
  });
  return { lines, maxVolume };
}

/** A route's width in a year, CSS px: by the square root of what it carries, against the busiest. */
export function routeWidth(layer: RouteLayer, volume: Float32Array, year: number): number {
  const v = volume[Math.floor(year / TRADE_INTERVAL)] ?? 0;
  const share = layer.maxVolume > 0 ? Math.sqrt(Math.max(0, v) / layer.maxVolume) : 0;
  return ROUTE_WIDTH_MIN + (ROUTE_WIDTH_MAX - ROUTE_WIDTH_MIN) * Math.min(1, share);
}

/** The routes open in `state`'s year whose lines come within `margin` km of the box, ascending. */
export function openRoutesIn(
  layer: RouteLayer,
  state: YearState,
  left: number,
  top: number,
  right: number,
  bottom: number,
  margin: number,
): number[] {
  const out: number[] = [];
  layer.lines.forEach((line, id) => {
    if (state.routeActive[id] !== 1 || line.pieces.length === 0) return;
    const b = line.bounds;
    if (b[2]! < left - margin || b[0]! > right + margin) return;
    if (b[3]! < top - margin || b[1]! > bottom + margin) return;
    out.push(id);
  });
  return out;
}
