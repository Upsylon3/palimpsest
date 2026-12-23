/** A place on a plan in metres: x to the east and y to the south of its middle. */
export type Point = [number, number];

export const span = (x: number, y: number): number => Math.sqrt(x * x + y * y);

export const clamp = (v: number, low: number, high: number): number =>
  v < low ? low : v > high ? high : v;

export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Things on a plan, found by where they are. */
export class Buckets<T> {
  private readonly side: number;
  private readonly cells: (T[] | undefined)[];

  /** For points up to `half` metres from the middle; those beyond go with the outermost. */
  constructor(
    private readonly size: number,
    private readonly half: number,
  ) {
    this.side = Math.ceil((2 * half) / size) + 1;
    this.cells = new Array<T[] | undefined>(this.side * this.side);
  }

  private index(v: number): number {
    const i = Math.floor((v + this.half) / this.size);
    return i < 0 ? 0 : i >= this.side ? this.side - 1 : i;
  }

  add(x: number, y: number, item: T): void {
    const key = this.index(y) * this.side + this.index(x);
    const cell = this.cells[key];
    if (cell === undefined) this.cells[key] = [item];
    else cell.push(item);
  }

  /** Whether `test` holds for anything within `r` of a point; it is also asked about some things beyond. */
  some(x: number, y: number, r: number, test: (item: T) => boolean): boolean {
    const i0 = this.index(x - r);
    const i1 = this.index(x + r);
    const j1 = this.index(y + r);
    for (let j = this.index(y - r); j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const cell = this.cells[j * this.side + i];
        if (cell === undefined) continue;
        for (let k = 0; k < cell.length; k++) if (test(cell[k]!)) return true;
      }
    }
    return false;
  }

  each(x: number, y: number, r: number, visit: (item: T) => void): void {
    this.some(x, y, r, (item) => {
      visit(item);
      return false;
    });
  }
}

/** Whether a point lies in a polygon. */
export function inside(polygon: readonly Point[], x: number, y: number): boolean {
  let within = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [ax, ay] = polygon[i]!;
    const [bx, by] = polygon[j]!;
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) within = !within;
  }
  return within;
}

/** Whether two convex polygons overlap by more than `slack` metres in every direction. */
export function overlap(a: readonly Point[], b: readonly Point[], slack: number): boolean {
  for (const [p, q] of [
    [a, b],
    [b, a],
  ] as const) {
    for (let i = 0; i < p.length; i++) {
      const [ax, ay] = p[i]!;
      const [bx, by] = p[(i + 1) % p.length]!;
      const nx = by - ay;
      const ny = ax - bx;
      let a0 = Infinity;
      let a1 = -Infinity;
      let b0 = Infinity;
      let b1 = -Infinity;
      for (const [x, y] of p) {
        const d = x * nx + y * ny;
        if (d < a0) a0 = d;
        if (d > a1) a1 = d;
      }
      for (const [x, y] of q) {
        const d = x * nx + y * ny;
        if (d < b0) b0 = d;
        if (d > b1) b1 = d;
      }
      const s = slack * span(nx, ny);
      if (a1 <= b0 + s || b1 <= a0 + s) return false;
    }
  }
  return true;
}

/** Points every `step` metres along a line, from its first one. */
export function paced(line: readonly Point[], step: number, limit = Infinity): Point[] {
  const out: Point[] = [line[0]!];
  let left = step;
  let total = 0;
  for (let i = 1; i < line.length; i++) {
    let [ax, ay] = line[i - 1]!;
    const [bx, by] = line[i]!;
    let l = span(bx - ax, by - ay);
    while (l >= left) {
      ax += ((bx - ax) / l) * left;
      ay += ((by - ay) / l) * left;
      out.push([ax, ay]);
      total += step;
      if (total >= limit) return out;
      l -= left;
      left = step;
    }
    left -= l;
  }
  return out;
}

/** How far a point is from the stretch from `a` to `b`. */
export function toStretch(x: number, y: number, a: Point, b: Point): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l = dx * dx + dy * dy;
  const t = l === 0 ? 0 : Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l));
  return span(x - a[0] - t * dx, y - a[1] - t * dy);
}

/** The area of a polygon, m². */
export function areaOf(polygon: readonly Point[]): number {
  let twice = 0;
  for (let i = 0; i < polygon.length; i++) {
    const [ax, ay] = polygon[i]!;
    const [bx, by] = polygon[(i + 1) % polygon.length]!;
    twice += ax * by - bx * ay;
  }
  return Math.abs(twice) / 2;
}

/** Things waiting their turn, the one with the lowest key first; of equal keys the lower number. */
export class Queue {
  private readonly keys: number[] = [];
  private readonly items: number[] = [];

  get size(): number {
    return this.items.length;
  }

  /** The lowest key; Infinity when nothing waits. */
  get first(): number {
    return this.keys[0] ?? Infinity;
  }

  private before(i: number, j: number): boolean {
    const a = this.keys[i]!;
    const b = this.keys[j]!;
    return a < b || (a === b && this.items[i]! < this.items[j]!);
  }

  private swap(i: number, j: number): void {
    [this.keys[i], this.keys[j]] = [this.keys[j]!, this.keys[i]!];
    [this.items[i], this.items[j]] = [this.items[j]!, this.items[i]!];
  }

  push(key: number, item: number): void {
    let i = this.items.length;
    this.keys.push(key);
    this.items.push(item);
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (!this.before(i, up)) return;
      this.swap(i, up);
      i = up;
    }
  }

  /** Takes out the first; -1 when nothing waits. */
  pop(): number {
    const first = this.items[0];
    if (first === undefined) return -1;
    const last = this.items.length - 1;
    this.swap(0, last);
    this.keys.pop();
    this.items.pop();
    for (let i = 0; ;) {
      const l = 2 * i + 1;
      if (l >= last) break;
      const least = l + 1 < last && this.before(l + 1, l) ? l + 1 : l;
      if (!this.before(least, i)) break;
      this.swap(i, least);
      i = least;
    }
    return first;
  }
}
