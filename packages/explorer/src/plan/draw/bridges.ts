import { widthAt } from "@palimpsest/core";
import { PLANKS, PLANKS_SHADED, STONE, STONE_SHADED } from "./palette.js";
import { ink, shifted, type Point, type Sheet } from "./sheet.js";
import type { Way } from "./streets.js";
import { onRiver, waterOf } from "./water.js";

/** Rivers from here on are crossed on stone arches, m; narrower ones on planks. */
const STONE_FROM = 14;
/** Metres between two piers. */
const PIERS = 11;

/** A bridge in use: its deck from bank to bank, and how wide the river under it is. */
export interface Bridge {
  deck: Point[];
  wide: number;
  river: number;
}

/** A bridge wherever a way in use crosses a river. */
export function bridgesOf(sheet: Sheet, ways: readonly Way[]): Bridge[] {
  const { plan } = sheet;
  const { rivers } = plan.ground;
  const out: Bridge[] = [];
  if (rivers.length === 0) return out;
  // The sea has no bridges: its shore is left out.
  const inRiver = waterOf({ ...plan, ground: { ...plan.ground, shore: false } });
  const add = (deck: Point[], width: number): void => {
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
    // Two ways that share a crossing share the bridge.
    const isTaken = out.some(({ deck: other }) => {
      const o = other[other.length >> 1]!;
      return Math.hypot(o[0] - middle[0], o[1] - middle[1]) < 9;
    });
    if (!isTaken) out.push({ deck, wide: Math.max(6, width + 1.4), river: under });
  };
  for (const { line, width } of ways) {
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
          add([...deck, at], width);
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
