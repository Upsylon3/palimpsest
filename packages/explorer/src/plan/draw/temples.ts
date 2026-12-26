import { box, type Mason, type Tones, type Work } from "./mason.js";
import { COPPER, COURT, LAWN, STONE, STONE_SHADED } from "./palette.js";

const WALLS: Tones = [STONE, STONE_SHADED];
const PALE = "#ece2c6";

/** A house of worship: `a` and `b` are half its length and half its width, `size` goes from 0 to 2. */
interface Temple {
  m: Mason;
  a: number;
  b: number;
  size: number;
  tones: Tones;
}

/** Every faith builds in a way of its own. */
const FORMS: readonly ((temple: Temple) => void)[] = [cross, domes, rotunda, court, steps];

export function drawTemple(m: Mason, work: Work, tones: Tones): void {
  const [a, b] = [work.long / 2, work.wide / 2];
  if (work.kind === "shrine") return drawShrine(m, b, tones);
  const { size } = work;
  if (size > 0) {
    // Its own ground, with trees along it.
    const [out, side] = [a + (size > 1 ? 7 : 4), b + (size > 1 ? 9 : 4.5)];
    m.flat(box(-out, out, -side, side), size > 1 ? COURT : LAWN, 0.4);
    const n = size > 1 ? 7 : 4;
    m.trees(
      Array.from({ length: n }, (_, i) => ((i + 0.5) / n) * 2 - 1).flatMap((t) => [
        [t * out, 2.2 - side, 1.9] as const,
        [t * out, side - 2.2, 1.9] as const,
      ]),
    );
  }
  FORMS[Math.abs(Math.imul(work.of + 3, 2654435761)) % FORMS.length]!({ m, a, b, size, tones });
}

/** A small roof on its steps between two trees. */
function drawShrine(m: Mason, b: number, tones: Tones): void {
  m.block(box(-b, b, -b, b), PALE, 0.8);
  m.slopes(
    box(-b * 0.82, b * 0.82, -b * 0.82, b * 0.82),
    box(-b * 0.7, b * 0.7, -b * 0.7, b * 0.7),
    WALLS,
    0.8,
  );
  m.cone(0, 0, b * 0.72, tones, 5, 4);
  m.disc(0, 0, 0.4, PALE);
  m.trees([
    [-b * 0.2, -b * 1.5, 2.2],
    [b * 0.1, b * 1.5, 2.5],
  ]);
}

/** A long nave with aisles and arms, towers before it and a round end behind. */
function cross({ m, a, b, size, tones }: Temple): void {
  const nave = b * (size === 0 ? 0.72 : 0.44);
  if (size === 0) {
    m.roof([-a, a, -nave, nave], tones);
    m.block(box(a - 3, a, -1.5, 1.5), STONE, 6);
    return m.cone(a - 1.5, 0, 1.6, COPPER, 0, 4);
  }
  const tower = size === 1 ? nave * 0.8 : nave * 0.72;
  const crossing = -a * 0.28;
  m.cone(-a + nave, 0, nave * 0.98, tones, 5, 10);
  m.roof([-a + nave, a - 1, -b * 0.74, b * 0.74], tones, { height: 4, hip: 1.5 });
  // Buttresses along the aisles.
  for (const side of [-1, 1])
    m.columns([-a * 0.1, side * b * 0.78], [a * 0.8, side * b * 0.78], 5.5, 0.6);
  m.roof([crossing - nave, crossing + nave, -b, b], tones, { across: true, height: 7 });
  m.roof([-a + nave, a - 1.5, -nave, nave], tones, { height: 8 });
  if (size === 1) {
    m.block(box(a - 2 * tower, a, -tower, tower), STONE, 12);
    return m.cone(a - tower, 0, tower * 1.12, tones, 0, 4);
  }
  m.block(m.ring(crossing, 0, nave * 0.86, 8), STONE, 13);
  m.cone(crossing, 0, nave * 0.8, COPPER, 0, 8);
  for (const side of [-1, 1]) {
    const across = side * (nave + tower * 0.42);
    m.block(box(a - 2 * tower, a, across - tower, across + tower), STONE, 16);
    m.cone(a - tower, across, tower * 1.1, COPPER, 0, 4);
  }
}

/** A square hall under domes, with slender towers at its corners. */
function domes({ m, a, b, size, tones }: Temple): void {
  const [back, front] = [size === 0 ? -b : -a * 0.62, size === 0 ? b : a * 0.62];
  const dome: Tones = size > 1 ? COPPER : tones;
  if (size > 0) {
    // A forecourt behind an arcade, with a basin.
    m.block(box(front - 1, a, -b * 0.86, b * 0.86), STONE, 2.5);
    m.flat(box(front - 1, a - 2, -b * 0.86 + 2, b * 0.86 - 2), COURT, 0.5);
    m.columns([a - 2, -b * 0.7], [a - 2, b * 0.7], 3, 0.45);
    m.disc((front + a) / 2 - 1, 0, 0.14 * b, "#a9bfbf");
  }
  m.block(box(back, front, -b, b), PALE, 6);
  m.crenels(box(back + 0.7, front - 0.7, -b + 0.7, b - 0.7));
  const middle = (back + front) / 2;
  const small = b * 0.17;
  if (size > 0)
    for (const side of [-1, 1])
      for (let k = 0; k < 5; k++)
        m.dome(back + ((k + 0.5) / 5) * (front - back), side * (b - 1.5 * small), small, dome, 2);
  if (size > 1) for (const end of [-1, 1]) m.dome(middle + end * b * 0.72, 0, b * 0.36, dome, 4);
  m.dome(middle, 0, b * 0.6, dome, 9);
  const towers = [
    [front, -b],
    [front, b],
    [back, -b],
    [back, b],
  ] as const;
  for (const [along, across] of towers.slice(0, 2 ** size)) {
    const r = Math.max(1.3, b * 0.12);
    m.drum(along, across, r, STONE, 17);
    m.cone(along, across, r * 0.8, dome, 0, 8);
  }
}

