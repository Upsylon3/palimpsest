import { isFarm, type Plan } from "@palimpsest/core";
import { BEDS, GARDEN, YARD } from "./palette.js";
import { Roofs, type House, type Lot } from "./roofs.js";
import { Batches, chanceAt, ink, type Point, type Sheet } from "./sheet.js";
import { CITY, peopleIn } from "./streets.js";

/** How long the outline of a lost house is shown, years: after a disaster, and in a dead place. */
const TRACE = 25;
const RUIN = 150;
/** From which scale on gardens have beds and trees, CSS px per metre. */
const GARDENS_FROM = 0.9;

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

/** The four numbers from 0 to 1 that vary what is on a plot. */
const picksOf = (plan: Plan, i: number): readonly [number, number, number, number] => {
  const pick = plan.lotPick[i]!;
  const at = (bits: number): number => ((pick >>> bits) & 255) / 255;
  return [at(0), at(8), at(16), at(24)];
};

/**
 * What is built on a plot, in the manner of its quarter. The plot's own number varies it. Says how
 * far back from the street it reaches.
 */
function build(roofs: Roofs, plan: Plan, i: number, lot: Lot): number {
  const manner = plan.manners[plan.lotManner[i]!]!;
  const { roof } = manner;
  const [r0, r1, r2, r3] = picksOf(plan, i);
  const { front, depth } = lot;
  const setback = manner.setback * r2;
  const shade = chanceAt(lot.x, lot.y);
  const add = (house: Omit<House, "shade" | "chance">, other = 0): void =>
    roofs.add(lot, roof, {
      ...house,
      shade: (shade + other) % 1,
      chance: (r1 * 7 + r3 + other) % 1,
    });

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
    return depth;
  }

  // A tower to hold out in, with a low house against it.
  if (farm && manner.way === "hills") {
    const tower = 5.6 + 2.2 * r0;
    const side = r1 < 0.5 ? -1 : 1;
    const wide = Math.min(front - tower - 1.5, 7 + 5 * r2);
    const deep = 6 + 3 * r3;
    const at = wide > 4 ? (-side * wide) / 2 : 0;
    if (wide > 4)
      add({
        along: (side * tower) / 2,
        back: setback + 1 + deep / 2,
        wide,
        deep,
        ridgeAlong: wide > deep,
      });
    roofs.addTower(lot, roof, at, setback + 1 + tower / 2, tower, shade);
    if (depth <= deep + 15 || r0 <= 0.4) return setback + deep + 2;
    const back = setback + deep + 9;
    add({ along: side * front * 0.18, back, wide: 7 + 3 * r2, deep: 5, ridgeAlong: true }, 0.3);
    return back + 3;
  }

  // One long house of logs, and a store on posts.
  if (farm && manner.way === "forest") {
    const short = 6.4 + 1.6 * r0;
    const room = (manner.gable ? depth : front) * 0.82;
    const long = Math.min(room, short * manner.aspect * 1.2);
    const [wide, deep] = manner.gable ? [short, long] : [long, short];
    const along = (r2 - 0.5) * (front - wide) * 0.6;
    add({ along, back: setback + 1.5 + deep / 2, wide, deep, ridgeAlong: !manner.gable });
    const store = 3.2 + r1;
    const beside = (along > 0 ? -1 : 1) * (front / 2 - store);
    const clear = Math.abs(beside - along) > (wide + store) / 2 + 1;
    const back = clear ? setback + 5 + 8 * r3 : setback + deep + 5 + store;
    if (back + store < depth)
      add({ along: beside, back, wide: store, deep: store, ridgeAlong: false }, 0.4);
    return setback + deep + 3;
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
      const chance = chanceAt(k + r0, r1);
      roofs.addRound(lot, roof, along, back, 2.4 + 1.6 * chance, (shade + 0.3 * chance) % 1);
    }
    return depth * 0.78;
  }

  // A farm: the house by the street, a barn along the side, a shed across the yard.
  if (farm) {
    const short = 6 + 2.5 * r0;
    const long = Math.min(front * 0.86, short * (1.3 + manner.aspect * 0.55));
    const gable = manner.gable ? r1 < 0.85 : r1 < 0.15;
    const wide = gable ? short : long;
    const deep = gable ? Math.min(long, depth * 0.6) : short;
    const along = (r2 - 0.5) * (front - wide) * 0.8;
    let reach = setback + 1 + deep;
    add({ along, back: setback + 1 + deep / 2, wide, deep, ridgeAlong: !gable });
    if (depth <= deep + 18) return reach;
    const barn = 5.5 + 2 * r1;
    const barnLong = 8 + 8 * r3;
    if (r0 > 0.35) {
      const side = (along > 0 ? -1 : 1) * (front / 2 - barn / 2 - 0.6);
      const room = Math.min(barnLong, depth - deep * 0.6 - 6);
      const back = setback + 4 + deep * 0.6 + barnLong / 2;
      add({ along: side, back, wide: barn, deep: room, ridgeAlong: false }, 0.35);
      reach = Math.max(reach, back + room / 2);
    }
    if (manner.court > 0.25 || r2 > 0.6) {
      const back = Math.min(depth - 4, setback + deep + 10 + barn / 2 + 5 * r1);
      const wideness = Math.min(front * 0.7, barnLong);
      add({ along: 0, back, wide: wideness, deep: barn, ridgeAlong: true }, 0.6);
      reach = Math.max(reach, back + barn / 2);
    }
    return reach;
  }

  // A town house, round a court or with a wing behind it.
  let wide = front * (1 - manner.gap * (0.45 + 0.6 * r0));
  let along = (r1 - 0.5) * (front - wide);
  if (manner.way === "hills" && r3 < 0.32 && wide > 10) {
    const tower = 4.6 + 1.6 * r1;
    const side = r0 < 0.5 ? -1 : 1;
    const at = along + (side * (wide - tower)) / 2;
    roofs.addTower(lot, roof, at, setback + tower / 2, tower, shade);
    wide -= tower;
    along -= (side * tower) / 2;
  }
  if (r3 > 1 - manner.court && front > 8 && depth > 14) {
    const deep = Math.min(depth * 0.94, wide * 1.35);
    const wing = Math.min(wide, deep) * 0.29;
    const side = wide / 2 - wing / 2;
    const sides = {
      back: setback + deep / 2,
      wide: wing,
      deep: deep - 2 * wing,
      ridgeAlong: false,
    };
    const ends = { along, wide, deep: wing, ridgeAlong: true };
    add({ ...sides, along: along - side });
    add({ ...sides, along: along + side });
    add({ ...ends, back: setback + wing / 2 });
    add({ ...ends, back: setback + deep - wing / 2 });
    const room = Math.min(wide, deep) - 2 * wing;
    if (r2 > 0.45 && room > 3.4)
      roofs.addTree(lot.at(along, setback + deep / 2), 0.36 * room, (r2 * 5) % 1);
    return setback + deep;
  }
  const wanted = manner.gable
    ? Math.max(9, wide * manner.aspect)
    : Math.max(7.5, wide / manner.aspect);
  const deep = Math.max(6, Math.min(depth * 0.78, wanted, 17));
  let reach = setback + deep;
  if (depth > deep + 8 && r2 < 0.75) {
    const wing = wide * (0.35 + 0.2 * r1);
    const long = Math.min(depth - deep - 1, 5 + 14 * r3);
    const side = ((r0 > 0.5 ? 1 : -1) * (wide - wing)) / 2;
    const back = setback + deep + long / 2;
    add({ along: along + side, back, wide: wing, deep: long, ridgeAlong: false });
    reach += r3 < 0.4 ? long : 0;
  }
  add({ along, back: setback + deep / 2, wide, deep, ridgeAlong: !manner.gable });
  return reach;
}

