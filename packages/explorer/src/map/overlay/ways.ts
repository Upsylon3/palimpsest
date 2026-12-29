import { meshFromData, type FlatWorld } from "@palimpsest/core";

/**
 * What a road costs: to cross a cell on foot or on a ship, and to load and unload the ship, in km
 * of road, as the core reckons that (`PATH.harbour`). So a road goes round a bay, unless a ship
 * saves much of the way.
 */
const COST = { foot: 2, ship: 3, loadingKm: 60 };
/** How far off the straight line a ship is looked for first: this many times as long, and so many km. */
const DETOUR = 1.5;
const DETOUR_KM = 150;
/** How far a line keeps from the shore, as a share of the size of a cell. */
const OFF_SHORE = 0.3;
/** The parts of a rounded corner. */
const CORNER_PARTS = 8;

/** A part of a way, by road or by ship, as the points where it turns, x, y in km. */
export interface Stretch {
  isShip: boolean;
  line: readonly number[];
}

function lengthOf(line: readonly number[]): number {
  let km = 0;
  for (let i = 2; i < line.length; i += 2)
    km += Math.hypot(line[i]! - line[i - 2]!, line[i + 1]! - line[i - 1]!);
  return km;
}

/** Finds ways over the cells of a world, with one set of working arrays for them all. */
export class Ways {
  private readonly g: FlatWorld["geography"];
  private readonly mesh: ReturnType<typeof meshFromData>;
  /** The size of a cell, km. */
  private readonly size: number;
  /** Per cell, 1 for a sea or a lake, which no province has, and 1 beside the shore of either. */
  private readonly isWater: Uint8Array;
  private readonly isShore: Uint8Array;
  /** The search that last came to a cell, what it cost to come there, and from where. */
  private readonly seen: Int32Array;
  private readonly cost: Int32Array;
  private readonly before: Int32Array;
  private search = 0;
  private readonly roads = new Map<number, readonly Stretch[]>();

  constructor(
    world: Pick<FlatWorld, "geography" | "provinces">,
    /** Where what each cell holds stands on the map, x and y in km (`placeSpots`). */
    private readonly spotXY: Float32Array,
  ) {
    this.g = world.geography;
    const { mesh } = this.g;
    this.mesh = meshFromData(mesh);
    const n = mesh.x.length;
    this.size = Math.sqrt((mesh.width * mesh.height) / n);
    this.isWater = Uint8Array.from(world.provinces.provinceOf, (p) => (p < 0 ? 1 : 0));
    this.isShore = Uint8Array.from(this.isWater, (own, cell) =>
      this.around(cell).some((next) => this.isWater[next] !== own) ? 1 : 0,
    );
    [this.seen, this.cost, this.before] = [new Int32Array(n), new Int32Array(n), new Int32Array(n)];
  }

  private around(cell: number): Int32Array {
    const { neighborStart, neighborList } = this.g.mesh;
    return neighborList.subarray(neighborStart[cell], neighborStart[cell + 1]);
  }

  private spot(cell: number): [number, number] {
    return [this.spotXY[2 * cell]!, this.spotXY[2 * cell + 1]!];
  }

  /**
   * The cheapest way from one cell to another, as its cells; null when there is none. A step from
   * a cell to its neighbour costs a whole number, or `Infinity` where there is no way.
   */
  private cells(
    from: number,
    to: number,
    stepCost: (cell: number, next: number) => number,
  ): number[] | null {
    const { seen, cost, before } = this;
    const search = ++this.search;
    [seen[to], cost[to]] = [search, 0];
    // The cells that can be reached at each cost, the least first.
    const reached: (number[] | undefined)[] = [[to]];
    for (let sum = 0; sum < reached.length; sum++) {
      for (const cell of reached[sum] ?? []) {
        if (cost[cell] !== sum) continue;
        if (cell === from) {
          const way = [from];
          while (way.at(-1) !== to) way.push(before[way.at(-1)!]!);
          return way;
        }
        for (const next of this.around(cell)) {
          const total = sum + stepCost(cell, next);
          if (total >= (seen[next] === search ? cost[next]! : Infinity)) continue;
          [seen[next], cost[next], before[next]] = [search, total, cell];
          (reached[total] ??= []).push(next);
        }
      }
      reached[sum] = undefined;
    }
    return null;
  }

  /** Whether a road or a ship may pass a point: on its own ground, and a little off the shore. */
  private isOpenAt(x: number, y: number, isShip: boolean): boolean {
    const { mesh } = this.g;
    const cell = this.mesh.cellAt(x, y);
    const own = isShip ? 1 : 0;
    if (this.isWater[cell] !== own) return false;
    if (this.isShore[cell] !== 1) return true;
    const [cx, cy] = [mesh.x[cell]!, mesh.y[cell]!];
    return this.around(cell).every((next) => {
      if (this.isWater[next] === own) return true;
      // How far the point is from the border of the two cells, midway between their middles.
      const [dx, dy] = [mesh.x[next]! - cx, mesh.y[next]! - cy];
      const apart = Math.sqrt(dx * dx + dy * dy);
      return apart / 2 - ((x - cx) * dx + (y - cy) * dy) / apart >= OFF_SHORE * this.size;
    });
  }

  private isClear(a: number, b: number, isShip: boolean): boolean {
    const [ax, ay] = this.spot(a);
    const [bx, by] = this.spot(b);
    const n = Math.ceil(Math.hypot(bx - ax, by - ay) / (this.size / 2));
    for (let i = 1; i < n; i++)
      if (!this.isOpenAt(ax + ((bx - ax) * i) / n, ay + ((by - ay) * i) / n, isShip)) return false;
    return true;
  }

