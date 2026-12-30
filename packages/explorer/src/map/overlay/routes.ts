import {
  TRADE_INTERVAL,
  isElsewhere,
  waterside,
  type FlatWorld,
  type YearState,
} from "@palimpsest/core";
import { Ways, type Stretch } from "./ways.js";

/** The first tile level that draws trade routes (the second level). */
export const ROUTE_LEVEL = 1;
/** A route's width, CSS px: the thinnest at no trade, the widest at the busiest route of the world. */
export const ROUTE_WIDTH_MIN = 0.75;
export const ROUTE_WIDTH_MAX = 2.5;
export const ROUTE_ALPHA = 0.7;
/** A road does without the seat of a province that makes its way there and on this much longer. */
const OUT_OF_THE_WAY = 1.5;
/** A way by ship is dotted: the dots and the free space between them, CSS px. */
export const SHIP_DOT = 1;
export const SHIP_GAP = 2.25;

/** A route as the map draws it. */
export interface RouteLine {
  /** Its stretches by road and those by ship, each as x, y km pairs. */
  roads: Float32Array[];
  ships: Float32Array[];
  /** minX, minY, maxX, maxY, km. */
  bounds: Float32Array;
}

export interface RouteLayer {
  lines: RouteLine[];
  /** The most any route carried in any decade, for the widths. */
  maxVolume: number;
  /** Per canal, by its landmark: its line, from water to water. */
  canals: ReadonlyMap<number, CanalLine>;
}

export interface CanalLine {
  line: RouteLine;
  /** The first zoom level that shows both of the rivers it joins, 0 where it begins and ends by the sea. */
  level: number;
}

/** A way as the map draws it, with its corners rounded. */
function lineOf(ways: Ways, way: readonly Stretch[]): RouteLine {
  const line: RouteLine = {
    roads: [],
    ships: [],
    bounds: new Float32Array([Infinity, Infinity, -Infinity, -Infinity]),
  };
  const b = line.bounds;
  for (const stretch of way) {
    const piece = Float32Array.from(ways.rounded(stretch));
    (stretch.isShip ? line.ships : line.roads).push(piece);
    for (let i = 0; i < piece.length; i += 2) {
      b[0] = Math.min(b[0]!, piece[i]!);
      b[1] = Math.min(b[1]!, piece[i + 1]!);
      b[2] = Math.max(b[2]!, piece[i]!);
      b[3] = Math.max(b[3]!, piece[i + 1]!);
    }
  }
  return line;
}

/**
 * Every route's line, once per world. A land or river route is a road from its first market
 * through the seats of the provinces between to its last, round the bays and the lakes, or by
 * ship over a deep one. A sea route goes by water from port to port, or from the nearest shore of
 * a market that is no port. On a sheet a road has only the parts between places that are there, and
 * a way by sea that ends elsewhere has no line at all.
 */
