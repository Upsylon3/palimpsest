import type { Point } from "./sheet.js";

/** Far outside any plan, m: where a line that leaves it is led round, so that its area closes. */
const BEYOND = 3000;

type Side = "left" | "right" | "top" | "bottom";

/**
 * How a line crosses a cell, for each way its corners can lie above the level (1 top left, 2 top
 * right, 4 bottom right, 8 bottom left): from side to side, with what is above on its right.
 */
const CROSSINGS: Readonly<Record<number, readonly (readonly [Side, Side])[]>> = {
  1: [["left", "top"]],
  2: [["top", "right"]],
  3: [["left", "right"]],
  4: [["right", "bottom"]],
  5: [
    ["left", "top"],
    ["right", "bottom"],
  ],
  6: [["top", "bottom"]],
  7: [["left", "bottom"]],
  8: [["bottom", "left"]],
  9: [["bottom", "top"]],
  10: [
    ["top", "right"],
    ["bottom", "left"],
  ],
  11: [["bottom", "right"]],
  12: [["right", "left"]],
  13: [["right", "top"]],
  14: [["top", "left"]],
};

/** The closed lines round everything above `level` in the values at the corners of a grid. */
export function contours(
  values: ArrayLike<number>,
  cells: number,
  half: number,
  level: number,
): Point[][] {
  const step = (2 * half) / cells;
  // Outside the grid everything lies below, so that every line closes.
  const above = (i: number, j: number): number =>
    i < 0 || j < 0 || i > cells || j > cells ? -9999 : values[j * (cells + 1) + i]! - level;
  const metres = (u: number): number =>
    u < 0.001 ? -half - BEYOND : u > cells - 0.001 ? half + BEYOND : u * step - half;
  /** Where the line crosses the edge between two corners. */
  const crossing = (i: number, j: number, i2: number, j2: number): Point => {
    const a = above(i, j);
    const t = a / (a - above(i2, j2));
    return [metres(i + (i2 - i) * t), metres(j + (j2 - j) * t)];
  };
  const pieces = new Map<string, { at: Point; to: string }>();
  for (let j = -1; j <= cells; j++) {
    for (let i = -1; i <= cells; i++) {
      const code =
        (above(i, j) > 0 ? 1 : 0) |
        (above(i + 1, j) > 0 ? 2 : 0) |
        (above(i + 1, j + 1) > 0 ? 4 : 0) |
        (above(i, j + 1) > 0 ? 8 : 0);
      if (code === 0 || code === 15) continue;
      const key: Record<Side, string> = {
        top: `h${i},${j}`,
        bottom: `h${i},${j + 1}`,
        left: `v${i},${j}`,
        right: `v${i + 1},${j}`,
      };
      const at: Record<Side, () => Point> = {
        top: () => crossing(i, j, i + 1, j),
        bottom: () => crossing(i, j + 1, i + 1, j + 1),
        left: () => crossing(i, j, i, j + 1),
        right: () => crossing(i + 1, j, i + 1, j + 1),
      };
      for (const [from, to] of CROSSINGS[code]!)
        pieces.set(key[from], { at: at[from](), to: key[to] });
    }
  }
  const lines: Point[][] = [];
  for (const start of pieces.keys()) {
    const line: Point[] = [];
    for (let key = start, piece = pieces.get(key); piece; piece = pieces.get(key)) {
      pieces.delete(key);
      line.push(piece.at);
      key = piece.to;
    }
    // A ring of a few points is a flaw of the grid, not an island.
    if (line.length > 5) lines.push(line);
  }
  return lines;
}
