import type { World } from "@palimpsest/core";

/** How far off the straight way a ship is looked for first: this many times as long, and so many km. */
const DETOUR = 1.5;
const DETOUR_KM = 150;

/** Finds ways by water over the cells of a world, with one set of working arrays for them all. */
export class SeaWays {
  private readonly seen: Int32Array;
  private readonly before: Int32Array;
  private readonly queue: Int32Array;
  private readonly shores = new Map<number, number>();
  private search = 0;

  constructor(
    private readonly g: World["geography"],
    private readonly cellAt: (x: number, y: number) => number,
    /** How closely a straight way is looked at, km. */
    private readonly step: number,
  ) {
    const n = g.mesh.x.length;
    [this.seen, this.before, this.queue] = [
      new Int32Array(n),
      new Int32Array(n),
      new Int32Array(n),
    ];
  }

  isSea(cell: number): boolean {
    return this.g.isLand[cell] !== 1;
  }

  /** Spreads from a cell over its neighbours to the first one that `ends` it; -1 when none does. */
  private spread(
    from: number,
    ends: (cell: number) => boolean,
    isOpen: (cell: number) => boolean,
  ): number {
    const { mesh } = this.g;
    const { seen, before, queue } = this;
    const search = ++this.search;
    seen[from] = search;
    queue[0] = from;
    for (let i = 0, n = 1; i < n; i++) {
      const cell = queue[i]!;
      if (ends(cell)) return cell;
      for (let k = mesh.neighborStart[cell]!; k < mesh.neighborStart[cell + 1]!; k++) {
        const next = mesh.neighborList[k]!;
        if (seen[next] === search || !isOpen(next)) continue;
        seen[next] = search;
        before[next] = cell;
        queue[n++] = next;
      }
    }
    return -1;
  }

  /** The sea cell nearest to a cell on land. */
  offShore(cell: number): number {
    const known = this.shores.get(cell);
    if (known !== undefined) return known;
    const found = this.spread(
      cell,
      (c) => this.isSea(c),
      () => true,
    );
    this.shores.set(cell, found);
    return found;
  }

  /** Whether a ship could sail straight from one cell to another. */
  private isClear(a: number, b: number): boolean {
    const { x, y } = this.g.mesh;
    const [dx, dy] = [x[b]! - x[a]!, y[b]! - y[a]!];
    const n = Math.ceil(Math.hypot(dx, dy) / this.step);
    for (let i = 1; i < n; i++)
      if (!this.isSea(this.cellAt(x[a]! + (dx * i) / n, y[a]! + (dy * i) / n))) return false;
    return true;
  }

  /**
   * The way from one sea cell to another, as the points where it turns, x, y in km: through the
   * fewest cells, pulled taut round the capes. Null when no water joins them.
   */
  between(from: number, to: number): number[] | null {
    const { x, y } = this.g.mesh;
    if (this.g.waterBodyOf[from] !== this.g.waterBodyOf[to]) return null;
    // Asked for every cell a ship may pass, and `Math.hypot` is slow.
    const km = (a: number, b: number): number =>
      Math.sqrt((x[a]! - x[b]!) ** 2 + (y[a]! - y[b]!) ** 2);
    const most = DETOUR * km(from, to) + DETOUR_KM;
    const ends = (c: number): boolean => c === from;
    if (this.spread(to, ends, (c) => this.isSea(c) && km(c, from) + km(c, to) < most) < 0)
      if (this.spread(to, ends, (c) => this.isSea(c)) < 0) return null;
    const cells = [from];
    while (cells.at(-1) !== to) cells.push(this.before[cells.at(-1)!]!);
    const out = [x[from]!, y[from]!];
    for (let i = 0; i < cells.length - 1;) {
      // The farthest cell in sight, by halves.
      let near = i + 1;
      let far = cells.length - 1;
      if (this.isClear(cells[i]!, cells[far]!)) near = far;
      while (far - near > 1) {
        const mid = (near + far) >> 1;
        if (this.isClear(cells[i]!, cells[mid]!)) near = mid;
        else far = mid;
      }
      i = near;
      out.push(x[cells[i]!]!, y[cells[i]!]!);
    }
    return out;
  }
}
