import { isFarm, type Plan } from "@palimpsest/core";
import { chanceAt, drawBeasts, ink, type Point, type Sheet } from "./sheet.js";

/** Each kind of roof on the side the light falls on, and on the other. */
const ROOFS: Record<Plan["manners"][number]["roof"], readonly [string, string]> = {
  thatch: ["#d8b97e", "#b8955a"],
  tile: ["#cf8a68", "#a9634a"],
  slate: ["#b3b0a8", "#8a8984"],
  mud: ["#e3c69a", "#c5a274"],
  shingle: ["#bd9a70", "#977551"],
};
/** Felt in the light and in the shade, the walls of tower houses, the planks of boats. */
const FELT = ["#f1ead8", "#d3c8ad"] as const;
const STONE = "#cdbf9f";
const PLANK = "#b9986a";
/** Yards and gardens; in a city they are mostly trodden. */
const GARDEN = "#dfdcb2";
const YARD = "#e6d8b4";
const CITY = 6000;

/** How long the outline of a lost house is shown, years: after a disaster, and in a dead place. */
const TRACE = 25;
const RUIN = 150;

/** A plot, and the point of it `along` its front from the middle and `back` from the street. */
interface Lot {
  x: number;
  y: number;
  front: number;
  depth: number;
  at(along: number, back: number): Point;
}

function lotOf({ lots }: Plan, i: number): Lot {
  const [x, y, ux, uy, front, depth] = lots.subarray(i * 6, i * 6 + 6) as unknown as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  const at = (along: number, back: number): Point => [
    x + ux * along - uy * back,
    y + uy * along + ux * back,
  ];
  return { x, y, front, depth, at };
}

/** How many outlines one path holds: many small paths are drawn far sooner than one with them all. */
const BATCH = 60;

/** Outlines that are drawn alike. */
class Batches {
  readonly paths: Path2D[] = [];
  private count = 0;

  add(points: readonly Point[], dx = 0, dy = 0): void {
    if (this.count % BATCH === 0) this.paths.push(new Path2D());
    this.count++;
    const path = this.paths.at(-1)!;
    points.forEach(([x, y], i) =>
      i === 0 ? path.moveTo(x + dx, y + dy) : path.lineTo(x + dx, y + dy),
    );
    path.closePath();
  }
}

/** The outlines of many roofs, gathered by colour. */
class Roofs {
  private readonly edges = new Batches();
  private readonly shadows = new Batches();
  private readonly sides = new Map<string, Batches>();
  private readonly fences = new Batches();
  private readonly beasts: Point[] = [];

  /** A house on a plot: its middle, its size along the street and away from it, and its ridge. */
  add(
    lot: Lot,
    roof: keyof typeof ROOFS,
    along: number,
    back: number,
    wide: number,
    deep: number,
    ridgeAlong: boolean,
  ): void {
    const [w, d] = [wide / 2, deep / 2];
    const a = lot.at(along - w, back - d);
    const b = lot.at(along + w, back - d);
    const e = lot.at(along + w, back + d);
    const f = lot.at(along - w, back + d);
    this.outline([a, b, e, f], 1.3, 1.6);
    const half = (p: Point, q: Point): Point => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    const [one, two]: [Point[], Point[]] = ridgeAlong
      ? [
          [a, b, half(b, e), half(f, a)],
          [half(f, a), half(b, e), e, f],
        ]
      : [
          [a, half(a, b), half(e, f), f],
          [half(a, b), b, e, half(e, f)],
        ];
    // The light comes from the north-west, as it does on the map.
    const facing = (side: Point[]): number => side[0]![0] + side[0]![1] + side[2]![0] + side[2]![1];
    const oneLit = facing(one) < facing(two);
    this.side(ROOFS[roof][0]).add(oneLit ? one : two);
    this.side(ROOFS[roof][1]).add(oneLit ? two : one);
  }

  /** A round hut. */
  addRound(lot: Lot, roof: keyof typeof ROOFS, along: number, back: number, r: number): void {
    const round = Array.from({ length: 10 }, (_, i) =>
      lot.at(along + Math.cos(i * 0.628) * r, back + Math.sin(i * 0.628) * r),
    );
    this.outline(round, 1.1, 1.3);
    this.side(ROOFS[roof][0]).add(round);
  }

