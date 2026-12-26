import { GOODS, type Good, type Plan } from "@palimpsest/core";
import { box, Mason, stands, type Local, type Tones, type Work } from "./mason.js";
import {
  AWNINGS,
  BEDS,
  CLOTH,
  COPPER,
  COURT,
  GARDEN,
  LAWN,
  PLANKS,
  PLANKS_SHADED,
  ROOFS,
  SOOT,
  STONE,
  STONE_SHADED,
} from "./palette.js";
import { Batches, chanceAt, ink, type Point, type Sheet } from "./sheet.js";
import { drawTemple } from "./temples.js";
import { waterOf } from "./water.js";
import { drawAqueduct } from "./waterworks.js";

const BASIN = "#a9bfbf";
const SAND = "#ead9ab";
const GRASS = "#cdd6a2";
const TURF: Tones = ["#c3cf8f", "#a7b673"];

/** Great buildings have better roofs than the houses round them where those are of straw or wood. */
function tonesOf({ manners }: Plan): Tones {
  const { roof } = manners[0]!;
  return ROOFS[roof === "thatch" || roof === "shingle" ? "tile" : roof][0]!;
}

/** The buildings that are more than a house. */
export function drawWorks(sheet: Sheet): void {
  for (const work of sheet.plan.works) {
    if (!stands(sheet, work)) continue;
    const reach = work.kind === "aqueduct" ? work.size : work.long;
    if (sheet.sees(work.at[0], work.at[1], reach)) drawWork(sheet, work);
  }
}

function drawWork(sheet: Sheet, work: Work): void {
  const m = new Mason(sheet, work);
  const tones = tonesOf(sheet.plan);
  const [a, b] = [work.long / 2, work.wide / 2];
  switch (work.kind) {
    case "temple":
    case "shrine":
      return drawTemple(m, work, tones);
    case "castle":
      return drawCastle(m, a, b, tones);
    case "palace":
      return drawPalace(m, a, b, tones);
    case "monastery":
      return drawMonastery(m, a, b, tones);
    case "school":
      return drawSchool(m, a, b, tones);
    case "tomb":
      return drawTomb(m, a, b);
    case "statue":
      return drawStatue(m);
    case "arena":
      return drawArena(m, a, b);
    case "observatory":
      return drawObservatory(m, a);
    case "aqueduct":
      return drawAqueduct(m, work, tones);
    case "dike":
      // The streets go over it: it was drawn before them.
      return;
    case "graves":
      return drawGraves(sheet, m, a, b);
    case "graveyard":
      return drawGraveyard(sheet, m, a, b);
    case "mounds":
      return drawMounds(m, a, b);
    case "pyres":
      return drawPyres(m, a, b);
    case "tower":
      return drawTowerOfBirds(m, a);
    case "standing-stones":
      return drawStones(m, a);
    case "lighthouse":
      return drawLighthouse(m);
    case "windmill":
      return drawWindmill(m, tones);
    case "watermill":
      return drawWatermill(sheet, m, a, b, tones);
    case "workshop":
      return drawWorkshop(sheet, m, a, b, GOODS[work.of] ?? "arms", tones);
  }
}

