import { widthAt, type Plan } from "@palimpsest/core";
import { PLANKS, PLANKS_SHADED, STONE, STONE_SHADED } from "./palette.js";
import { ink, shifted, type Point, type Sheet } from "./sheet.js";
import { allWays, inUse, type OnWay, type Way } from "./streets.js";
import { onRiver, riversOf } from "./water.js";

/** Rivers from here on are crossed on stone arches, m; narrower ones on planks. */
const STONE_FROM = 14;
/** Metres between two piers. */
const PIERS = 11;

/** A bridge: its deck from bank to bank, and how wide the river under it is. */
export interface Bridge {
  deck: Point[];
  wide: number;
  river: number;
}
type Crossing = Bridge & OnWay;

const middleOf = ({ deck }: Bridge): Point => deck[deck.length >> 1]!;

const found = new WeakMap<Plan, Crossing[]>();

/** A bridge wherever a way in use crosses a river. */
export function bridgesOf({ plan }: Sheet, ways: readonly Way[]): Bridge[] {
  let all = found.get(plan);
  if (all === undefined) found.set(plan, (all = crossingsOf(plan)));
  const out: Bridge[] = [];
  for (const bridge of inUse(all, ways)) {
    // Two ways that share a crossing share the bridge.
    const [x, y] = middleOf(bridge);
    const isTaken = out.some((o) => Math.hypot(middleOf(o)[0] - x, middleOf(o)[1] - y) < 9);
    if (!isTaken) out.push(bridge);
  }
  return out;
}

/** Where the roads and streets of a plan, each in its full length, cross its rivers. */
function crossingsOf(plan: Plan): Crossing[] {
  const { rivers } = plan.ground;
  const out: Crossing[] = [];
  if (rivers.length === 0) return out;
  const inRiver = riversOf(plan);
  const add = (deck: Point[], { id, width }: Way, last: number): void => {
    const [a, b] = [deck[0]!, deck.at(-1)!];
    const middle = deck[deck.length >> 1]!;
    const near = rivers
      .map((river, id) => ({ id, river, ...onRiver(river, middle) }))
      .sort(
        (p, q) =>
          Math.hypot(p.at[0] - middle[0], p.at[1] - middle[1]) -
          Math.hypot(q.at[0] - middle[0], q.at[1] - middle[1]),
      )[0]!;
    const under = widthAt(near.river, near.i);
    // Where a street runs along a brook for a while, that is covered, not bridged.
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 2.6 * under + 9) return;
    out.push({ way: id, last, deck, wide: Math.max(6, width + 1.4), river: under });
  };
  // Roads were there before the streets, and theirs is the bridge that both share.
  for (const way of allWays(plan).reverse()) {
    const { line } = way;
    let deck: Point[] = [];
    let last: Point = line[0]!;
    for (let i = 1; i < line.length; i++) {
      const [ax, ay] = line[i - 1]!;
      const [bx, by] = line[i]!;
      const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 2.5));
      for (let k = 0; k < steps; k++) {
        const at: Point = [ax + ((bx - ax) * k) / steps, ay + ((by - ay) * k) / steps];
        if (inRiver(at[0], at[1], 0.6)) deck.push(...(deck.length === 0 ? [last, at] : [at]));
        else if (deck.length > 0) {
          add([...deck, at], way, i);
          deck = [];
        }
        last = at;
      }
    }
  }
  return out;
}

/** The point at a share of the length of a line, and the way it runs there. */
function along(line: readonly Point[], share: number): Record<"x" | "y" | "dx" | "dy", number> {
  const parts = line.slice(1).map((b, i) => Math.hypot(b[0] - line[i]![0], b[1] - line[i]![1]));
  let left = share * parts.reduce((sum, l) => sum + l, 0);
  let i = 0;
  while (i < parts.length - 1 && left > parts[i]!) left -= parts[i++]!;
  const [a, b, long] = [line[i]!, line[i + 1]!, parts[i]! || 1];
  const [dx, dy] = [(b[0] - a[0]) / long, (b[1] - a[1]) / long];
  return { x: a[0] + dx * left, y: a[1] + dy * left, dx, dy };
}

/** The bridges: stone ones on piers that part the stream, small ones of planks. */
export function drawBridges(sheet: Sheet, bridges: readonly Bridge[]): void {
  const { c, px, scale } = sheet;
  c.lineCap = "butt";
  for (const { deck, wide, river } of bridges) {
    const [a, b] = [deck[0]!, deck.at(-1)!];
    if (!sheet.sees((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 90)) continue;
    const isStone = river >= STONE_FROM;
    const width = Math.max(wide, 3.4 * px);
    const stroke = (line: readonly Point[], colour: string, w: number): void => {
      c.beginPath();
      sheet.line(line);
      sheet.stroke(colour, w);
    };
    c.save();
    c.translate(isStone ? 2.2 : 1, isStone ? 2.7 : 1.2);
    stroke(deck, "rgba(40, 48, 58, 0.3)", width);
    c.restore();
    if (isStone) {
      const piers = Math.max(1, Math.round(river / PIERS) - 1);
      c.beginPath();
      for (let k = 1; k <= piers; k++) {
        const { x, y, dx, dy } = along(deck, k / (piers + 1));
        const [out, half] = [width / 2 + 2.4, Math.max(1.5, px)];
        const at = (u: number, v: number): Point => [x + dx * u - dy * v, y + dy * u + dx * v];
        sheet.line(
          [
            at(0, -out),
            at(half, -out + 2),
            at(half, out - 2),
            at(0, out),
            at(-half, out - 2),
            at(-half, -out + 2),
          ],
          true,
        );
      }
      sheet.fill(STONE_SHADED);
      sheet.stroke(ink(0.7), 0.7 * px);
    }
    stroke(deck, ink(0.85), width + 1.3 * px);
    stroke(deck, isStone ? STONE : PLANKS, width);
    if (isStone) {
      // The way between the parapets.
      stroke(deck, "#efe5cb", width - Math.max(1.4, 1.6 * px));
      if (scale > 1.2)
        for (const side of [1, -1])
          stroke(shifted(deck, (side * (width - 1.4)) / 2), ink(0.4), 0.5 * px);
    } else if (scale > 1.4) {
      c.setLineDash([0.22, 0.85]);
      stroke(deck, PLANKS_SHADED, width - 0.4);
      c.setLineDash([]);
      for (const side of [1, -1]) stroke(shifted(deck, (side * (width - 0.7)) / 2), ink(0.5), 0.35);
    }
  }
  c.lineCap = "round";
}
