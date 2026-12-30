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
  ways: Ways;
}

/** Ways of trade, as the cells where they turn. */
export interface Ways {
  /**
   * Twice the number of each cell, and one more where a ship brings the goods there. On a sheet a
   * way can have many parts, each after the first with a -1 before it.
   */
  turns: Int32Array;
  /** Where the way of each route begins in `turns`, and at last where they end. */
  start: Uint32Array;
  /** The most that any route ever carried, for the widths. */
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
/** A road does without the seat of a province that makes its way there and on this much longer. */
const OUT_OF_THE_WAY = 1.5;
/** What a road costs, km of even ground: a metre up or down, a km by ship, and to load and unload it. */
const COST = { climb: 0.03, ship: 1.5, loading: 60 };
/** A road is drawn straight where it runs so little beside the straight way, km. */
const STRAIGHT_KM = 8;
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
  const guide = createGuide(world);
  /** The stops of a road but for those far out of its way, the farthest first. */
  const onTheWay = (stops: readonly number[]): number[] => {
    const left = stops.filter((cell, i) => cell !== stops[i - 1]);
    for (let worst = -1; worst !== 0;) {
      worst = 0;
      let most = OUT_OF_THE_WAY;
      for (let i = 1; i < left.length - 1; i++) {
        const [a, stop, b] = [left[i - 1]!, left[i]!, left[i + 1]!];
        const more = (kmApart(mesh, a, stop) + kmApart(mesh, stop, b)) / kmApart(mesh, a, b);
        if (more > most) [worst, most] = [i, more];
      }
      if (worst > 0) left.splice(worst, 1);
    }
    return left;
  };
  const { settlements, routes } = society.history;
  const turns: number[] = [];
  const start = new Uint32Array(routes.length + 1);
  for (const route of routes) {
    const [from, to] = [settlements[route.from]!, settlements[route.to]!];
    const stretches: { isShip: boolean; cells: number[] }[] = [];
    const go = ({ isShip, cells }: Stretch): void => {
      const last = stretches.at(-1);
      if (last?.isShip === isShip) last.cells.push(...cells.slice(1));
      else stretches.push({ isShip, cells: [...cells] });
    };
    const goByRoad = (stops: readonly number[]): void => {
      onTheWay(stops).forEach((stop, i, left) => {
        if (i > 0) guide.byRoad(left[i - 1]!, stop).forEach(go);
      });
    };
    let stops: readonly number[] = route.provinces;
    const ports = stops.map((p) => port[p]!);
    // A town by the sea is its own port.
    if (guide.isAtSea(from.cell)) ports[0] = from.cell;
    if (guide.isAtSea(to.cell)) ports[ports.length - 1] = to.cell;
    // Goods that go mostly by sea stay on board from the first port to the last.
    let aboard = 0;
    if (route.mode === "sea") {
      const isPort = ports.map((cell) => cell >= 0);
      const [first, last] = [isPort.indexOf(true), isPort.lastIndexOf(true)];
      if (first < last && guide.bySea(ports[first]!, ports[last]!) !== null) {
        stops = [...stops.slice(0, first + 1), ...stops.slice(last)];
        ports.splice(first + 1, last - first - 1);
        aboard = first + 1;
      }
    }
    let onLand = [from.cell];
    for (let i = 1; i < stops.length; i++) {
      const isByLand = i !== aboard && isBeside(stops[i - 1]!, stops[i]!);
      const voyage = isByLand ? null : guide.bySea(ports[i - 1]!, ports[i]!);
      if (voyage !== null) {
        goByRoad([...onLand, voyage[0]!]);
        go({ isShip: true, cells: voyage });
        onLand = [voyage.at(-1)!];
      } else if (i < stops.length - 1) onLand.push(all[stops[i]!]!.seat);
    }
    goByRoad([...onLand, to.cell]);
    let along = 0;
    turns.push(2 * from.cell);
    for (const { isShip, cells } of stretches) {
      const spots = cells.map((cell) => spotOf(cell, isShip ? 1 : 0));
      along = write(route.id, bent(rounded(spots, radius), radius), along);
      for (const cell of cells.slice(1)) turns.push(2 * cell + (isShip ? 1 : 0));
    }
    start[route.id + 1] = turns.length;
  }
  const maxVolume = routes.reduce((most, r) => r.volume.reduce((m, v) => Math.max(m, v), most), 0);
  return {
    points: Float32Array.from(points),
    riverEnds: Uint32Array.from(riverEnds),
    ways: { turns: Int32Array.from(turns), start, maxVolume },
  };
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

/** A part of a way, by road or by ship, as the cells where it turns. */
interface Stretch {
  isShip: boolean;
  cells: readonly number[];
}

/** Finds ways over the cells of a planet. */
interface Guide {
  /** Whether a cell of the land lies by the sea. */
  isAtSea(cell: number): boolean;
  /**
   * The way of a ship from one port to another, as the cells where it turns: straight, or round the
   * land and the islands that lie between. Null where one of the two is no port or no water joins
   * them.
   */
  bySea(from: number, to: number): readonly number[] | null;
  /**
   * The way of a road from one cell of the land to another: where the ground is even, and round the
   * bays and the lakes, but by ship where no land joins the two, or where the way round is much
   * longer.
   */
  byRoad(from: number, to: number): readonly Stretch[];
}

function createGuide({ geography }: World): Guide {
  const mesh = meshFromData(geography.mesh);
  if (mesh.kind !== "round") throw new TypeError("a flat map has no globe");
  const { isLand, elevation, waterBodies, waterBodyOf } = geography;
  const { neighborStart, neighborList, spaceX, spaceY, spaceZ } = mesh;
  const straightKm = (a: number, b: number): number =>
    Math.sqrt(
      (spaceX[a]! - spaceX[b]!) ** 2 +
        (spaceY[a]! - spaceY[b]!) ** 2 +
        (spaceZ[a]! - spaceZ[b]!) ** 2,
    );

  /** The seas that a cell lies by. The oceans hang together and count as one. */
  const seasAt = (cell: number): number[] =>
    Array.from(neighborList.subarray(neighborStart[cell], neighborStart[cell + 1]), (next) => {
      const { id, kind } = waterBodies[waterBodyOf[next]!] ?? { id: -1, kind: "lake" };
      return kind === "lake" ? -1 : kind === "ocean" ? waterBodies.length : id;
    }).filter((sea) => sea >= 0);

  // The search that last came to a cell, or one more where it went on from there; what it cost to
  // come there, and from where.
  const seen = new Int32Array(isLand.length);
  const cost = new Float32Array(isLand.length);
  const before = new Int32Array(isLand.length);
  let search = 0;
  /**
   * The cheapest way from one cell to another, as its cells; null when there is none. `toStep` says
   * what a step of so many km costs: never less than that. Cells wait in line by how much more
   * than the straight way a way through them costs at least.
   */
  const cheapest = (
    from: number,
    to: number,
    toStep: (cell: number, next: number, km: number) => number,
  ): number[] | null => {
    const straight = straightKm(from, to);
    search += 2;
    [seen[from], cost[from]] = [search, 0];
    const waiting: (number[] | undefined)[] = [[from]];
    for (let more = 0; more < waiting.length; more++) {
      for (const cell of waiting[more] ?? []) {
        if (cell === to) {
          const way = [to];
          while (way.at(-1) !== from) way.push(before[way.at(-1)!]!);
          return way.reverse();
        }
        if (seen[cell] === search + 1) continue;
        seen[cell] = search + 1;
        for (let k = neighborStart[cell]!; k < neighborStart[cell + 1]!; k++) {
          const next = neighborList[k]!;
          if (seen[next] === search + 1) continue;
          const there = cost[cell]! + toStep(cell, next, straightKm(cell, next));
          if (there === Infinity || (seen[next] === search && there >= cost[next]!)) continue;
          seen[next] = search;
          cost[next] = there;
          before[next] = cell;
          const least = Math.floor(there + straightKm(next, to) - straight);
          (waiting[Math.max(more, least)] ??= []).push(next);
        }
      }
      waiting[more] = undefined;
    }
    return null;
  };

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
  /** Only the cells where a ship must turn: from each on to the last in sight, found by halves. */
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
  /** Only the cells of a road without which it would run beside its way. */
  const eased = (way: readonly number[]): number[] => {
    const [a, b] = [placeOf(mesh, way[0]!), placeOf(mesh, way.at(-1)!)];
    const [x, y, z] = [a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x];
    const long = Math.sqrt(x * x + y * y + z * z);
    let [turn, most] = [0, STRAIGHT_KM];
    for (let i = 1; i < way.length - 1; i++) {
      const p = placeOf(mesh, way[i]!);
      const beside = Math.abs(p.x * x + p.y * y + p.z * z) / long;
      if (beside > most) [turn, most] = [i, beside];
    }
    if (turn === 0) return [way[0]!, way.at(-1)!];
    return [...eased(way.slice(0, turn + 1)), ...eased(way.slice(turn)).slice(1)];
  };

  const findVoyage = (a: number, b: number): number[] | null => {
    const seas = seasAt(b);
    if (!seasAt(a).some((sea) => seas.includes(sea))) return null;
    if (isOpen(a, b)) return [a, b];
    const way = cheapest(a, b, (_, next, km) => (isLand[next] === 1 && next !== b ? Infinity : km));
    return way && taut(way);
  };
  const findRoad = (a: number, b: number): Stretch[] => {
    const way = cheapest(a, b, (cell, next, km) => {
      if (isLand[next] !== 1) return COST.ship * km + (isLand[cell] === 1 ? COST.loading : 0);
      if (isLand[cell] !== 1) return COST.ship * km;
      return km + COST.climb * Math.abs(elevation[next]! - elevation[cell]!);
    })!;
    const out: { isShip: boolean; cells: number[] }[] = [];
    for (let i = 1; i < way.length; i++) {
      const [last, next] = [way[i - 1]!, way[i]!];
      const isShip = isLand[last] !== 1 || isLand[next] !== 1;
      if (out.at(-1)?.isShip !== isShip) out.push({ isShip, cells: [last] });
      out.at(-1)!.cells.push(next);
    }
    return out.map(({ isShip, cells }) => ({ isShip, cells: isShip ? taut(cells) : eased(cells) }));
  };
  const voyages = new Map<number, readonly number[] | null>();
  const roads = new Map<number, readonly Stretch[]>();
  /** Both ways between two cells are the same: found once, from the cell with the lower number. */
  const known = <T>(ways: Map<number, T>, a: number, b: number, find: () => T): T => {
    const key = a * isLand.length + b;
    let way = ways.get(key);
    if (way === undefined) ways.set(key, (way = find()));
    return way;
  };
  return {
    isAtSea: (cell) => seasAt(cell).length > 0,
    bySea(from, to) {
      if (from < 0 || to < 0) return null;
      const [a, b] = [Math.min(from, to), Math.max(from, to)];
      const way = known(voyages, a, b, () => findVoyage(a, b));
      return way === null || a === from ? way : [...way].reverse();
    },
    byRoad(from, to) {
      const [a, b] = [Math.min(from, to), Math.max(from, to)];
      const way = known(roads, a, b, () => findRoad(a, b));
      if (a === from) return way;
      return way.map(({ isShip, cells }) => ({ isShip, cells: [...cells].reverse() })).reverse();
    },
  };
}
