import {
  TRADE_INTERVAL,
  isElsewhere,
  seaPorts,
  waterside,
  type FlatWorld,
  type YearState,
} from "@palimpsest/core";
import type { Ways as CutWays } from "../../globe/lines.js";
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

/** A place that a road leads through: a market, or the seat of a province. */
interface Stop {
  cell: number;
  province: number;
}

type Drawn = { isShip: boolean; line: number[] };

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
 * Every route's line, once per world. A road leads from its first market through the seats of the
 * provinces between to its last, round the bays and the lakes, or by ship over a deep one; between
 * two provinces that are no neighbours the goods go by ship from port to port. A sea route goes by
 * water all the way, from the nearest shore of a market that is no port, if one sea joins its ends.
 * On a sheet every way follows the one that the globe shows (`cut`).
 */
export function buildRouteLayer(
  world: FlatWorld,
  spotXY: Float32Array,
  riverLevel: Uint8Array,
  cut?: CutWays,
): RouteLayer {
  const h = world.society.history;
  const g = world.geography;
  const ways = new Ways(world, spotXY);
  const isWet = (cell: number): boolean => g.isLand[cell] !== 1;
  const add = (out: Drawn[], more: readonly Stretch[]): void => {
    for (const { isShip, line } of more) {
      const last = out.at(-1);
      if (last?.isShip === isShip) last.line.push(...line.slice(2));
      else out.push({ isShip, line: [...line] });
    }
  };
  /** The line of a ship from port to port, or from where it turned; null when no water joins them. */
  const voyage = (from: number, to: number, isFromShore = false): Stretch[] | null => {
    const [a, b] = [from, to].map((cell) => {
      if (ways.isSea(cell)) return { port: [], off: cell };
      const beside = waterside(g, cell, (c) => ways.isSea(c));
      const port = beside < 0 ? [] : [spotXY[2 * cell]!, spotXY[2 * cell + 1]!];
      return { port, off: beside < 0 && isFromShore ? ways.offShore(cell) : beside };
    }) as [{ port: number[]; off: number }, { port: number[]; off: number }];
    const way = a.off < 0 || b.off < 0 ? null : ways.bySea(a.off, b.off);
    return way && [{ isShip: true, line: [...a.port, ...way, ...b.port] }];
  };

  /** The way of a route by its record. */
  const wayOf = ({ from, to, mode, provinces }: (typeof h.routes)[number]): Stretch[] => {
    const [first, last] = [h.settlements[from]!, h.settlements[to]!];
    const alone = mode === "sea" ? voyage(first.cell, last.cell, true) : null;
    if (alone !== null) return alone;
    const between = provinces.filter((p) => p !== first.province && p !== last.province);
    const seat = (province: number): Stop => ({
      cell: world.provinces.provinces[province]!.seat,
      province,
    });
    return byLegs([first, ...between.map(seat), last]);
  };
  const { adjacency, adjacencyStart } = world.provinces;
  const isBeside = (p: number, q: number): boolean =>
    adjacency.subarray(adjacencyStart[p], adjacencyStart[p + 1]).includes(q);
  const { port } = seaPorts(world);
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
  const roadBy = (cells: readonly number[]): Stretch[] => {
    const out: Drawn[] = [];
    const stops = onTheWay(cells);
    for (let i = 1; i < stops.length; i++)
      if (stops[i] !== stops[i - 1]) add(out, ways.byRoad(stops[i - 1]!, stops[i]!));
    return out;
  };
  /** The way from stop to stop: by road between neighbours, else by ship from port to port. */
  const byLegs = (stops: readonly Stop[]): Stretch[] => {
    const out: Stretch[] = [];
    let onLand = [stops[0]!.cell];
    for (let i = 1; i < stops.length; i++) {
      const [last, next] = [stops[i - 1]!, stops[i]!];
      const [from, to] = [port[last.province]!, port[next.province]!];
      const isOver = !isBeside(last.province, next.province) && from >= 0 && to >= 0;
      const ship = isOver ? voyage(from, to) : null;
      if (ship !== null) {
        out.push(...roadBy([...onLand, from]), ...ship);
        onLand = [to];
      }
      onLand.push(next.cell);
    }
    out.push(...roadBy(onLand));
    return out;
  };

  /** The parts of a way that are on a sheet, from turn to turn. */
  const partsOf = ({ turns, start }: CutWays, id: number): Stretch[] => {
    const out: Drawn[][] = [[]];
    for (let i = start[id]! + 1; i < start[id + 1]!; i++) {
      const [from, to] = [turns[i - 1]!, turns[i]!];
      if (to < 0) out.push([]);
      if (from < 0 || to < 0 || from >> 1 === to >> 1) continue;
      const ship = to % 2 === 1 ? voyage(from >> 1, to >> 1) : null;
      add(out.at(-1)!, ship ?? ways.byRoad(from >> 1, to >> 1));
    }
    return out.flat();
  };

  const lines = h.routes.map((r) =>
    lineOf(ways, cut === undefined ? wayOf(r) : partsOf(cut, r.id)),
  );
  const maxVolume =
    cut?.maxVolume ??
    h.routes.reduce((most, r) => r.volume.reduce((m, v) => Math.max(m, v), most), 0);
  const canals = new Map<number, CanalLine>();
  const levelAt = (cell: number): number =>
    waterside(g, cell, isWet) >= 0
      ? 0
      : Math.min(
          ...g.hydrology.rivers.flatMap(({ id, cells }) =>
            cells.includes(cell) ? [riverLevel[id]!] : [],
          ),
        );
  for (const { id, course } of h.landmarks) {
    if (course.length === 0 || course.some((cell) => isElsewhere(g.mesh, cell))) continue;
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
export function routeWidth(
  layer: Pick<RouteLayer, "maxVolume">,
  volume: Float32Array,
  year: number,
): number {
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
