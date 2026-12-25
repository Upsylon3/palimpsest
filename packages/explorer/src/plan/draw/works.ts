import { GOODS, type Good, type Plan } from "@palimpsest/core";
import { ink, type Point, type Sheet } from "./sheet.js";

type Work = Plan["works"][number];

const STONE = "#c9b48c";
const ROOF = "#a98f68";
const COURT = "#e7dab6";
const LAWN = "#dfe0b4";
const SILK = "#a8837a";
const SOOT = "#6f5b41";

/** How long the walls of a great building outlast the place, years. */
const RUIN = 200;

/** Draws the parts of one building, each given in metres from its middle, along and across it. */
class Mason {
  constructor(
    private readonly sheet: Sheet,
    private readonly work: Work,
  ) {}

  at(along: number, across: number): Point {
    const { at, dir } = this.work;
    return [at[0] + dir[0] * along - dir[1] * across, at[1] + dir[1] * along + dir[0] * across];
  }

  shape(points: readonly (readonly [number, number])[], colour: string): void {
    const { sheet } = this;
    const corners = points.map(([a, b]) => this.at(a, b));
    sheet.c.beginPath();
    sheet.line(
      corners.map(([x, y]): Point => [x + 2, y + 2.4]),
      true,
    );
    sheet.fill(ink(0.3));
    sheet.c.beginPath();
    sheet.line(corners, true);
    sheet.fill(colour);
    sheet.stroke(ink(0.95), 1.1 * sheet.px);
  }

  box(from: number, to: number, left: number, right: number, colour: string): void {
    this.shape(
      [
        [from, left],
        [to, left],
        [to, right],
        [from, right],
      ],
      colour,
    );
  }

  round(along: number, across: number, r: number, colour: string): void {
    const ring = Array.from({ length: 20 }, (_, i): [number, number] => [
      along + r * Math.cos(i * 0.3142),
      across + r * Math.sin(i * 0.3142),
    ]);
    this.shape(ring, colour);
  }
}

/** Every faith builds in a way of its own. */
function temple(m: Mason, { of, kind, size }: Work, a: number, b: number): void {
  const form = Math.abs(Math.imul(of + 3, 2654435761)) % 5;
  if (kind === "shrine" || (size === 0 && form < 3)) m.box(-a, a, -b, b, STONE);
  else if (form === 0) {
    // A long nave with arms.
    const nave = b * 0.55;
    m.shape(
      [
        [-a, -nave],
        [a * 0.2, -nave],
        [a * 0.2, -b],
        [a * 0.55, -b],
        [a * 0.55, -nave],
        [a, -b * 0.35],
        [a, b * 0.35],
        [a * 0.55, nave],
        [a * 0.55, b],
        [a * 0.2, b],
        [a * 0.2, nave],
        [-a, nave],
      ],
      STONE,
    );
  } else if (form === 1) {
    m.box(-a, a * 0.7, -b * 0.8, b * 0.8, STONE);
    m.round(-a, 0, b * 0.42, ROOF);
  } else if (form === 2) {
    m.round(0, 0, b * 1.15, STONE);
    m.round(0, 0, b * 0.55, ROOF);
  } else if (form === 3) {
    // A court with a hall at its end.
    m.box(-a, a, -b, b, COURT);
    m.box(-a, -a + b * 0.7, -b, b, STONE);
    m.box(a - b * 0.5, a, -b * 0.5, b * 0.5, ROOF);
  } else {
    // Steps up to a small house.
    m.box(-b * 1.2, b * 1.2, -b * 1.2, b * 1.2, STONE);
    m.box(-b * 0.8, b * 0.8, -b * 0.8, b * 0.8, "#d8c6a0");
    m.box(-b * 0.4, b * 0.4, -b * 0.4, b * 0.4, ROOF);
  }
}

/** A burial ground: grass with rows of small markers. */
function graves(sheet: Sheet, m: Mason, a: number, b: number): void {
  const { c, px } = sheet;
  c.beginPath();
  sheet.line([m.at(-a, -b), m.at(a, -b), m.at(a, b), m.at(-a, b)], true);
  sheet.fill("#d7d9ae");
  sheet.stroke(ink(0.6), 0.9 * px);
  c.beginPath();
  for (let u = -a + 4; u < a - 2; u += Math.max(5, 6 * px)) {
    for (let v = -b + 4; v < b - 2; v += Math.max(6, 7 * px)) {
      const [x, y] = m.at(u, v);
      c.moveTo(x, y - 1.4);
      c.lineTo(x, y + 1.6);
      c.moveTo(x - 1, y - 0.4);
      c.lineTo(x + 1, y - 0.4);
    }
  }
  sheet.stroke(ink(0.5), 0.6 * px);
}