export function buildRouteLayer(
  world: FlatWorld,
  spotXY: Float32Array,
  riverLevel: Uint8Array,
): RouteLayer {
  const h = world.society.history;
  const g = world.geography;
  const { provinces } = world.provinces;
  const ways = new Ways(world, spotXY);
  const isSea = (cell: number): boolean => g.isLand[cell] !== 1;
  const isGone = (cell: number): boolean => isElsewhere(g.mesh, cell);
  /** The line of a sea route; null when no water joins its ends. */
  const voyage = (from: number, to: number): Stretch[] | null => {
    const [a, b] = [from, to].map((cell) => {
      const beside = waterside(g, cell, isSea);
      const port = beside < 0 ? [] : [spotXY[2 * cell]!, spotXY[2 * cell + 1]!];
      return { port, off: beside < 0 ? ways.offShore(cell) : beside };
    }) as [{ port: number[]; off: number }, { port: number[]; off: number }];
    const way = a.off < 0 || b.off < 0 ? null : ways.bySea(a.off, b.off);
    return way && [{ isShip: true, line: [...a.port, ...way, ...b.port] }];
  };
  /** The stops of a road but for those far out of its way, the farthest first. */
  const onTheWay = (stops: readonly number[]): number[] => {
    const left = [...stops];
    for (let worst = -1; worst !== 0;) {
      worst = 0;
      let most = OUT_OF_THE_WAY;
      for (let i = 1; i < left.length - 1; i++) {
        const [a, stop, b] = [left[i - 1]!, left[i]!, left[i + 1]!];
        const more = (ways.roadKm(a, stop) + ways.roadKm(stop, b)) / ways.roadKm(a, b);
        if (more > most) [worst, most] = [i, more];
      }
      if (worst > 0) left.splice(worst, 1);
    }
    return left;
  };
  const road = (stops: readonly number[]): Stretch[] => {
    const out: { isShip: boolean; line: number[] }[] = [];
    for (let i = 1; i < stops.length; i++) {
      for (const { isShip, line } of ways.byRoad(stops[i - 1]!, stops[i]!)) {
        const last = out.at(-1);
        if (last?.isShip === isShip) last.line.push(...line.slice(2));
        else out.push({ isShip, line: [...line] });
      }
    }
    return out;
  };
  /** A road by those of the stops that lie on its way: on a sheet, the parts between places that are there. */
  const roadBy = (stops: readonly number[]): Stretch[] => {
    const gap = stops.findIndex(isGone);
    if (gap < 0) return road(onTheWay(stops));
    return [...road(onTheWay(stops.slice(0, gap))), ...roadBy(stops.slice(gap + 1))];
  };

  let maxVolume = 0;
  const lines = h.routes.map((r) => {
    for (const v of r.volume) maxVolume = Math.max(maxVolume, v);
    const from = h.settlements[r.from]!;
    const to = h.settlements[r.to]!;
    const between = r.provinces.filter((p) => p !== from.province && p !== to.province);
    const stops = [from.cell, ...between.map((p) => provinces[p]!.seat), to.cell];
    if (r.mode !== "sea") return lineOf(ways, roadBy(stops));
    if (isGone(from.cell) || isGone(to.cell)) return lineOf(ways, []);
    return lineOf(ways, voyage(from.cell, to.cell) ?? roadBy(stops));
  });
  const canals = new Map<number, CanalLine>();
  const levelAt = (cell: number): number =>
    waterside(g, cell, isSea) >= 0
      ? 0
      : Math.min(
          ...g.hydrology.rivers.flatMap(({ id, cells }) =>
            cells.includes(cell) ? [riverLevel[id]!] : [],
          ),
        );
  for (const { id, course } of h.landmarks) {
    if (course.length === 0 || course.some(isGone)) continue;
    const level = Math.max(levelAt(course[0]!), levelAt(course.at(-1)!));
    const line = course.flatMap((cell) => [spotXY[2 * cell]!, spotXY[2 * cell + 1]!]);
    const drawn = lineOf(ways, [{ isShip: false, line }]);
    canals.set(id, { line: drawn, level: isFinite(level) ? level : 0 });
  }
  return { lines, maxVolume, canals };
}

const treasureWays = new WeakMap<FlatWorld, Map<number, (RouteLine | null)[]>>();

/**
 * The way of a treasure to each place it lay in from the one before; null where it stayed, or
 * where one of the two is not on the map. These ways are long and only that of a picked treasure
 * is drawn, so each is looked for when it is first asked for.
 */
export function treasureWay(
  world: FlatWorld,
  spotXY: Float32Array,
  id: number,
): readonly (RouteLine | null)[] {
  let known = treasureWays.get(world);
  if (known === undefined) treasureWays.set(world, (known = new Map()));
  let lines = known.get(id);
  if (lines === undefined) {
    const { settlements, treasures } = world.society.history;
    const { mesh } = world.geography;
    const ways = new Ways(world, spotXY);
    const cells = treasures[id]!.stays.map((stay) => settlements[stay.settlement]!.cell);
    lines = cells.map((to, i) => {
      const from = cells[i - 1] ?? to;
      const isDrawn = from !== to && !isElsewhere(mesh, from) && !isElsewhere(mesh, to);
      return isDrawn ? lineOf(ways, ways.byRoad(from, to)) : null;
    });
    known.set(id, lines);
  }
  return lines;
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
    if (state.routeActive[id] !== 1) return;
    const b = line.bounds;
    if (b[2]! < left - margin || b[0]! > right + margin) return;
    if (b[3]! < top - margin || b[1]! > bottom + margin) return;
    out.push(id);
  });
  return out;
}