/** Walls round a yard, a tower at every corner, a gate, and a keep to hold out in. */
function drawCastle(m: Mason, a: number, b: number, tones: Tones): void {
  const thick = 3.2;
  m.block(box(-a, a, -b, b), STONE, 7);
  m.flat(box(-a + thick, a - thick, -b + thick, b - thick), COURT, 0.7);
  m.crenels(box(-a + 0.7, a - 0.7, -b + 0.7, b - 0.7));
  m.roof([-a * 0.72, a * 0.16, -b + thick, -b + thick + b * 0.42], tones, { hip: 2, height: 5 });
  m.roof([a * 0.02, a * 0.7, b - thick - 7, b - thick], tones, { height: 4 });
  const keep = Math.min(10, b * 0.32);
  const at = -a * 0.32;
  m.block(box(at - keep, at + keep, b * 0.12 - keep, b * 0.12 + keep), STONE, 15);
  m.crenels(box(at - keep + 0.7, at + keep - 0.7, b * 0.12 - keep + 0.7, b * 0.12 + keep - 0.7));
  m.cone(at, b * 0.12, keep * 1.05, tones, 0, 4);
  for (const along of b > 30 ? [-a, 0, a] : [-a, a])
    for (const across of [-b, b]) {
      m.drum(along, across, 5.2, STONE, 11);
      m.cone(along, across, 4.2, tones, 0, 10);
    }
  m.block(box(a - thick - 2, a + 1.6, -4.6, 4.6), STONE, 8);
  m.line(
    [
      [a - thick - 2, 0],
      [a + 1.6, 0],
    ],
    SOOT,
    2.4,
  );
  for (const side of [-1, 1]) {
    m.drum(a + 0.6, side * 5.6, 3.3, STONE, 10);
    m.cone(a + 0.6, side * 5.6, 2.6, tones, 0, 10);
  }
}

/** Wings round a garden with walks and a basin, a pavilion at every corner and a dome over the hall. */
function drawPalace(m: Mason, a: number, b: number, tones: Tones): void {
  const w = Math.min(12, b * 0.36);
  m.flat(box(-a - 4, a + 4, -b - 4, b + 4), COURT, 0.4);
  m.flat(box(-a + w, a - w, -b + w, b - w), LAWN, 0.4);
  const [u, v] = [a - w - 3, b - w - 3];
  for (const across of [-v, 0, v])
    m.line(
      [
        [-u, across],
        [u, across],
      ],
      COURT,
      2.4,
    );
  for (const along of [-u, 0, u])
    m.line(
      [
        [along, -v],
        [along, v],
      ],
      COURT,
      2.4,
    );
  m.disc(0, 0, Math.min(6, v * 0.45), COURT, 0.4);
  m.disc(0, 0, Math.min(4, v * 0.3), BASIN);
  const rows = Math.max(2, Math.round(u / 9));
  m.trees(
    Array.from({ length: rows }, (_, i) => ((i + 0.5) / rows) * u).flatMap((along) =>
      [-1, 1].flatMap((end) => [-0.5, 0.5].map((side) => [end * along, side * v, 1.9] as const)),
    ),
  );
  m.roof([-a, a, b - w, b], tones, { hip: w / 2, height: 6 });
  m.roof([-a, -a + w, -b, b], tones, { across: true, hip: w / 2, height: 6 });
  m.roof([a - w, a, -b, b], tones, { across: true, hip: w / 2, height: 6 });
  m.roof([-a, a, -b, -b + w], tones, { hip: w / 2, height: 6 });
  m.roof([-a * 0.24, a * 0.24, -b - 3, -b + w + 3], tones, { hip: 4, height: 7 });
  m.dome(0, -b + w / 2, w * 0.52, COPPER, 6);
  m.columns([-a * 0.2, -b - 4], [a * 0.2, -b - 4], 3, 0.6);
  for (const along of [-1, 1])
    for (const across of [-1, 1])
      m.cone(along * (a - w / 2), across * (b - w / 2), w * 0.78, COPPER, 8, 4);
}