/** A round hall in a ring of columns, at the end of an avenue. */
function rotunda({ m, a, b, size, tones }: Temple): void {
  const at = size > 1 ? -a + 1.15 * b : 0;
  const dome: Tones = size > 1 ? COPPER : tones;
  if (size > 0) {
    m.flat(box(at, a, -b * 0.22, b * 0.22), PALE, 0.5);
    m.roof([at + b * 0.6, at + b * 1.5, -b * 0.42, b * 0.42], tones, { height: 5 });
    m.columns([at + b * 1.56, -b * 0.4], [at + b * 1.56, b * 0.4], b * 0.2, 0.6);
  }
  if (size > 1)
    for (const side of [-1, 1]) {
      m.cone(a - 4, side * b * 0.8, 3.4, tones, 4, 4);
      m.trees([0.3, 0.5, 0.7].map((t) => [t * a, side * b * 0.52, 2] as const));
    }
  m.drum(at, 0, b * 1.12, STONE_SHADED, 1.2);
  m.disc(at, 0, b * 1.05, STONE, 0.4);
  m.disc(at, 0, b * 0.97, PALE, 0.4);
  if (m.shows(1.2)) {
    const many = size > 1 ? 26 : 16;
    for (const [along, across] of m.ring(at, 0, b * 0.88, many))
      m.disc(along, across, 0.62, STONE, 0.7);
  }
  m.dome(at, 0, b * 0.76, dome, 8);
}

/** A walled court with galleries, a gate before it, and a hall of two roofs at its end. */
function court({ m, a, b, size, tones }: Temple): void {
  m.block(box(-a, a, -b, b), STONE, 3);
  m.flat(box(-a + 1.2, a - 1.2, -b + 1.2, b - 1.2), COURT, 0.5);
  const gallery = Math.min(5, b * 0.34);
  if (size > 0)
    for (const side of [-1, 1]) {
      const [l, r] = side < 0 ? [-b, -b + gallery] : [b - gallery, b];
      m.roof([-a, a, l, r], tones, { height: 3 });
    }
  const hall = Math.min(a * 0.72, b * 1.25);
  const hip = Math.min(hall, b) * 0.4;
  m.roof([-a - 1, -a - 1 + hall, -b * 0.94, b * 0.94], tones, { across: true, hip, height: 6 });
  m.roof(
    [-a - 1 + hall * 0.24, -a - 1 + hall * 0.76, -b * 0.6, b * 0.6],
    size > 1 ? COPPER : tones,
    {
      across: true,
      hip: hip * 0.6,
      height: 4,
    },
  );
  if (size === 0) return;
  const gate = Math.min(3.4, b * 0.4);
  m.roof([a - gate, a + gate * 0.6, -b * 0.42, b * 0.42], tones, {
    across: true,
    hip: 1.4,
    height: 5,
  });
  const yard = (-a + hall + a - gate) / 2;
  m.disc(yard, 0, Math.min(2.2, b * 0.18), "#a9bfbf");
  const tree = b * 0.38;
  m.trees([
    [yard - 5, -tree, 2],
    [yard - 5, tree, 2],
    [yard + 5, -tree, 2],
    [yard + 5, tree, 2],
  ]);
}

/** A hill of steps with a stair up to a small house. */
function steps({ m, a, b, size, tones }: Temple): void {
  const reach = Math.min(a, b * (size > 1 ? 1.45 : 1.2));
  let many = 2 + size + (size > 1 ? 1 : 0);
  while (many > 2 && !m.shows((reach * 0.72) / many)) many--;
  const rise = (reach * 0.72) / many;
  for (let k = 0; k < many; k++) {
    const [r, top] = [reach - k * rise, reach - k * rise - rise * 0.42];
    m.slopes(box(-r, r, -r, r), box(-top, top, -top, top), WALLS, 2.4);
  }
  const last = reach - many * rise;
  const stair = reach * 0.17;
  m.flat(box(last, reach + 1.5, -stair, stair), PALE, 0.7);
  if (m.shows(0.9))
    for (let at = last + 0.9; at < reach + 1.5; at += 0.9)
      m.line(
        [
          [at, -stair],
          [at, stair],
        ],
        "rgba(58, 44, 30, 0.22)",
        0.18,
      );
  m.block(box(-last, last, -last, last), PALE, 3);
  m.cone(0, 0, last * 1.12, size > 1 ? COPPER : tones, 3, 4);
}