/** The gardens behind the houses: beds side by side, and a tree or two at the back. */
function plant(
  roofs: Roofs,
  beds: Batches[],
  lot: Lot,
  picks: readonly number[],
  from: number,
): void {
  const { front, depth, at } = lot;
  const [r0, r1, r2] = picks as [number, number, number];
  const room = depth - from - 3;
  if (room < 3 || front < 5) return;
  const f = front / 2 - 1;
  if (r2 < 0.72) {
    const many = Math.min(5, Math.floor(room / 2.5));
    const start = from + 1.6 + r0 * Math.max(0, room - many * 2.5);
    const [left, right] = [-f + r1 * f * 0.5, f - r0 * f * 0.5];
    for (let k = 0; k < many; k++) {
      const back = start + k * 2.5;
      beds[Math.floor(chanceAt(lot.x + k, lot.y) * beds.length)]!.add([
        at(left, back),
        at(right, back),
        at(right, back + 1.7),
        at(left, back + 1.7),
      ]);
    }
  }
  if (r1 > 0.42)
    roofs.addTree(at(f - 1.6 - r0 * f, depth - 2.6), Math.min(2.3, 1.3 + r0), (r1 * 9) % 1);
  if (r2 > 0.6) roofs.addTree(at(-f + 1.8, depth - 3 - 2 * r1), 1.5 + 0.8 * r1, (r2 * 9) % 1);
}

/** The plots and houses that stand in the year, and the outlines of those lately lost. */
export function drawHouses(sheet: Sheet): void {
  const { c, plan, px, year, scale } = sheet;
  const standing = new Map<number, Lot>();
  const lost = new Map<number, Lot>();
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
    (stands ? standing : lost).set(id, lot);
  }

  const greens = peopleIn(sheet) > CITY ? 0.38 : 0.78;
  const [gardens, yards] = [new Batches(), new Batches()];
  const beds = BEDS.map(() => new Batches());
  const roofs = new Roofs(scale);
  for (const [id, lot] of standing) {
    const reach = build(roofs, plan, id, lot);
    // A camp has no gardens: its tents stand on the grass.
    if (isFarm(plan, id) && plan.manners[plan.lotManner[id]!]!.way === "herding") continue;
    const { at, front, depth } = lot;
    const f = front / 2;
    const picks = picksOf(plan, id);
    const isGreen = chanceAt(lot.y, lot.x) < greens;
    (isGreen ? gardens : yards).add([at(-f, 0), at(f, 0), at(f, depth), at(-f, depth)]);
    if (isGreen && scale > GARDENS_FROM) plant(roofs, beds, lot, picks, reach);
  }
  yards.fill(c, YARD);
  gardens.fill(c, GARDEN);
  beds.forEach((batches, i) => batches.fill(c, BEDS[i]!));
  if (scale > 0.6)
    for (const plots of [yards, gardens])
      plots.stroke(c, "rgba(104, 78, 46, 0.42)", Math.min(0.6 * px, 0.5));
  roofs.draw(sheet);

  c.beginPath();
  for (const [id, { at, front, depth }] of lost) {
    // Not under a new house.
    if (standing.has(id)) continue;
    const f = front * 0.35;
    const back = Math.min(depth * 0.6, 9);
    sheet.line([at(-f, 1), at(f, 1), at(f, back), at(-f, back)], true);
  }
  c.setLineDash([2 * px, 2 * px]);
  sheet.stroke(ink(0.5), sheet.fine(0.7));
  c.setLineDash([]);
}