/** A church, a cloister round its lawn, and gardens within a wall. */
function drawMonastery(m: Mason, a: number, b: number, tones: Tones): void {
  m.block(box(-a, a, -b, b), STONE, 1.6);
  m.flat(box(-a + 1, a - 1, -b + 1, b - 1), GARDEN, 0.5);
  const [left, right, top, low] = [-a * 0.66, a * 0.3, -b * 0.42, b * 0.62];
  m.flat(box(left, right, top, low), COURT, 0.4);
  m.flat(box(left + 9, right - 9, top + 4, low - 9), LAWN, 0.5);
  m.disc((left + right) / 2, (top + low - 5) / 2, 1.5, BASIN);
  m.cone(left - 1, -b * 0.62, 4.6, tones, 5, 10);
  m.roof([left - 1, right + 4, -b * 0.8, -b * 0.44], tones, { height: 7 });
  m.block(box(right, right + 6, -b * 0.62 - 3, -b * 0.62 + 3), STONE, 12);
  m.cone(right + 3, -b * 0.62, 3.4, COPPER, 0, 4);
  m.roof([left, left + 7, top, low], tones, { across: true, height: 5 });
  m.roof([right - 7, right, top, low], tones, { across: true, height: 5 });
  m.roof([left, right, low - 7, low], tones, { hip: 3.5, height: 5 });
  for (let k = 0; k < 4; k++) {
    const at = -b * 0.24 + k * 4.2;
    m.flat(box(a * 0.46, a * 0.88, at, at + 2.8), BEDS[k]!, 0.3);
  }
  m.trees([
    [a * 0.52, b * 0.52, 2.4],
    [a * 0.7, b * 0.4, 2.1],
    [a * 0.84, b * 0.62, 2.5],
    [a * 0.62, b * 0.78, 2.2],
    [a * 0.82, -b * 0.62, 2.4],
    [-a * 0.84, b * 0.5, 2.2],
    [-a * 0.84, b * 0.1, 2.4],
  ]);
}

/** Four wings round a court, with a reading room under a dome in the middle. */
function drawSchool(m: Mason, a: number, b: number, tones: Tones): void {
  const w = Math.min(8, b * 0.42);
  m.flat(box(-a, a, -b, b), COURT, 0.5);
  m.roof([-a, a, -b, -b + w], tones, { hip: w / 2, height: 5 });
  m.roof([-a, a, b - w, b], tones, { hip: w / 2, height: 5 });
  m.roof([-a, -a + w, -b, b], tones, { across: true, hip: w / 2, height: 5 });
  m.roof([a - w, a, -b, b], tones, { across: true, hip: w / 2, height: 5 });
  const r = b - w - 1.4;
  for (const side of [-1, 1]) m.columns([-a + w + 1, side * r], [a - w - 1, side * r], 3, 0.4);
  m.drum(0, 0, b * 0.36, STONE, 4);
  m.dome(0, 0, b * 0.31, COPPER, 4);
  m.block(box(a - w * 0.6, a + 2, -4, 4), STONE, 7);
}

/** A figure of bronze on its plinth. */
function drawStatue(m: Mason): void {
  m.disc(0, 0, 4.4, COURT, 0.4);
  m.block(box(-2.6, 2.6, -2.6, 2.6), STONE, 1.4);
  m.block(box(-1.6, 1.6, -1.6, 1.6), STONE_SHADED, 3);
  m.shade(box(-0.6, 0.6, -1.2, 1.2), 9);
  m.dome(0, 0, 1.2, COPPER, 0);
}

/** An oval of steps round the sand, with a way in at each end. */
function drawArena(m: Mason, a: number, b: number): void {
  const oval = (k: number): Local[] =>
    Array.from({ length: 48 }, (_, i): Local => {
      const turn = (i * Math.PI) / 24;
      // The sand is longer than the steps round it would have it.
      return [(a - (1 - k) * b) * Math.cos(turn), k * b * Math.sin(turn)];
    });
  m.block(oval(1), STONE, 10);
  [0.9, 0.78, 0.66].forEach((k, i) => m.flat(oval(k), i % 2 === 0 ? STONE_SHADED : STONE, 0.45));
  m.flat(oval(0.54), SAND, 0.8);
  const [outer, inner] = [oval(0.96), oval(0.56)];
  for (let i = 3; i < 48; i += 6) m.line([outer[i]!, inner[i]!], ink(0.35), 0.7);
  for (const side of [-1, 1])
    m.flat(box(side * (a - b * 0.46), side * (a + 0.4), -2.2, 2.2), SAND, 0.6);
}

