import { createDetails, stateAt, tellLegends, type FlatWorld, type Plan } from "@palimpsest/core";

/** What a settlement can be, from the smallest: plans are compared with those of the same kind. */
export const KINDS = ["village", "town", "city"] as const;
export type Kind = (typeof KINDS)[number];

/** A coarse picture of a plan: what lies in each ring round its middle, in each direction. */
export interface Print {
  /** The square root of the share of the houses in each part. */
  houses: number[];
  /** The parts with the sea or a river in them, 1, and the others, 0. */
  water: number[];
}

/** What the check knows of a place: its plan as a picture, and the lines its legends are made of. */
export interface Place {
  print: Print;
  lines: string[];
}

/** The parts of a picture: this many rings, each cut into so many directions. */
const RINGS = 10;
export const TURNS = 32;
/** The share of the houses that sets how far a picture reaches, and what it shows beyond them. */
const REACH = { share: 0.97, beyond: 1.35 };

export function printOf(plan: Plan, year: number): Print {
  const { lots, houseLot, houseFrom, houseTo, core, half, ground } = plan;
  const homes: [number, number][] = [];
  houseLot.forEach((lot, i) => {
    if (houseFrom[i]! > year || houseTo[i]! <= year) return;
    const [x, y, ux, uy, , deep] = [...lots.subarray(6 * lot, 6 * lot + 6)] as number[];
    homes.push([x! - (uy! * deep!) / 2 - core[0], y! + (ux! * deep!) / 2 - core[1]]);
  });
  const far = homes.map(([x, y]) => Math.hypot(x, y)).sort((a, b) => a - b);
  const reach = REACH.beyond * Math.max(45, far[Math.floor(REACH.share * far.length)] ?? 0);

  /** The four parts round a point, and how near it lies to the middle of each. */
  const partsAt = (x: number, y: number): [part: number, near: number][] => {
    const ring = (Math.hypot(x, y) / reach) * RINGS - 0.5;
    const turn = (Math.atan2(y, x) / (2 * Math.PI) + 1) * TURNS - 0.5;
    return [Math.floor(ring), Math.floor(ring) + 1].flatMap((r) =>
      r < 0 || r >= RINGS
        ? []
        : [Math.floor(turn), Math.floor(turn) + 1].map((t): [number, number] => [
            r * TURNS + (t % TURNS),
            (1 - Math.abs(ring - r)) * (1 - Math.abs(turn - t)),
          ]),
    );
  };
  const houses = new Array<number>(RINGS * TURNS).fill(0);
  for (const [x, y] of homes) for (const [part, near] of partsAt(x, y)) houses[part]! += near;
  const all = houses.reduce((sum, n) => sum + n, 0) || 1;

  const water = new Array<number>(RINGS * TURNS).fill(0);
  if (ground.shore) {
    const step = (2 * half) / ground.cells;
    water.forEach((_, part) => {
      const r = ((Math.floor(part / TURNS) + 0.5) / RINGS) * reach;
      const turn = (((part % TURNS) + 0.5) / TURNS) * 2 * Math.PI;
      const [i, j] = [core[0] + r * Math.cos(turn), core[1] + r * Math.sin(turn)].map((at) =>
        Math.round((at + half) / step),
      ) as [number, number];
      if (Math.min(i, j) >= 0 && Math.max(i, j) <= ground.cells)
        water[part] = ground.sea[j * (ground.cells + 1) + i]! > 0 ? 1 : 0;
    });
  }
  for (const { line } of ground.rivers)
    line.slice(1).forEach(([bx, by], i) => {
      const [ax, ay] = line[i]!;
      const steps = Math.ceil((4 * RINGS * Math.hypot(bx - ax, by - ay)) / reach) || 1;
      for (let k = 0; k <= steps; k++) {
        const [x, y] = [ax + ((bx - ax) * k) / steps, ay + ((by - ay) * k) / steps];
        for (const [part, near] of partsAt(x - core[0], y - core[1]))
          if (near > 0.3) water[part] = 1;
      }
    });
  return { houses: houses.map((n) => Number(Math.sqrt(n / all).toFixed(4))), water };
}

/** How alike two plans look, from 0 to 1, one of them turned and mirrored to be most like the other. */
export function likeness(a: Print, b: Print): number {
  let best = 0;
  for (const way of [1, -1]) {
    for (let turn = 0; turn < TURNS; turn++) {
      let [houses, both, any] = [0, 0, 0];
      for (let part = 0; part < a.houses.length; part++) {
        const t = part % TURNS;
        const other = part - t + ((way * t + turn + TURNS) % TURNS);
        houses += a.houses[part]! * b.houses[other]!;
        both += a.water[part]! * b.water[other]!;
        any += Math.max(a.water[part]!, b.water[other]!);
      }
      // A few wet parts at the edge of a picture say little.
      const water = any < 6 ? 1 : both / any;
      best = Math.max(best, houses * (0.7 + 0.3 * water));
    }
  }
  return best;
}

/** For each plan how alike the most alike of the others is. */
export const closestTwins = (prints: readonly Print[]): number[] => {
  const closest = prints.map(() => 0);
  prints.forEach((a, i) => {
    for (let j = i + 1; j < prints.length; j++) {
      const near = likeness(a, prints[j]!);
      closest[i] = Math.max(closest[i]!, near);
      closest[j] = Math.max(closest[j]!, near);
    }
  });
  return closest;
};

/** One village, one town and one city that stand in the present, those in the middle of each list. */
export function placesOf(world: FlatWorld): Partial<Record<Kind, Place>> {
  const { history } = world.society;
  const now = stateAt(history, history.years);
  const out: Partial<Record<Kind, Place>> = {};
  KINDS.forEach((kind, role) => {
    const all = history.settlements.filter(
      ({ id }) => now.settlementAlive[id] === 1 && now.settlementRole[id] === role,
    );
    if (all.length === 0) return;
    const { plan, families, legends } = createDetails(world, all[all.length >> 1]!.id);
    const told = tellLegends(world, plan, families, legends);
    out[kind] = { print: printOf(plan, history.years), lines: told.flatMap((t) => t.shapes) };
  });
  return out;
}