  /** A felt tent, half in the shade, with the smoke hole at its top. */
  addTent(lot: Lot, along: number, back: number, r: number): void {
    const [x, y] = lot.at(along, back);
    const ring = (from: number, count: number, k: number): Point[] =>
      Array.from({ length: count }, (_, i) => {
        const turn = ((i + from) * Math.PI) / 8;
        return [x + Math.cos(turn) * r * k, y + Math.sin(turn) * r * k];
      });
    this.outline(ring(0, 16, 1), 1.1, 1.3);
    this.side(FELT[0]).add(ring(0, 16, 1));
    this.side(FELT[1]).add(ring(-2, 9, 1));
    this.edges.add(ring(0, 16, 0.2));
  }

  /** A fold: a ring of hurdles with animals in it. */
  addFold(lot: Lot, along: number, back: number, r: number, turned: number): void {
    const [x, y] = lot.at(along, back);
    this.fences.add(
      Array.from({ length: 14 }, (_, i): Point => [
        x + Math.cos(i * 0.4488) * r,
        y + Math.sin(i * 0.4488) * r,
      ]),
    );
    const many = 5 + Math.floor(r);
    for (let k = 0; k < many; k++) {
      const turn = k * 2.4 + turned * 6;
      const far = r * 0.78 * Math.sqrt((k + 0.5) / many);
      this.beasts.push([x + Math.cos(turn) * far, y + Math.sin(turn) * far]);
    }
  }

  /** A tower house: walls of stone round a small roof, and the long shadow of its height. */
  addTower(lot: Lot, roof: keyof typeof ROOFS, along: number, back: number, wide: number): void {
    const box = (k: number): Point[] => {
      const r = (wide / 2) * k;
      return [
        lot.at(along - r, back - r),
        lot.at(along + r, back - r),
        lot.at(along + r, back + r),
        lot.at(along - r, back + r),
      ];
    };
    this.outline(box(1), 3.2, 3.9);
    this.side(STONE).add(box(1));
    this.side(ROOFS[roof][1]).add(box(0.55));
    this.edges.add(box(0.55));
  }

  /** A boat drawn up on land. */
  addBoat(lot: Lot, along: number, back: number, long: number): void {
    const hull = [
      [0, -0.5],
      [0.14, -0.22],
      [0.17, 0.08],
      [0.1, 0.42],
      [-0.1, 0.42],
      [-0.17, 0.08],
      [-0.14, -0.22],
    ].map(([a, b]) => lot.at(along + a! * long, back + b! * long));
    this.outline(hull, 0.7, 0.8);
    this.side(PLANK).add(hull);
  }

  draw(sheet: Sheet): void {
    const { c, scale, px } = sheet;
    if (scale > 0.25) {
      c.fillStyle = ink(0.3);
      for (const path of this.shadows.paths) c.fill(path);
    }
    for (const [colour, { paths }] of this.sides) {
      c.fillStyle = colour;
      for (const path of paths) c.fill(path);
    }
    c.strokeStyle = ink(scale > 1 ? 0.85 : 0.35 + 0.5 * scale);
    c.lineWidth = scale < 0.5 ? Math.min(0.8 * px, 0.45 * px + 0.2) : 0.8 * px;
    for (const path of this.edges.paths) c.stroke(path);
    c.setLineDash([1.6 * px, 1.1 * px]);
    for (const path of this.fences.paths) c.stroke(path);
    c.setLineDash([]);
    if (scale > 0.45) drawBeasts(sheet, this.beasts);
  }

  private side(colour: string): Batches {
    let side = this.sides.get(colour);
    if (side === undefined) this.sides.set(colour, (side = new Batches()));
    return side;
  }

  private outline(points: Point[], dx: number, dy: number): void {
    this.edges.add(points);
    this.shadows.add(points, dx, dy);
  }
}