/** A round tower on a terrace, its dome open to the sky by a slit. */
function drawObservatory(m: Mason, a: number): void {
  m.block(box(-a, a, -a, a), STONE, 2.4);
  m.flat(box(-a + 1, a - 1, -a + 1, a - 1), COURT, 0.4);
  m.drum(0, 0, a * 0.68, STONE, 13);
  m.dome(0, 0, a * 0.56, COPPER, 5);
  m.line(
    [
      [-a * 0.1, 0],
      [a * 0.56, 0],
    ],
    SOOT,
    1.3,
  );
  for (const along of [-1, 1])
    for (const across of [-1, 1]) m.disc(along * a * 0.8, across * a * 0.8, 1, STONE_SHADED);
}

/** A domed tomb on its plinth, between rows of trees. */
function drawTomb(m: Mason, a: number, b: number): void {
  m.flat(box(-a, a, -b, b), LAWN, 0.6);
  m.line(
    [
      [0, 0],
      [a, 0],
    ],
    COURT,
    2.6,
  );
  m.line(
    [
      [-a * 0.8, 0],
      [a * 0.2, 0],
    ],
    COURT,
    1.6,
  );
  const r = b * 0.56;
  m.slopes(
    box(-r, r, -r, r),
    box(-r * 0.84, r * 0.84, -r * 0.84, r * 0.84),
    [STONE, STONE_SHADED],
    2,
  );
  m.dome(0, 0, r * 0.66, [STONE, STONE_SHADED], 6);
  m.trees(
    [-0.8, -0.4, 0, 0.4, 0.8].flatMap((t) => [
      [t * a, -b * 0.82, 1.3] as const,
      [t * a, b * 0.82, 1.3] as const,
    ]),
  );
}

/** A burial ground: rows of stones in the grass within a low wall. */
function drawGraves(sheet: Sheet, m: Mason, a: number, b: number): void {
  m.flat(box(-a, a, -b, b), GRASS, 0);
  drawRows(sheet, m, a, b);
}

/** The same behind a low wall with a gate, trees in its corners. */
function drawGraveyard(sheet: Sheet, m: Mason, a: number, b: number): void {
  m.block(box(-a, a, -b, b), STONE_SHADED, 1.2);
  m.flat(box(-a + 0.9, a - 0.9, -b + 0.9, b - 0.9), GRASS, 0.3);
  drawRows(sheet, m, a - 1, b - 1);
  m.trees([
    [-a + 3.4, -b + 3.4, 2.6],
    [-a + 3.4, b - 3.4, 2.4],
    [a - 3.4, -b + 3.4, 2.4],
  ]);
}

/** Mounds of earth beside a path, the oldest and highest in the middle, a stone before each. */
function drawMounds(m: Mason, a: number, b: number): void {
  m.line(
    [
      [-a, b * 0.86],
      [a, b * 0.86],
    ],
    COURT,
    2,
  );
  const mounds: [number, number, number][] = [[0, -b * 0.15, Math.min(b * 0.42, 7.5)]];
  const usual = Math.min(b * 0.3, 5.2);
  for (let i = 1; i < 120 && mounds.length < 4 + (a * b) / 60; i++) {
    const [x, y] = m.at(i * 7.3, i * 3.1);
    const r = usual * (0.6 + 0.4 * chanceAt(y, x));
    const u = (chanceAt(x, y) * 2 - 1) * (a - r);
    const v = -b + r + chanceAt(x + 9, y - 4) * (b * 1.7 - 2 * r);
    if (mounds.every(([p, q, o]) => (p - u) ** 2 + (q - v) ** 2 > (o + r + 0.7) ** 2))
      mounds.push([u, v, r]);
  }
  for (const [u, v, r] of mounds) {
    m.disc(u, v, r + 0.5, "#a9b87a", 0.4);
    m.dome(u, v, r, TURF, r * 0.42);
    m.block(box(u - 0.7, u + 0.7, v + r, v + r + 1), STONE, 1.6);
  }
}

