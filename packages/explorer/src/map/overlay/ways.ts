import { cellKm, meshFromData, type FlatMesh, type FlatWorld } from "@palimpsest/core";

/**
 * What a road costs: to cross a cell on foot or on a ship, and to load and unload the ship, in km
 * of road, as the core reckons that (`PATH.harbour`). So a road goes round a bay, unless a ship
 * saves much of the way.
 */
const COST = { foot: 2, ship: 3, loadingKm: 60 };
/**
 * Where a sheet has cut land off, its rim is sea, out of sight. A ship takes that way only where
 * the waters of the sheet join nowhere else: a step costs so many times as much there.
 */
const BY_THE_RIM = 10;
/** The most that a way gets on by each step, in cells: the fastest stretch of ten makes 1.36. */
const FASTEST = 1.5;
/**
 * How far a way is looked for where the straight one is barred: first at this many times the least
 * that it can cost, then ever wider, and past this cost everywhere.
 */
const FIRST_LOOK = 2;
const WIDER_LOOK = 1.6;
const MOST_COST = 1 << 16;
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
  private readonly mesh: FlatMesh;
  /** The size of a cell, km. */
  private readonly size: number;
  /** Per cell, 1 for a sea or a lake, which no province has, and 1 beside the shore of either. */
  private readonly isWater: Uint8Array;
  private readonly isShore: Uint8Array;
  /**
   * Per cell, what a step into it costs a road, and a ship, which neither land nor lake lets in
   * (0): more far out at sea on a sheet, where cells are larger.
   */
  private readonly toCross: Uint8Array;
  private readonly toSail: Uint8Array;
  /** The search that last came to a cell, what it cost to come there, and from where. */
  private readonly seen: Int32Array;
  private readonly cost: Int32Array;
  private readonly before: Int32Array;
  private search = 0;
  /** Per cell that lets a ship in, which of the waters that hang together it is in, from 1 on. */
  private waters: Int32Array | undefined;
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
    this.size = cellKm(mesh);
    const isWater = (this.isWater = new Uint8Array(n));
    const isShore = (this.isShore = new Uint8Array(n));
    const toCross = (this.toCross = new Uint8Array(n));
    const toSail = (this.toSail = new Uint8Array(n));
    for (let cell = 0; cell < n; cell++) {
      const across = Math.max(1, Math.round(Math.sqrt(mesh.area[cell]!) / this.size));
      isWater[cell] = world.provinces.provinceOf[cell]! < 0 ? 1 : 0;
      toCross[cell] = across * (isWater[cell] === 1 ? COST.ship : COST.foot);
      if (this.isSea(cell)) toSail[cell] = across;
      else if (isWater[cell] === 1 && this.g.waterBodyOf[cell]! < 0)
        toSail[cell] = across * BY_THE_RIM;
    }
    const { neighborStart, neighborList } = mesh;
    for (let cell = 0; cell < n; cell++)
      for (let k = neighborStart[cell]!; k < neighborStart[cell + 1]!; k++)
        if (isWater[neighborList[k]!] !== isWater[cell]) isShore[cell] = 1;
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
   * What it costs to go from one cell to another as straight as can be; `Infinity` where that ends
   * in ground that cannot be entered.
   */
  private straight(from: number, to: number, toEnter: Uint8Array, loading: number): number {
    const { isWater } = this;
    const { x, y, neighborStart, neighborList } = this.g.mesh;
    let sum = 0;
    let nearest = Infinity;
    for (let cell = from; cell !== to;) {
      let best = -1;
      for (let k = neighborStart[cell]!; k < neighborStart[cell + 1]!; k++) {
        const next = neighborList[k]!;
        const km2 = (x[next]! - x[to]!) ** 2 + (y[next]! - y[to]!) ** 2;
        if (km2 < nearest) [best, nearest] = [next, km2];
      }
      if (best < 0 || toEnter[best] === 0) return Infinity;
      sum += toEnter[best]! + (isWater[best]! > isWater[cell]! ? loading : 0);
      cell = best;
    }
    return sum;
  }

  /**
   * The cheapest way from one cell to another, as its cells; null when there is none for a cost of
   * `most`. A step into a cell costs `toEnter`, or cannot be made where that is 0, and a step from
   * the land on to the water costs `loading` more. A way gets on at most `pace` km for a cost of 1,
   * and once a cell more than that, so cells from which the rest would cost too much are left out.
   */
  private cells(
    from: number,
    to: number,
    toEnter: Uint8Array,
    loading: number,
    pace: number,
    most: number,
  ): number[] | null {
    const { seen, cost, before, isWater } = this;
    const { x, y, neighborStart, neighborList } = this.g.mesh;
    const [fromX, fromY] = [x[from]!, y[from]!];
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
        for (let k = neighborStart[cell]!; k < neighborStart[cell + 1]!; k++) {
          const next = neighborList[k]!;
          if (toEnter[next] === 0) continue;
          const total = sum + toEnter[next]! + (isWater[next]! > isWater[cell]! ? loading : 0);
          if (seen[next] === search && total >= cost[next]!) continue;
          const left = (most - total) * pace + this.size;
          const [dx, dy] = [x[next]! - fromX, y[next]! - fromY];
          if (left < 0 || dx * dx + dy * dy > left * left) continue;
          seen[next] = search;
          cost[next] = total;
          before[next] = cell;
          (reached[total] ??= []).push(next);
        }
      }
      reached[sum] = undefined;
    }
    return null;
  }

  /** The cheapest way from one cell to another, looked for ever farther from the straight one. */
  private cheapest(
    from: number,
    to: number,
    toEnter: Uint8Array,
    loading: number,
    pace: number,
  ): number[] | null {
    const { x, y } = this.g.mesh;
    const straight = this.straight(to, from, toEnter, loading);
    const km = Math.sqrt((x[from]! - x[to]!) ** 2 + (y[from]! - y[to]!) ** 2);
    let most = straight < Infinity ? straight : (FIRST_LOOK * km) / pace + loading;
    for (; most < MOST_COST; most *= WIDER_LOOK) {
      const cells = this.cells(from, to, toEnter, loading, pace, most);
      if (cells !== null) return cells;
    }
    return this.cells(from, to, toEnter, loading, pace, Infinity);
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

  /** Whether a cell is one of the sea: not of a lake, nor of land that the rim of a sheet cuts off. */
  isSea(cell: number): boolean {
    const kind = this.g.waterBodies[this.g.waterBodyOf[cell]!]?.kind;
    return kind !== undefined && kind !== "lake";
  }

  private findWaters(): Int32Array {
    const { toSail } = this;
    const waters = new Int32Array(toSail.length);
    let count = 0;
    for (let first = 0; first < waters.length; first++) {
      if (waters[first] !== 0 || toSail[first] === 0) continue;
      waters[first] = ++count;
      const cells = [first];
      for (const cell of cells) {
        for (const next of this.around(cell)) {
          if (waters[next] !== 0 || toSail[next] === 0) continue;
          waters[next] = count;
          cells.push(next);
        }
      }
    }
    return waters;
  }

  /** The way of a ship from one sea cell to another; null when no water joins them. */
  bySea(from: number, to: number): number[] | null {
    this.waters ??= this.findWaters();
    if (this.waters[from] !== this.waters[to]) return null;
    return this.taut(this.cheapest(from, to, this.toSail, 0, FASTEST * this.size)!, true);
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
      : this.cheapest(from, to, this.toCross, loading, (FASTEST * this.size) / COST.foot)!;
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
      if (this.isSea(c)) return c;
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