function drawWork(sheet: Sheet, work: Work): void {
  const m = new Mason(sheet, work);
  const a = work.long / 2;
  const b = work.wide / 2;
  switch (work.kind) {
    case "temple":
    case "shrine":
      return temple(m, work, a, b);
    case "castle":
      m.box(-a, a, -b, b, COURT);
      m.box(-a * 0.2, a * 0.45, -b * 0.3, b * 0.45, STONE);
      for (const along of [-a, 0, a])
        for (const across of [-b, b]) m.round(along, across, 4.6, ROOF);
      return;
    case "palace":
      m.box(-a, a, -b, b, STONE);
      m.box(-a * 0.62, a * 0.62, -b * 0.45, b * 0.6, LAWN);
      return m.box(-a * 0.18, a * 0.18, -b * 1.15, -b * 0.5, ROOF);
    case "monastery":
      m.box(-a, a, -b, b, LAWN);
      m.box(-a * 0.7, a * 0.7, -b * 0.8, -b * 0.35, STONE);
      m.box(-a * 0.7, -a * 0.35, -b * 0.35, b * 0.6, ROOF);
      m.box(a * 0.35, a * 0.7, -b * 0.35, b * 0.6, ROOF);
      return m.box(-a * 0.7, a * 0.7, b * 0.6, b * 0.88, ROOF);
    case "school":
      // Four wings round a court, with a round reading room in the middle.
      m.box(-a, a, -b, b, STONE);
      m.box(-a * 0.62, a * 0.62, -b * 0.56, b * 0.56, COURT);
      return m.round(0, 0, b * 0.3, ROOF);
    case "tomb":
      m.box(-a, a, -b, b, LAWN);
      return m.box(-a * 0.45, a * 0.45, -b * 0.45, b * 0.45, STONE);
    case "graves":
      return graves(sheet, m, a, b);
    case "standing-stones":
      for (let i = 0; i < 11; i++)
        m.round(Math.cos(i * 0.571) * a * 0.8, Math.sin(i * 0.571) * a * 0.8, 1.7, "#b5ae9c");
      return;
    case "lighthouse":
      m.round(0, 0, 5.5, STONE);
      return m.round(0, 0, 2.5, "#e8c56a");
    case "windmill": {
      m.round(0, 0, 4, STONE);
      const [x, y] = work.at;
      sheet.c.beginPath();
      for (let i = 0; i < 4; i++) {
        const turn = 0.5 + (i * Math.PI) / 2;
        sheet.line([work.at, [x + Math.cos(turn) * 10, y + Math.sin(turn) * 10]]);
      }
      return sheet.stroke(ink(0.9), Math.max(1.2, 1.1 * sheet.px));
    }
    case "watermill":
      return m.box(-a, a, -b, b, STONE);
    case "workshop":
      return drawWorkshop(m, a, b, GOODS[work.of] ?? "arms");
  }
}

/** The workshops that a town is known for, each by what it makes. */
function drawWorkshop(m: Mason, a: number, b: number, good: Good): void {
  switch (good) {
    case "cloth":
    case "silk":
      // A long hall, its roof on arcades all round.
      m.box(-a, a, -b, b, STONE);
      return m.box(-0.93 * a, 0.93 * a, -0.55 * b, 0.55 * b, good === "silk" ? SILK : ROOF);
    case "glass":
      // One great furnace under a square roof.
      m.box(-a, a, -b, b, ROOF);
      m.round(0, 0, 0.72 * b, STONE);
      return m.round(0, 0, 0.26 * b, SOOT);
    case "porcelain":
      // Three kilns like beehives.
      for (const at of [-0.67, 0, 0.67]) {
        m.round(at * a, 0, 0.86 * b, STONE);
        m.round(at * a, 0, 0.24 * b, SOOT);
      }
      return;
    case "sugar":
      m.box(-a, 0.45 * a, -b, b, ROOF);
      m.round(0.74 * a, -0.45 * b, 0.42 * b, STONE);
      return m.round(0.74 * a, 0.5 * b, 0.42 * b, STONE);
    case "paper":
      // The mill, and the loft where the sheets dry.
      m.box(-a, 0.1 * a, -b, b, STONE);
      return m.box(0.1 * a, a, -0.7 * b, 0.7 * b, ROOF);
    default:
      // A smithy round its yard, with the hearth outside.
      m.box(-a, a, -b, 0.05 * b, ROOF);
      m.box(0.45 * a, a, 0.05 * b, b, ROOF);
      return m.round(-0.35 * a, 0.55 * b, 0.3 * b, SOOT);
  }
}

/** The buildings that are more than a house. */
export function drawWorks(sheet: Sheet): void {
  const { plan, year } = sheet;
  for (const work of plan.works) {
    const inRuins = work.to === plan.end && year < plan.end + RUIN;
    if (work.from > year || (work.to <= year && !inRuins)) continue;
    if (sheet.sees(work.at[0], work.at[1], work.long)) drawWork(sheet, work);
  }
}