/** Bare ground black with ash, the wood stacked for two pyres and a roof for those who wait. */
function drawPyres(m: Mason, a: number, b: number): void {
  m.flat(box(-a, a, -b, b), "#cfc2a0", 0.3);
  for (const [u, v, r] of [
    [-a * 0.45, -b * 0.15, b * 0.42],
    [a * 0.25, b * 0.2, b * 0.38],
  ] as const) {
    m.disc(u, v, r, "#9c8c74", 0);
    m.disc(u, v, r * 0.62, SOOT, 0);
    for (const at of [-1.3, 0, 1.3])
      m.block(box(u - 2.4, u + 2.4, v + at - 0.4, v + at + 0.4), PLANKS_SHADED, 1.4);
    for (const at of [-1.6, 0, 1.6])
      m.block(box(u + at - 0.4, u + at + 0.4, v - 2.1, v + 2.1), PLANKS, 2.2);
  }
  m.roof([a * 0.58, a * 0.94, -b * 0.8, -b * 0.1], [PLANKS, PLANKS_SHADED], { height: 2.6 });
}

/** A round tower without a roof, high above the houses, where the birds come. */
function drawTowerOfBirds(m: Mason, a: number): void {
  m.line(
    [
      [a, 0],
      [a * 1.9, a * 0.2],
    ],
    COURT,
    1.8,
  );
  m.drum(0, 0, a * 0.82, STONE, 8);
  m.disc(0, 0, a * 0.7, STONE_SHADED, 0.6);
  m.disc(0, 0, a * 0.46, COURT, 0.4);
  m.disc(0, 0, a * 0.17, SOOT, 0.4);
  m.block(box(a * 0.74, a * 1.12, -1.3, 1.3), STONE, 4);
}

/** Two paths, and gravestones in rows between them. */
function drawRows(sheet: Sheet, m: Mason, a: number, b: number): void {
  const { c, px } = sheet;
  m.line(
    [
      [-a, 0],
      [a, 0],
    ],
    COURT,
    2.4,
  );
  m.line(
    [
      [0, -b],
      [0, b],
    ],
    COURT,
    2.4,
  );
  const [stones, shadows] = [new Batches(), new Batches()];
  const [apart, rows] = [Math.max(3.4, 5 * px), Math.max(4.6, 6 * px)];
  const [w, d] = [Math.max(0.55, 0.8 * px), Math.max(0.3, 0.6 * px)];
  for (let u = -a + 4; u < a - 2; u += rows)
    for (let v = -b + 3.5; v < b - 2; v += apart) {
      const [x, y] = m.at(u, v);
      if (Math.abs(u) < 2.4 || Math.abs(v) < 2.4 || chanceAt(x, y) > 0.82) continue;
      const stone = [
        m.at(u - d, v - w),
        m.at(u + d, v - w),
        m.at(u + d, v + w),
        m.at(u - d, v + w),
      ];
      stones.add(stone);
      shadows.add(stone, 0.5, 0.65);
    }
  if (sheet.scale > 0.7) shadows.fill(c, ink(0.25));
  stones.fill(c, sheet.scale > 0.7 ? "#e9e2cf" : ink(0.45));
  if (sheet.scale > 1.2) stones.stroke(c, ink(0.55), 0.45 * px);
  m.line(
    [
      [-a, -b],
      [a, -b],
      [a, b],
      [-a, b],
      [-a, -b],
    ],
    ink(0.6),
    Math.max(1.4, 1.5 * px),
  );
  m.line(
    [
      [-a, -b],
      [a, -b],
      [a, b],
      [-a, b],
      [-a, -b],
    ],
    STONE,
    Math.max(0.9, 0.7 * px),
  );
  m.trees([
    [-a + 4, -b + 4, 2.8],
    [a - 5, -b + 5, 3.1],
    [a - 4, b - 5, 2.6],
    [-a + 5, b - 4, 3],
    [a * 0.4, -b + 4, 2.4],
    [-a * 0.36, b - 4, 2.5],
  ]);
}

