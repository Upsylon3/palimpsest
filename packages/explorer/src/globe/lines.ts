import {
  kmApart,
  meshFromData,
  placeOf,
  seaPorts,
  walkBetween,
  type Place,
  type River,
  type World,
} from "@palimpsest/core";

/** So many numbers stand for a point of a line. */
export const POINT_NUMBERS = 6;

/** What is drawn on a globe as lines: its rivers, and the ways of its trade. */
export interface GlobeLines {
  /**
   * The points, one line after the other: where each lies on the unit sphere, how far along its
   * line it is, radians, the number of the line, and one number more. The rivers come first, with
   * numbers below 0, those before the others that show from farther away, and the last number says
   * how wide they are, from 0 to 1. A way has the number of its route, and 1 for the last where it
   * goes by ship.
   */
  points: Float32Array;
  /** How many points there are up to the end of each river. */
  riverEnds: Uint32Array;
  /** The most that any route ever carried, for the widths of the ways. */
  maxVolume: number;
}

/** This share of all rivers is ever shown on a globe: all of them down to `NEAR_KM_PER_PX`, */
const RIVERS_SHOWN = 0.25;
const NEAR_KM_PER_PX = 1.2;
/** and each time it is twice as far away this many of them, as with the levels of a map's tiles. */
const RIVERS_KEPT = 0.72;
/** A river is held against those that end so near to its own end, km: every land shows its largest. */
const RIVERS_AROUND_KM = 1000;

/** A corner of a way is rounded from so far before it, km, and at most from a third of the way. */
const TURN_KM = 25;
const TURN_PARTS = 4;
/** A longer piece of a line is bent with the ground. */
const BEND_KM = 150;
/** A ship looks out for land so many times in a cell, and leaves out so many times by a port. */
const LOOKS = 4;
const LOOKS_BY_PORT = 6;

/** How many points of the rivers a globe shows from so far away: fewer rivers from farther. */
export function riverPoints({ riverEnds }: GlobeLines, kmPerPx: number): number {
  const farther = Math.max(0, Math.log2(kmPerPx / NEAR_KM_PER_PX));
  return riverEnds[Math.ceil(riverEnds.length * RIVERS_KEPT ** farther) - 1] ?? 0;
}

/** A point with one number more, on the unit sphere. */
type Spot = Place & { more: number };