/** What is built on a plot, in the manner of its quarter. The plot's own number varies it. */
function build(roofs: Roofs, plan: Plan, i: number, lot: Lot): void {
  const manner = plan.manners[plan.lotManner[i]!]!;
  const { roof } = manner;
  const pick = plan.lotPick[i]!;
  const [r0, r1, r2, r3] = [0, 8, 16, 24].map((bits) => ((pick >>> bits) & 255) / 255) as [
    number,
    number,
    number,
    number,
  ];
  const { front, depth } = lot;
  const setback = manner.setback * r2;

  const farm = isFarm(plan, i);
  // A camp: tents before the fold where the herd stands at night.
  if (farm && manner.way === "herding") {
    const r = Math.min(front * 0.27, depth * 0.2, 8.5);
    const fold = depth * 0.62;
    const reach = Math.min(r + 5, front / 2 - 2.5);
    roofs.addFold(lot, 0, fold, r, r0);
    const tents = 2 + Math.floor(r1 * 3.4);
    for (let k = 0; k < tents; k++) {
      const turn = Math.PI * (1.12 + (0.76 * (k + 0.5)) / tents);
      const back = Math.max(4, fold + Math.sin(turn) * (r + 5));
      roofs.addTent(lot, Math.cos(turn) * reach, back, 2.5 + 1.1 * chanceAt(k + r0, r1));
    }
    return;
  }

  // A tower to hold out in, with a low house against it.
  if (farm && manner.way === "hills") {
    const tower = 5.6 + 2.2 * r0;
    const side = r1 < 0.5 ? -1 : 1;
    const wide = Math.min(front - tower - 1.5, 7 + 5 * r2);
    const deep = 6 + 3 * r3;
    const at = wide > 4 ? (-side * wide) / 2 : 0;
    if (wide > 4)
      roofs.add(lot, roof, (side * tower) / 2, setback + 1 + deep / 2, wide, deep, wide > deep);
    roofs.addTower(lot, roof, at, setback + 1 + tower / 2, tower);
    if (depth > deep + 15 && r0 > 0.4)
      roofs.add(lot, roof, side * front * 0.18, setback + deep + 9, 7 + 3 * r2, 5, true);
    return;
  }

  // One long house of logs, and a store on posts.
  if (farm && manner.way === "forest") {
    const short = 6.4 + 1.6 * r0;
    const room = (manner.gable ? depth : front) * 0.82;
    const long = Math.min(room, short * manner.aspect * 1.2);
    const [wide, deep] = manner.gable ? [short, long] : [long, short];
    const along = (r2 - 0.5) * (front - wide) * 0.6;
    roofs.add(lot, roof, along, setback + 1.5 + deep / 2, wide, deep, !manner.gable);
    const store = 3.2 + r1;
    const beside = (along > 0 ? -1 : 1) * (front / 2 - store);
    const clear = Math.abs(beside - along) > (wide + store) / 2 + 1;
    const back = clear ? setback + 5 + 8 * r3 : setback + deep + 5 + store;
    if (back + store < depth) roofs.add(lot, roof, beside, back, store, store, false);
    return;
  }

  // A boat behind the house of whoever fishes.
  const { shore, rivers } = plan.ground;
  if (manner.way === "fishing" && (shore || rivers.length > 0) && r0 > 0.4 && depth > 20)
    roofs.addBoat(lot, (r1 - 0.5) * front * 0.5, depth - 5.5, 5.4 + 2.8 * r2);

  // Round huts about a yard.
  if (farm && r3 < manner.round) {
    const huts = 3 + Math.floor(r1 * 4);
    for (let k = 0; k < huts; k++) {
      const turn = (k / huts) * 6.28 + r2 * 6;
      const along = Math.cos(turn) * front * 0.27;
      const back = depth * 0.42 + Math.sin(turn) * Math.min(depth, front) * 0.27;
      roofs.addRound(lot, roof, along, back, 2.4 + 1.6 * chanceAt(k + r0, r1));
    }
    return;
  }

  // A farm: the house by the street, a barn along the side, a shed across the yard.
  if (farm) {
    const short = 6 + 2.5 * r0;
    const long = Math.min(front * 0.86, short * (1.3 + manner.aspect * 0.55));
    const gable = manner.gable ? r1 < 0.85 : r1 < 0.15;
    const wide = gable ? short : long;
    const deep = gable ? Math.min(long, depth * 0.6) : short;
    const along = (r2 - 0.5) * (front - wide) * 0.8;
    roofs.add(lot, roof, along, setback + 1 + deep / 2, wide, deep, !gable);
    if (depth <= deep + 18) return;
    const barn = 5.5 + 2 * r1;
    const barnLong = 8 + 8 * r3;
    if (r0 > 0.35) {
      const side = (along > 0 ? -1 : 1) * (front / 2 - barn / 2 - 0.6);
      const room = Math.min(barnLong, depth - deep * 0.6 - 6);
      roofs.add(lot, roof, side, setback + 4 + deep * 0.6 + barnLong / 2, barn, room, false);
    }
    if (manner.court > 0.25 || r2 > 0.6) {
      const back = Math.min(depth - 4, setback + deep + 10 + barn / 2 + 5 * r1);
      roofs.add(lot, roof, 0, back, Math.min(front * 0.7, barnLong), barn, true);
    }
    return;
  }

  // A town house, round a court or with a wing behind it.
  let wide = front * (1 - manner.gap * (0.45 + 0.6 * r0));
  let along = (r1 - 0.5) * (front - wide);
  if (manner.way === "hills" && r3 < 0.32 && wide > 10) {
    const tower = 4.6 + 1.6 * r1;
    const side = r0 < 0.5 ? -1 : 1;
    roofs.addTower(lot, roof, along + (side * (wide - tower)) / 2, setback + tower / 2, tower);
    wide -= tower;
    along -= (side * tower) / 2;
  }
  if (r3 > 1 - manner.court && front > 8 && depth > 14) {
    const deep = Math.min(depth * 0.94, wide * 1.35);
    const wing = Math.min(wide, deep) * 0.29;
    const side = wide / 2 - wing / 2;
    roofs.add(lot, roof, along, setback + wing / 2, wide, wing, true);
    roofs.add(lot, roof, along, setback + deep - wing / 2, wide, wing, true);
    roofs.add(lot, roof, along - side, setback + deep / 2, wing, deep - 2 * wing, false);
    roofs.add(lot, roof, along + side, setback + deep / 2, wing, deep - 2 * wing, false);
    return;
  }
  const wanted = manner.gable
    ? Math.max(9, wide * manner.aspect)
    : Math.max(7.5, wide / manner.aspect);
  const deep = Math.max(6, Math.min(depth * 0.78, wanted, 17));
  roofs.add(lot, roof, along, setback + deep / 2, wide, deep, !manner.gable);
  if (depth > deep + 8 && r2 < 0.75) {
    const wing = wide * (0.35 + 0.2 * r1);
    const long = Math.min(depth - deep - 1, 5 + 14 * r3);
    const side = ((r0 > 0.5 ? 1 : -1) * (wide - wing)) / 2;
    roofs.add(lot, roof, along + side, setback + deep + long / 2, wing, long, false);
  }
}

