import type { Plan } from "@palimpsest/core";
import type { Bridge } from "./bridges.js";
import { CLOTH, FOAM, PLANKS, PLANKS_SHADED } from "./palette.js";
import { chanceAt, curve, ink, type Point, type Sheet } from "./sheet.js";
import { peopleIn } from "./streets.js";
import { reader } from "./terrain.js";
import { onRiver, waterOf } from "./water.js";

/** A boat: its middle, the way its bow points, its length, m, and whether it is under sail. */
interface Boat {
  at: Point;
  bow: Point;
  long: number;
  isSailing?: boolean;
}

/** Half of a hull from the bow to the stern: along and across, in lengths. */
const HULL: readonly Point[] = [
  [0.5, 0],
  [0.36, 0.08],
  [0.14, 0.135],
  [-0.14, 0.14],
  [-0.38, 0.105],
  [-0.5, 0.05],
];
/** Rivers from here on carry barges, m. */
const BARGES_FROM = 18;

const turned = ([x, y]: Point, angle: number): Point => [
  x * Math.cos(angle) - y * Math.sin(angle),
  x * Math.sin(angle) + y * Math.cos(angle),
];

/** The boats of the year: at the piers, out in the roads, drawn up on the shore, and on the river. */
export function boatsOf(sheet: Sheet, bridges: readonly Bridge[]): Boat[] {
  const { plan, year } = sheet;
  const people = year < plan.end ? peopleIn(sheet) : 0;
  if (people <= 0) return [];
  const { ground, quays } = plan;
  const out: Boat[] = [];
  const depth = reader(ground.sea, ground.cells, plan.half);
  const isAfloat = (x: number, y: number, room: number): boolean =>
    ground.shore && Math.max(Math.abs(x), Math.abs(y)) < plan.half - 20 && depth(x, y) > room;

  const piers = quays.filter((q) => q.from <= year).flatMap((q) => q.piers);
  const busy = 0.3 + Math.min(0.5, people / 16000);
  for (const [a, b] of piers) {
    const pier = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const way: Point = [(b[0] - a[0]) / pier, (b[1] - a[1]) / pier];
    for (const side of [1, -1]) {
      const chance = chanceAt(a[0] + side * 3, a[1]);
      if (chance > busy) continue;
      const long = Math.min(24, pier * (0.42 + 0.5 * chance));
      const off = side * (2.2 + 0.15 * long);
      const along = pier - long / 2 + 1;
      const at: Point = [
        a[0] + way[0] * along - way[1] * off,
        a[1] + way[1] * along + way[0] * off,
      ];
      const heads = chance * 100 - Math.floor(chance * 100) > 0.5 ? 1 : -1;
      if (isAfloat(at[0], at[1], 2)) out.push({ at, bow: [way[0] * heads, way[1] * heads], long });
    }
  }
  if (piers.length > 0) {
    // Ships that wait for a berth, or are on their way.
    const many = Math.min(7, 1 + Math.round(people / 3500));
    const [a, b] = piers[0]!;
    const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
    for (let k = 0; k < 3 * many; k++) {
      if (k % 3 !== 0 && out.length > 4 * many) break;
      const [p, q] = [chanceAt(a[0] + k, a[1]), chanceAt(a[1], a[0] + k)];
      const far = 55 + 230 * p;
      const [dx, dy] = turned([far, 0], angle + (q - 0.5) * 1.9);
      const at: Point = [b[0] + dx, b[1] + dy];
      if (k >= 3 * many || !isAfloat(at[0], at[1], 26)) continue;
      if (out.some((o) => Math.hypot(o.at[0] - at[0], o.at[1] - at[1]) < 40)) continue;
      const bow = turned([1, 0], 6.28 * chanceAt(at[0], at[1]));
      out.push({ at, bow, long: 9 + 13 * q * Math.min(1, people / 6000), isSailing: p > 0.35 });
    }
  }
  if (ground.shore) out.push(...drawnUp(plan, people, depth, waterOf(plan)));
  for (const river of ground.rivers) {
    if (Math.min(river.head, river.width) < BARGES_FROM) continue;
    const { i: near } = onRiver(river, plan.core);
    const share = Math.min(0.55, 0.12 + people / 26000);
    for (let i = Math.max(1, near - 12); i < Math.min(river.line.length - 1, near + 13); i++) {
      const [x, y] = river.line[i]!;
      const chance = chanceAt(x, y);
      if (chance > share || (ground.shore && depth(x, y) > -30)) continue;
      const { flow } = onRiver(river, [x, y]);
      const side = chanceAt(y, x) > 0.5 ? 1 : -1;
      const off = side * (Math.min(river.head, river.width) / 2 - 3.4);
      const at: Point = [x - flow[1] * off, y + flow[0] * off];
      if (bridges.some(({ deck }) => deck.some((p) => Math.hypot(p[0] - x, p[1] - y) < 22)))
        continue;
      out.push({ at, bow: flow, long: 8 + 14 * chance });
    }
  }
  return out;
}