/** On the straight line from `a` to `b`, and back on the ground of the unit sphere. */
function between(a: Spot, b: Spot, t: number): Spot {
  const [x, y, z] = [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t];
  const k = 1 / Math.sqrt(x * x + y * y + z * z);
  return { x: x * k, y: y * k, z: z * k, more: a.more + (b.more - a.more) * t };
}
const apart = (a: Place, b: Place): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** The lines of a planet's globe. */
export function globeLines(world: World): GlobeLines {
  const { geography, provinces, society } = world;
  const mesh = meshFromData(geography.mesh);
  if (mesh.kind !== "round") throw new TypeError("a flat map has no globe");
  const { radius, area } = mesh;
  const { discharge, downhill, rivers } = geography.hydrology;
  const spotOf = (cell: number, more: number): Spot => {
    const { x, y, z } = placeOf(mesh, cell);
    return { x: x / radius, y: y / radius, z: z / radius, more };
  };

  const points: number[] = [];
  /** Writes a line down, or goes on with the one before from the place where it ends. */
  const write = (id: number, spots: readonly Spot[], from = 0): number => {
    let along = from;
    spots.forEach((spot, i) => {
      if (i > 0) along += apart(spots[i - 1]!, spot);
      points.push(spot.x, spot.y, spot.z, along, id, spot.more);
    });
    return along;
  };

  // Rivers, their corners cut.
  const fullest = rivers.reduce((most, { cells }) => {
    return cells.reduce((m, c) => Math.max(m, discharge[c]!), most);
  }, 1);
  const largest = byRank(
    rivers,
    rivers.map(({ cells }) => spotOf(cells.at(-1)!, 0)),
    RIVERS_AROUND_KM / radius,
  );
  const riverEnds = largest
    .slice(0, Math.ceil(RIVERS_SHOWN * largest.length))
    .map(({ cells, endsIn }, i) => {
      const course = Array.from(cells, (c) => spotOf(c, Math.sqrt(discharge[c]! / fullest)));
      const last = cells.at(-1)!;
      const mouth = downhill[last]!;
      if ((endsIn === "sea" || endsIn === "lake") && mouth >= 0) {
        // The shore parts the two cells by their size.
        const [own, next] = [Math.sqrt(area[last]!), Math.sqrt(area[mouth]!)];
        const end = course.at(-1)!;
        course.push(between(end, { ...spotOf(mouth, 0), more: end.more }, own / (own + next)));
      }
      const line = [course[0]!];
      for (let k = 1; k < course.length - 1; k++) {
        line.push(
          between(course[k - 1]!, course[k]!, 0.75),
          between(course[k]!, course[k + 1]!, 0.25),
        );
      }
      if (course.length > 1) line.push(course.at(-1)!);
      write(-1 - i, line);
      return points.length / POINT_NUMBERS;
    });

  // Ways, from market to market through the provinces between.
  const { adjacency, adjacencyStart, provinces: all } = provinces;
  const isBeside = (p: number, q: number): boolean =>
    adjacency.subarray(adjacencyStart[p], adjacencyStart[p + 1]).includes(q);
  const { port } = seaPorts(world);
  const pilot = createPilot(world);
  const { settlements, routes } = society.history;
  for (const route of routes) {
    const [from, to] = [settlements[route.from]!, settlements[route.to]!];
    /** The cells that a stretch goes by. A new one begins where the last one ends. */
    const stretches = [{ isShip: false, cells: [from.cell] }];
    const go = (isShip: boolean, cells: readonly number[]): void => {
      let last = stretches.at(-1)!;
      if (last.isShip !== isShip) stretches.push((last = { isShip, cells: [last.cells.at(-1)!] }));
      for (const cell of cells) if (cell !== last.cells.at(-1)) last.cells.push(cell);
    };
    let stops: readonly number[] = route.provinces;
    const ports = stops.map((p) => port[p]!);
    // A town by the sea is its own port.
    if (pilot.isAtSea(from.cell)) ports[0] = from.cell;
    if (pilot.isAtSea(to.cell)) ports[ports.length - 1] = to.cell;
    // Goods that go mostly by sea stay on board from the first port to the last.
    let aboard = 0;
    if (route.mode === "sea") {
      const isPort = ports.map((cell) => cell >= 0);
      const [first, last] = [isPort.indexOf(true), isPort.lastIndexOf(true)];
      if (first < last && pilot.way(ports[first]!, ports[last]!) !== null) {
        stops = [...stops.slice(0, first + 1), ...stops.slice(last)];
        ports.splice(first + 1, last - first - 1);
        aboard = first + 1;
      }
    }
    for (let i = 1; i < stops.length; i++) {
      const isByLand = i !== aboard && isBeside(stops[i - 1]!, stops[i]!);
      const voyage = isByLand ? null : pilot.way(ports[i - 1]!, ports[i]!);
      if (voyage !== null) {
        go(false, [voyage[0]!]);
        go(true, voyage);
      } else if (i < stops.length - 1) go(false, [all[stops[i]!]!.seat]);
    }
    go(false, [to.cell]);
    let along = 0;
    for (const { isShip, cells } of stretches) {
      const spots = cells.map((cell) => spotOf(cell, isShip ? 1 : 0));
      if (spots.length > 1) along = write(route.id, bent(rounded(spots, radius), radius), along);
    }
  }
  const maxVolume = routes.reduce((most, r) => r.volume.reduce((m, v) => Math.max(m, v), most), 0);
  return { points: Float32Array.from(points), riverEnds: Uint32Array.from(riverEnds), maxVolume };
}

/**
 * The rivers in the order in which they show from ever nearer: by how many larger ones end within
 * `reach` (radians) of their own end. None comes before the river that it joins.
 */
function byRank(rivers: readonly River[], ends: readonly Place[], reach: number): River[] {
  const bySize = [...rivers].sort((a, b) => b.dischargeAtEnd - a.dischargeAtEnd || a.id - b.id);
  const rank = new Uint32Array(rivers.length);
  bySize.forEach(({ id }, k) => {
    const { x, y, z } = ends[id]!;
    for (let i = 0; i < k; i++) {
      const end = ends[bySize[i]!.id]!;
      if (x * end.x + y * end.y + z * end.z > 1 - (reach * reach) / 2) rank[id]!++;
    }
  });
  // A river has a lower number than those that join it.
  for (const { id, joins } of rivers) if (joins >= 0) rank[id] = Math.max(rank[id]!, rank[joins]!);
  return bySize.sort((a, b) => rank[a.id]! - rank[b.id]!);
}

/** A line whose corners are round. */
function rounded(spots: readonly Spot[], radius: number): Spot[] {
  const out = [spots[0]!];
  for (let i = 1; i < spots.length - 1; i++) {
    const [before, corner, after] = [spots[i - 1]!, spots[i]!, spots[i + 1]!];
    const cut = (far: number): number => Math.min(1 / 3, TURN_KM / radius / Math.max(far, 1e-9));
    const start = between(corner, before, cut(apart(corner, before)));
    const end = between(corner, after, cut(apart(corner, after)));
    for (let k = 0; k <= TURN_PARTS; k++) {
      const t = k / TURN_PARTS;
      out.push(between(between(start, corner, t), between(corner, end, t), t));
    }
  }
  if (spots.length > 1) out.push(spots.at(-1)!);
  return out;
}