/** A ring of rough stones on worn grass. */
function drawStones(m: Mason, a: number): void {
  m.disc(0, 0, a * 0.62, "#dfdcae", 0);
  for (let i = 0; i < 11; i++) {
    const turn = i * 0.571;
    const [u, v] = [Math.cos(turn) * a * 0.8, Math.sin(turn) * a * 0.8];
    const chance = chanceAt(...m.at(u, v));
    const [wide, deep] = [1.9 + chance, 1 + 0.5 * chance];
    const stone = [
      [-wide, -deep * 0.7],
      [wide * 0.8, -deep],
      [wide, deep * 0.6],
      [-wide * 0.7, deep],
    ].map(([p, q]) => {
      const [dx, dy] = [Math.cos(turn + 1.57), Math.sin(turn + 1.57)];
      return [u + dx * p! - dy * q!, v + dy * p! + dx * q!] as const;
    });
    m.block(stone, "#c3bdab", 4 + 2 * chance);
  }
}

/** A tall tower with a gallery round its fire. */
function drawLighthouse(m: Mason): void {
  const { c } = m;
  m.block(box(-6.4, 6.4, -6.4, 6.4), STONE_SHADED, 2);
  m.drum(0, 0, 4.8, STONE, 20);
  m.disc(0, 0, 3.7, "#efe6cc");
  const [x, y] = m.at(0, 0);
  const glow = c.createRadialGradient(x, y, 0.4, x, y, 9);
  glow.addColorStop(0, "rgba(255, 214, 110, 0.9)");
  glow.addColorStop(1, "rgba(255, 214, 110, 0)");
  c.beginPath();
  c.arc(x, y, 9, 0, 2 * Math.PI);
  c.fillStyle = glow;
  c.fill();
  m.disc(0, 0, 1.7, "#f2c65a");
}

/** A round mill on its mound, its sails full. */
function drawWindmill(m: Mason, tones: Tones): void {
  const { c, sheet } = m;
  const [x, y] = m.at(0, 0);
  m.disc(0, 0, 7.4, LAWN, 0.25);
  m.drum(0, 0, 3.8, STONE, 9);
  m.cone(0, 0, 3, tones, 0, 10);
  const sails = (dx: number, dy: number, colour: string, edge: string): void => {
    for (let k = 0; k < 4; k++) {
      const turn = 0.5 + (k * Math.PI) / 2;
      const on = (u: number, v: number): Point => [
        x + dx + Math.cos(turn) * u - Math.sin(turn) * v,
        y + dy + Math.sin(turn) * u + Math.cos(turn) * v,
      ];
      c.beginPath();
      sheet.line([on(2, 0.1), on(10, 0.1), on(10, 2.3), on(2, 1.9)], true);
      sheet.fill(colour);
      sheet.stroke(edge, 0.6 * sheet.px);
      c.beginPath();
      sheet.line([on(0, 0), on(10.6, 0)]);
      sheet.stroke(edge, Math.max(0.45, sheet.px));
    }
  };
  sails(3.4, 4.2, ink(0.2), ink(0));
  sails(0, 0, CLOTH, ink(0.75));
  m.disc(0, 0, 0.8, PLANKS_SHADED);
}

/** The side of a building by the river on which the water is. */
function waterside(sheet: Sheet, m: Mason, b: number): 1 | -1 {
  const isWet = waterOf(sheet.plan);
  return isWet(...m.at(0, b + 2.5), 0) ? 1 : -1;
}