  /** A way from cell to cell, pulled taut round what it goes round: the points where it turns. */
  private taut(cells: readonly number[], isShip: boolean): number[] {
    const line: number[] = this.spot(cells[0]!);
    const last = cells.length - 1;
    for (let at = 0; at < last;) {
      // The farthest cell in sight, by halves.
      let near = at + 1;
      let far = last;
      if (this.isClear(cells[at]!, cells[far]!, isShip)) near = far;
      while (far - near > 1) {
        const mid = (near + far) >> 1;
        if (this.isClear(cells[at]!, cells[mid]!, isShip)) near = mid;
        else far = mid;
      }
      at = near;
      line.push(...this.spot(cells[at]!));
    }
    return line;
  }

  /** The way of a ship from one sea cell to another; null when no water joins them. */
  bySea(from: number, to: number): number[] | null {
    const { mesh, isLand, waterBodyOf } = this.g;
    const { x, y } = mesh;
    if (waterBodyOf[from] !== waterBodyOf[to]) return null;
    const km = (a: number, b: number): number =>
      Math.sqrt((x[a]! - x[b]!) ** 2 + (y[a]! - y[b]!) ** 2);
    const most = DETOUR * km(from, to) + DETOUR_KM;
    const sail = (_: number, next: number): number => (isLand[next] === 1 ? Infinity : 1);
    const sailNear = (cell: number, next: number): number =>
      km(next, from) + km(next, to) < most ? sail(cell, next) : Infinity;
    const cells = this.cells(from, to, sailNear) ?? this.cells(from, to, sail);
    return cells === null ? null : this.taut(cells, true);
  }

  /**
   * The way of a road from one land cell to another: over land, but by ship where no land joins
   * the two, or where the way round is much longer.
   */
  byRoad(from: number, to: number): readonly Stretch[] {
    const key = from * this.isWater.length + to;
    let way = this.roads.get(key);
    if (way === undefined) this.roads.set(key, (way = this.findRoad(from, to)));
    return way;
  }

  /** How long the way of a road is, km. */
  roadKm(from: number, to: number): number {
    return this.byRoad(from, to).reduce((sum, { line }) => sum + lengthOf(line), 0);
  }

  private findRoad(from: number, to: number): Stretch[] {
    const { isWater } = this;
    const loading = Math.round((COST.foot * COST.loadingKm) / this.size);
    const cells = this.isClear(from, to, false)
      ? [from, to]
      : this.cells(from, to, (cell, next) =>
          isWater[next] === 0 ? COST.foot : COST.ship + (isWater[cell] === 0 ? loading : 0),
        )!;
    const out: Stretch[] = [];
    for (let start = 0, end = 1; start < cells.length; start = end++) {
      const own = isWater[cells[start]!];
      while (end < cells.length && isWater[cells[end]!] === own) end++;
      const line = this.taut(cells.slice(start, end), own === 1);
      if (start > 0) line.unshift(...this.quay(cells[start]!, cells[start - 1]!));
      if (end < cells.length) line.push(...this.quay(cells[end - 1]!, cells[end]!));
      out.push({ isShip: own === 1, line });
    }
    return out;
  }

  /**
   * What the line of a road or a ship that ends in `cell` still lacks to where it meets the other,
   * that ends in `next`: at the port, or else on the shore, midway between the two cells.
   */
  private quay(cell: number, next: number): [number, number] | [] {
    const { mesh } = this.g;
    const land = this.isWater[cell] === 1 ? next : cell;
    const [x, y] = this.spot(land);
    if (x !== mesh.x[land] || y !== mesh.y[land]) return land === cell ? [] : [x, y];
    return [(mesh.x[cell]! + mesh.x[next]!) / 2, (mesh.y[cell]! + mesh.y[next]!) / 2];
  }

  /** The sea cell nearest to a cell; -1 when there is no sea. */
  offShore(cell: number): number {
    const near = new Set([cell]);
    for (const c of near) {
      if (this.g.isLand[c] !== 1) return c;
      for (const next of this.around(c)) near.add(next);
    }
    return -1;
  }

  /** A line with its corners rounded, each as widely as the ground beside it allows. */
  rounded({ isShip, line }: Stretch): number[] {
    const out = [line[0]!, line[1]!];
    for (let i = 2; i < line.length - 2; i += 2) {
      const [x, y] = [line[i]!, line[i + 1]!];
      const [inX, inY] = [line[i - 2]! - x, line[i - 1]! - y];
      const [onX, onY] = [line[i + 2]! - x, line[i + 3]! - y];
      const longer = Math.max(Math.hypot(inX, inY), Math.hypot(onX, onY));
      let corner = [x, y];
      for (let share = 0.5; share * longer > this.size / 8; share /= 2) {
        const curve = Array.from({ length: CORNER_PARTS + 1 }, (_, k) => {
          const t = k / CORNER_PARTS;
          const [a, b] = [share * (1 - t) ** 2, share * t ** 2];
          return [x + a * inX + b * onX, y + a * inY + b * onY] as const;
        });
        if (!curve.every((p) => this.isOpenAt(...p, isShip))) continue;
        corner = curve.flat();
        break;
      }
      // Two wide corners meet in the middle between them, in one point.
      const [endX, endY] = [out.at(-2)!, out.at(-1)!];
      const isShared = Math.hypot(corner[0]! - endX, corner[1]! - endY) < 1e-6;
      out.push(...(isShared ? corner.slice(2) : corner));
    }
    out.push(line.at(-2)!, line.at(-1)!);
    return out;
  }
}