/** The plots and houses that stand in the year, and the outlines of those lately lost. */
export function drawHouses(sheet: Sheet): void {
  const { c, plan, px, year, scale } = sheet;
  const standing: [number, Lot][] = [];
  const lost: Lot[] = [];
  for (let i = 0; i < plan.houseLot.length; i++) {
    const from = plan.houseFrom[i]!;
    const to = plan.houseTo[i]!;
    const stands = from <= year && to > year;
    const burnt = plan.houseEnd[i]! >= 0 && to <= year && to > year - TRACE;
    const ruined = year >= plan.end && to === plan.end && year < plan.end + RUIN;
    if (!stands && !burnt && !ruined) continue;
    const id = plan.houseLot[i]!;
    const lot = lotOf(plan, id);
    if (!sheet.sees(lot.x, lot.y, 80)) continue;
    if (stands) standing.push([id, lot]);
    else lost.push(lot);
  }

  const plots = new Batches();
  for (const [id, { at, front, depth }] of standing) {
    // A camp has no gardens: its tents stand on the grass.
    if (isFarm(plan, id) && plan.manners[plan.lotManner[id]!]!.way === "herding") continue;
    const f = front / 2;
    plots.add([at(-f, 0), at(f, 0), at(f, depth), at(-f, depth)]);
  }
  const people = plan.people[Math.max(0, year - plan.founded)] ?? 0;
  c.fillStyle = people > CITY ? YARD : GARDEN;
  for (const path of plots.paths) c.fill(path);
  c.strokeStyle = ink(0.2);
  c.lineWidth = 0.5 * px;
  if (scale > 0.45) for (const path of plots.paths) c.stroke(path);

  const roofs = new Roofs();
  for (const [id, lot] of standing) build(roofs, plan, id, lot);
  roofs.draw(sheet);

  c.beginPath();
  for (const { at, front, depth } of lost) {
    const f = front * 0.35;
    const back = Math.min(depth * 0.6, 9);
    sheet.line([at(-f, 1), at(f, 1), at(f, back), at(-f, back)], true);
  }
  c.setLineDash([2 * px, 2 * px]);
  sheet.stroke(ink(0.55), 0.7 * px);
  c.setLineDash([]);
}