/** A wheel in the stream beside a mill. */
function drawWheel(m: Mason, along: number, side: 1 | -1, b: number): void {
  const [from, to] = side > 0 ? [b + 0.3, b + 2.3] : [-b - 2.3, -b - 0.3];
  m.block(box(along - 3.4, along + 3.4, from, to), PLANKS_SHADED, 2);
  if (m.shows(0.9))
    for (let k = -3; k <= 3; k++)
      m.line(
        [
          [along + k, from],
          [along + k, to],
        ],
        ink(0.55),
        0.22,
      );
}

function drawWatermill(sheet: Sheet, m: Mason, a: number, b: number, tones: Tones): void {
  const side = waterside(sheet, m, b);
  drawWheel(m, a * 0.1, side, b);
  m.roof([-a * 0.55, a, -b * 0.8, b * 0.8], tones, { height: 5 });
  m.roof([-a, -a * 0.5, -b * 0.55, b * 0.55], tones, { height: 3 });
}

/** The workshops that a town is known for, each by what it makes. */
function drawWorkshop(
  sheet: Sheet,
  m: Mason,
  a: number,
  b: number,
  good: Good,
  tones: Tones,
): void {
  switch (good) {
    case "cloth":
    case "silk": {
      // A long hall, and lengths of cloth on their frames to dry beside it.
      m.flat(box(-a, a, -b, b), COURT, 0.4);
      m.roof([-a, a, -b, b * 0.18], tones, { hip: 3, height: 6 });
      const dyes = good === "silk" ? ["#b7776a", "#d9b86c", "#a98fa8"] : AWNINGS;
      const n = Math.floor(a / 2.6);
      for (let k = 0; k < n; k++) {
        const at = -a + 2 + k * 5.2;
        m.block(box(at, at + 3.6, b * 0.42, b * 0.86), dyes[k % dyes.length]!, 1.2);
      }
      return;
    }
    case "glass":
      // One great furnace under a square roof, open at the top.
      m.roof([-a, a, -b, b], tones, { hip: b * 0.8, height: 6 });
      m.drum(0, 0, 0.42 * b, STONE, 4);
      m.disc(0, 0, 0.26 * b, SOOT);
      m.disc(0, 0, 0.12 * b, "#e0924e", 0);
      return m.roof([a * 0.45, a, -b * 1.5, -b], tones, { height: 3 });
    case "porcelain":
      // Three kilns like beehives.
      m.flat(box(-a, a, -b, b), COURT, 0.4);
      for (const at of [-0.67, 0, 0.67]) {
        m.dome(at * a, 0, 0.8 * b, ["#dcb48f", "#a97c58"], 6);
        m.disc(at * a, 0, 0.2 * b, SOOT);
      }
      return;
    case "sugar":
      m.roof([-a, 0.42 * a, -b, b], tones, { height: 6 });
      for (const at of [-0.5, 0.52]) {
        m.drum(0.74 * a, at * b, 0.42 * b, STONE, 5);
        m.disc(0.74 * a, at * b, 0.24 * b, SOOT);
      }
      return;
    case "paper":
      // The mill, and the loft where the sheets dry.
      drawWheel(m, -a * 0.45, waterside(sheet, m, b), b);
      m.roof([-a, 0.1 * a, -b, b], tones, { height: 6 });
      m.roof([0.1 * a, a, -0.7 * b, 0.7 * b], [PLANKS, PLANKS_SHADED], { height: 4 });
      return;
    default:
      // A smithy round its yard, with the hearth outside.
      m.flat(box(-a, a, -b, b), COURT, 0.5);
      m.roof([-a, a, -b, 0.05 * b], tones, { height: 5 });
      m.roof([0.45 * a, a, 0.05 * b, b], tones, { across: true, height: 4 });
      m.drum(-0.35 * a, 0.52 * b, 0.32 * b, STONE_SHADED, 2);
      m.disc(-0.35 * a, 0.52 * b, 0.2 * b, SOOT);
      return m.disc(-0.35 * a, 0.52 * b, 0.1 * b, "#e0924e", 0);
  }
}
