import { clamp, mix, span, type Point } from "./geometry";
import type { Ground } from "./ground";
import { unit, widthAt } from "./rivers";

/** Where a way crosses a river: the middle of the river, the way straight across, and from bank to bank in metres. */
export interface Crossing {
  at: Point;
  across: Point;
  wide: number;
}

/** How far a bridge goes on beyond each bank, metres, and over how long a way it bends back to its course. */
const LANDS = 6;
const BENDS = 60;
/** A bridge no farther off than this is used, metres; another is not built beside it. */
const NEAR = 90;
/** A crossing is straight enough up to this many times the width of the river. */
const STRAIGHT = 1.2;

/** The crossing straight over the river that flows at a point. */
function crossingAt({ rivers }: Ground, [x, y]: Point): Crossing | null {
  let best: Crossing | null = null;
  let least = Infinity;
  for (const river of rivers) {
    const { line } = river;
    for (let i = 1; i < line.length; i++) {
      const [[ax, ay], [bx, by]] = [line[i - 1]!, line[i]!];
      const [dx, dy] = [bx - ax, by - ay];
      const t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
      const at: Point = [ax + dx * t, ay + dy * t];
      const far = span(x - at[0], y - at[1]);
      if (far >= least) continue;
      least = far;
      // As the river goes over some hundred metres, not at a single bend of its line.
      const [a, b] = [line[Math.max(0, i - 3)]!, line[Math.min(line.length - 1, i + 2)]!];
      const [u, v] = unit(b[0] - a[0], b[1] - a[1]);
      best = { at, across: [-v, u], wide: widthAt(river, i) };
    }
  }
  return best;
}

/**
 * A way that goes straight over each river and bends back to its course beyond the banks: where it
 * comes at a flat angle, its bridge would be several times as long as the river is wide. A bridge of
 * `bridges` that is near is used again, and new ones join them.
 */
export function straightOver(line: readonly Point[], ground: Ground, bridges: Crossing[]): Point[] {
  const out = [...line];
  const last = line.length - 1;
  const isWet = ([x, y]: Point): boolean => ground.water(x, y) > 0 && !ground.inSea(x, y);
  const long = [0];
  for (let i = 1; i <= last; i++)
    long.push(long[i - 1]! + span(line[i]![0] - line[i - 1]![0], line[i]![1] - line[i - 1]![1]));
  const runs: [number, number][] = [];
  for (let i = 1; i < last; i++) {
    if (!isWet(line[i]!)) continue;
    const from = i;
    while (i + 1 < last && isWet(line[i + 1]!)) i++;
    runs.push([from, i]);
  }
  runs.forEach(([from, to], r) => {
    const middle = (long[from]! + long[to]!) / 2;
    const [before, after] = [line[from - 1]!, line[to + 1]!];
    const own = crossingAt(ground, line[Math.round((from + to) / 2)]!);
    if (own === null) return;
    const old = bridges.find(
      ({ at, across }) =>
        span(at[0] - own.at[0], at[1] - own.at[1]) < NEAR &&
        Math.abs(across[0] * own.across[0] + across[1] * own.across[1]) > 0.8,
    );
    const { at, across, wide } = old ?? own;
    const side = ([x, y]: Point): number => (x - at[0]) * across[0] + (y - at[1]) * across[1];
    // One that leaves the river on the side it came from does not cross it.
    if (side(before) > 0 === side(after) > 0) return;
    if (old === undefined) bridges.push(own);
    const wet = long[to + 1]! - long[from - 1]!;
    const off = span(at[0] - own.at[0], at[1] - own.at[1]);
    if (wet < STRAIGHT * wide && off < 1) return;
    const forth = side(after) > 0 ? 1 : -1;
    const straight = wide / 2 + LANDS;
    const reach = wet / 2 + BENDS + 1.5 * off;
    // No farther than half the way to the next river, and not beyond its own ends.
    const back = Math.min(reach, middle - (r > 0 ? (middle + long[runs[r - 1]![1]]!) / 2 : 0));
    const on = Math.min(
      reach,
      (r + 1 < runs.length ? (middle + long[runs[r + 1]![0]]!) / 2 : long[last]!) - middle,
    );
    if (Math.min(back, on) < straight * 1.3) return;
    for (let i = 1; i < last; i++) {
      const s = long[i]! - middle;
      const t = clamp((Math.abs(s) - straight) / ((s < 0 ? back : on) - straight), 0, 1);
      if (t >= 1) continue;
      const own = t * t * (3 - 2 * t);
      const [x, y] = line[i]!;
      out[i] = [
        mix(at[0] + across[0] * s * forth, x, own),
        mix(at[1] + across[1] * s * forth, y, own),
      ];
    }
  });
  return out;
}