/** Fishing boats on the sand, bow to the sea, near where the place comes closest to it. */
function drawnUp(
  plan: Plan,
  people: number,
  depth: (x: number, y: number) => number,
  isWet: (x: number, y: number, margin: number) => boolean,
): Boat[] {
  const isFishing = plan.manners[0]!.way === "fishing";
  const many = Math.min(isFishing ? 14 : 5, Math.round(people / (isFishing ? 45 : 260)));
  const seaward = (x: number, y: number): Point => {
    const reach = 12;
    const u = depth(x + reach, y) - depth(x - reach, y);
    const v = depth(x, y + reach) - depth(x, y - reach);
    const long = Math.hypot(u, v) || 1;
    return [u / long, v / long];
  };
  const toShore = (x: number, y: number, inland: number): Point => {
    for (let k = 0; k < 14; k++) {
      const off = -inland - depth(x, y);
      const [u, v] = seaward(x, y);
      const step = Math.min(70, Math.max(-70, off));
      [x, y] = [x + u * step, y + v * step];
    }
    return [x, y];
  };
  const start = toShore(plan.core[0], plan.core[1], 6);
  const out: Boat[] = [];
  if (Math.abs(depth(start[0], start[1]) + 6) > 3) return out;
  for (const side of [1, -1]) {
    let [x, y] = start;
    for (let k = 0; out.length < many && k < 26; k++) {
      const [u, v] = seaward(x, y);
      [x, y] = toShore(x - v * side * 7, y + u * side * 7, 6);
      const chance = chanceAt(x, y);
      if (chance > 0.5 || Math.abs(depth(x, y) + 6) > 2 || isWet(x, y, 2)) continue;
      out.push({ at: [x, y], bow: turned([u, v], (chance - 0.25) * 0.9), long: 5 + 4.4 * chance });
    }
  }
  return out;
}

/** Boats from above: the hull, the deck, a mast with its yard, and a sail that is set or furled. */
export function drawBoats(sheet: Sheet, boats: readonly Boat[]): void {
  const { c, px, scale } = sheet;
  for (const { at, bow, long: length, isSailing = false } of boats) {
    if (length < 4 * px || !sheet.sees(at[0], at[1], 40)) continue;
    const long = Math.max(length, 6 * px);
    const on = (u: number, v: number): Point => [
      at[0] + (bow[0] * u - bow[1] * v) * long,
      at[1] + (bow[1] * u + bow[0] * v) * long,
    ];
    const hull = (k: number): Point[] => [
      ...HULL.map(([u, v]) => on(u * k, v * k)),
      ...HULL.slice(1)
        .reverse()
        .map(([u, v]) => on(u * k, -v * k)),
    ];
    const line = (points: readonly Point[], colour: string, width: number): void => {
      c.beginPath();
      sheet.line(points);
      sheet.stroke(colour, width);
    };
    if (isSailing && scale > 0.6)
      for (const side of [1, -1])
        line([on(0.42, side * 0.12), on(-0.5, side * 0.34), on(-1.2, side * 0.52)], FOAM, 0.6 * px);
    c.save();
    c.translate(0.05 * long, 0.06 * long);
    c.beginPath();
    curve(c, hull(1), true);
    sheet.fill("rgba(40, 48, 58, 0.3)");
    c.restore();
    c.beginPath();
    curve(c, hull(1.04), true);
    sheet.fill(PLANKS_SHADED);
    sheet.stroke(ink(0.8), 0.7 * px);
    if (long * scale < 9) continue;
    c.beginPath();
    curve(c, hull(0.78), true);
    sheet.fill(PLANKS);
    if (length < 10) {
      // An open boat, with its benches.
      for (const u of [-0.24, 0, 0.2]) line([on(u, -0.1), on(u, 0.1)], PLANKS_SHADED, 0.05 * long);
      continue;
    }
    line([on(-0.36, 0), on(0.36, 0)], ink(0.22), 0.5 * px);
    if (isSailing) {
      c.beginPath();
      const [a, b] = [on(0.02, -0.27), on(0.02, 0.27)];
      const [belly, back] = [on(0.3, 0), on(0.12, 0)];
      c.moveTo(a[0], a[1]);
      c.quadraticCurveTo(belly[0], belly[1], b[0], b[1]);
      c.quadraticCurveTo(back[0], back[1], a[0], a[1]);
      sheet.fill(CLOTH);
      sheet.stroke(ink(0.6), 0.6 * px);
    } else {
      line([on(0.06, -0.21), on(0.06, 0.21)], ink(0.6), 0.055 * long + 0.8 * px);
      line([on(0.06, -0.2), on(0.06, 0.2)], CLOTH, 0.055 * long);
    }
    c.beginPath();
    c.arc(...on(0.04, 0), 0.022 * long, 0, 2 * Math.PI);
    sheet.fill(ink(0.85));
  }
}