/** A line with points so close to each other that it follows the ground. */
function bent(spots: readonly Spot[], radius: number): Spot[] {
  const out = [spots[0]!];
  for (let i = 1; i < spots.length; i++) {
    const [a, b] = [spots[i - 1]!, spots[i]!];
    const parts = Math.ceil((apart(a, b) * radius) / BEND_KM);
    for (let k = 1; k < parts; k++) out.push(between(a, b, k / parts));
    out.push(b);
  }
  return out;
}

/** Finds the ways of ships. */
interface Pilot {
  /** Whether a cell of the land lies by the sea. */
  isAtSea(cell: number): boolean;
  /**
   * The way from one port to another, as the cells where it turns: straight, or round the land and
   * the islands that lie between. Null where one of the two is no port or no water joins them.
   */
  way(from: number, to: number): readonly number[] | null;
}

function createPilot({ geography }: World): Pilot {
  const mesh = meshFromData(geography.mesh);
  const { isLand, waterBodies, waterBodyOf } = geography;
  const { neighborStart, neighborList } = mesh;
  const known = new Map<number, number[] | null>();

  /** The seas that a cell lies by. The oceans hang together and count as one. */
  const seasAt = (cell: number): number[] =>
    Array.from(neighborList.subarray(neighborStart[cell], neighborStart[cell + 1]), (next) => {
      const { id, kind } = waterBodies[waterBodyOf[next]!] ?? { id: -1, kind: "lake" };
      return kind === "lake" ? -1 : kind === "ocean" ? waterBodies.length : id;
    }).filter((sea) => sea >= 0);

  /** Whether the straight way between two cells runs over water, but for the land beside a port. */
  const isOpen = (a: number, b: number): boolean => {
    let open = true;
    const step = Math.sqrt(Math.min(mesh.area[a]!, mesh.area[b]!)) / LOOKS;
    const long = kmApart(mesh, a, b);
    let gone = step / 2;
    walkBetween(mesh, a, b, step, (cell) => {
      gone += step;
      const isPort =
        (isLand[a] === 1 && gone < LOOKS_BY_PORT * step) ||
        (isLand[b] === 1 && gone > long - LOOKS_BY_PORT * step);
      return (open = isPort || isLand[cell] !== 1);
    });
    return open;
  };
  /** The shortest way over water. Cells wait in line by how long a way through them is at least. */
  const round = (from: number, to: number): number[] | null => {
    const straight = kmApart(mesh, from, to);
    const far = new Map([[from, 0]]);
    const before = new Map<number, number>();
    const done = new Set<number>();
    const waiting: number[][] = [[from]];
    for (let more = 0; more < waiting.length; more++) {
      for (const cell of waiting[more] ?? []) {
        if (cell === to) {
          const way = [to];
          while (way[0] !== from) way.unshift(before.get(way[0]!)!);
          return way;
        }
        if (done.has(cell)) continue;
        done.add(cell);
        for (let k = neighborStart[cell]!; k < neighborStart[cell + 1]!; k++) {
          const next = neighborList[k]!;
          if (isLand[next] === 1 && next !== to) continue;
          const there = far.get(cell)! + kmApart(mesh, cell, next);
          if (there >= (far.get(next) ?? Infinity)) continue;
          far.set(next, there);
          before.set(next, cell);
          const least = Math.floor(there + kmApart(mesh, next, to) - straight);
          (waiting[Math.max(more, least)] ??= []).push(next);
        }
      }
    }
    return null;
  };
  /** Only the cells where a way must turn: from each on to the last in sight, found by halves. */
  const taut = (way: readonly number[]): number[] => {
    const out = [way[0]!];
    for (let at = 0; at < way.length - 1;) {
      let [near, far] = [at + 1, way.length];
      for (let next = far - 1; near < next; next = (near + far) >> 1) {
        if (isOpen(way[at]!, way[next]!)) near = next;
        else far = next;
      }
      at = near;
      out.push(way[at]!);
    }
    return out;
  };
  const find = (a: number, b: number): number[] | null => {
    const seas = seasAt(b);
    if (!seasAt(a).some((sea) => seas.includes(sea))) return null;
    if (isOpen(a, b)) return [a, b];
    const way = round(a, b);
    return way && taut(way);
  };
  return {
    isAtSea: (cell) => seasAt(cell).length > 0,
    way(from, to) {
      if (from < 0 || to < 0) return null;
      const [a, b] = [Math.min(from, to), Math.max(from, to)];
      const key = a * isLand.length + b;
      let way = known.get(key);
      if (way === undefined) known.set(key, (way = find(a, b)));
      return way === null || a === from ? way : [...way].reverse();
    },
  };
}
