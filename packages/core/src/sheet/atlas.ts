import { arcKm } from "../geometry/arc";
import type { RoundMeshData } from "../geometry/mesh";
import { away2, kmApart, middleOf, onGround, surfaceKm2, type Place } from "../geometry/place";
import { dsin } from "../math/dmath";
import { IndexedMinHeap } from "../util/min-heap";
import type { World } from "../world/types";
import { Flattener, offSheet, type Frame } from "./frame";

/** One sheet of a planet: a land, or a part of one, with what lies round it. */
export interface SheetPlan extends Frame {
  /** The provinces that open on this sheet, ascending. */
  provinces: Int32Array;
}

export interface Atlas {
  /** The largest lands first. All are equally large, so that all are drawn at the same scales. */
  plans: SheetPlan[];
  /** Per cell of the planet the sheet whose lands lie nearest; NO_SHEET where no frame reaches. */
  sheetOf: Uint8Array;
}

export const NO_SHEET = 255;

// All in shares of the planet's radius, or of its surface.
/** The side of a sheet, 6,000 km on a planet as large as the Earth. A larger one would bend its shapes. */
const SIDE = 0.94;
/** The room between the lands of a sheet and its rim, 250 km. */
const ROOM = 0.0392;
/** A smaller land, 1.5 million km², has no sheet of its own where another has room for it. */
const SMALL_LAND = 0.003;
/** What lies this far from the middle, in radians, is on no sheet. */
const TOO_FAR = 1.5;
/** So often the middle of a sheet moves to where its lands reach the least far from it. */
const ROUNDS = 12;

const gap2 = (a: Place, b: Place): number =>
  (a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y) + (a.z - b.z) * (a.z - b.z);

/** The number of the place nearest to `p`. */
function nearest(p: Place, places: readonly Place[]): number {
  let best = 0;
  for (let i = 1; i < places.length; i++) {
    if (gap2(p, places[i]!) < gap2(p, places[best]!)) best = i;
  }
  return best;
}

/**
 * The sheets of a planet. Every province is on one, whole. A land that fits a sheet with room
 * around it has its own; a larger one is divided among as few as can be, and a small one goes with
 * the nearest that has room for it.
 */
export function planAtlas(world: World): Atlas {
  const { mesh } = world.geography;
  if (mesh.kind !== "round") throw new TypeError("a flat map has no sheets");
  const { radius } = mesh;
  const { provinces } = world.provinces;
  const side = SIDE * radius;
  /** How far from the middle of a sheet its lands may reach to each side. */
  const most = side / 2 - Math.max(ROOM * radius, 2 * world.settings.spacing);

  // Each province as a circle.
  const middles = provinces.map(({ cells }) => middleOf(mesh, cells));
  const reach = provinces.map(({ id, cells }) => {
    let far = 0;
    for (const c of cells) far = Math.max(far, away2(mesh, middles[id]!, c));
    return arcKm(Math.sqrt(far), radius);
  });

  /** The middle of some provinces, by the land they have. */
  const middleOfAll = (ids: readonly number[]): Place => {
    let [x, y, z] = [0, 0, 0];
    for (const id of ids) {
      const { areaKm2 } = provinces[id]!;
      x += areaKm2 * middles[id]!.x;
      y += areaKm2 * middles[id]!.y;
      z += areaKm2 * middles[id]!.z;
    }
    return onGround(mesh, x, y, z);
  };
  /** How far some provinces reach to each side of a sheet with this middle, km. */
  const boxOf = (middle: Place, ids: readonly number[]) => {
    const flat = new Flattener({ middle, width: 0, height: 0 }, radius);
    const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
    for (const id of ids) {
      flat.put(middles[id]!.x, middles[id]!.y, middles[id]!.z);
      const angle = (flat.km + reach[id]!) / radius;
      const r = angle > TOO_FAR ? Infinity : (reach[id]! * angle) / (dsin(angle) || 1);
      box.left = Math.min(box.left, flat.x - r);
      box.top = Math.min(box.top, flat.y - r);
      box.right = Math.max(box.right, flat.x + r);
      box.bottom = Math.max(box.bottom, flat.y + r);
    }
    return { ...box, half: Math.max(-box.left, -box.top, box.right, box.bottom) };
  };
  /** The place from which some provinces reach the least far to any side, and how far that is. */
  const centre = (ids: readonly number[]): { middle: Place; half: number } => {
    let middle = middleOfAll(ids);
    let best = { middle, half: Infinity };
    for (let round = 0; round < ROUNDS; round++) {
      const { left, top, right, bottom, half } = boxOf(middle, ids);
      if (half < best.half) best = { middle, half };
      if (half === Infinity) break;
      const to = { x: (left + right) / 2, y: (top + bottom) / 2 };
      middle = offSheet({ middle, width: 0, height: 0 }, radius, to);
    }
    return best;
  };
  /** Divides some provinces into so many parts, or fewer: round middles as far apart as can be. */
  const divide = (ids: readonly number[], count: number): number[][] => {
    let points = [middleOfAll(ids)];
    while (points.length < count) {
      const gap = (id: number): number =>
        gap2(middles[id]!, points[nearest(middles[id]!, points)]!);
      points.push(middles[ids.reduce((a, b) => (gap(b) > gap(a) ? b : a))]!);
    }
    let parts: number[][] = [];
    for (let round = 0; round < ROUNDS; round++) {
      const near: number[][] = points.map(() => []);
      for (const id of ids) near[nearest(middles[id]!, points)]!.push(id);
      parts = near.filter((part) => part.length > 0);
      points = parts.map(middleOfAll);
    }
    return parts;
  };

  const sheets: { middle: Place; ids: number[] }[] = [];
  /** Puts a small land on the nearest sheet with room for it, if there is one. */
  const findsRoom = (land: readonly number[]): boolean => {
    const gapTo = ({ ids }: { ids: number[] }): number => {
      let least = Infinity;
      for (const a of ids)
        for (const b of land) least = Math.min(least, gap2(middles[a]!, middles[b]!));
      return least;
    };
    let [home, least]: [number[] | undefined, number] = [undefined, Infinity];
    for (const sheet of sheets) {
      if (boxOf(sheet.middle, land).half > most) continue;
      const gap = gapTo(sheet);
      if (gap < least) [home, least] = [sheet.ids, gap];
    }
    home?.push(...land);
    return home !== undefined;
  };

  const lands = new Map<number, { ids: number[]; km2: number }>();
  for (const { id, landmass, areaKm2 } of provinces) {
    const land = lands.get(landmass) ?? { ids: [], km2: 0 };
    land.ids.push(id);
    land.km2 += areaKm2;
    lands.set(landmass, land);
  }
  for (const { ids, km2 } of [...lands.values()].sort((a, b) => b.km2 - a.km2)) {
    if (km2 < SMALL_LAND * surfaceKm2(mesh) && findsRoom(ids)) continue;
    for (let count = 1; ; count++) {
      const parts = divide(ids, count).map((part) => ({ ids: part, ...centre(part) }));
      if (count < ids.length && parts.some(({ half }) => half > most)) continue;
      sheets.push(...parts);
      break;
    }
  }
  if (sheets.length > NO_SHEET) throw new RangeError("a planet has too many lands");
  const plans = sheets.map(({ middle, ids }): SheetPlan => ({
    middle,
    width: side,
    height: side,
    provinces: Int32Array.from(ids).sort(),
  }));
  return { plans, sheetOf: sheetsOver(world, mesh, plans) };
}

/** The sheet of each cell: that of the nearest land, or where its frame ends another that reaches there. */
function sheetsOver(world: World, mesh: RoundMeshData, plans: readonly SheetPlan[]): Uint8Array {
  const { cellCount, neighborStart, neighborList, spaceX, spaceY, spaceZ } = mesh;
  const { provinceOf, provinces } = world.provinces;
  const sheetOfProvince = new Uint8Array(provinces.length);
  plans.forEach((plan, i) => {
    for (const p of plan.provinces) sheetOfProvince[p] = i;
  });
  const sheetOf = new Uint8Array(cellCount).fill(NO_SHEET);
  const km = new Float64Array(cellCount).fill(Infinity);
  const next = new IndexedMinHeap(cellCount);
  for (let c = 0; c < cellCount; c++) {
    if (provinceOf[c]! < 0) continue;
    sheetOf[c] = sheetOfProvince[provinceOf[c]!]!;
    km[c] = 0;
    for (let k = neighborStart[c]!; k < neighborStart[c + 1]!; k++) {
      if (provinceOf[neighborList[k]!]! < 0) next.set(c, 0);
    }
  }
  while (next.size > 0) {
    const c = next.pop();
    for (let k = neighborStart[c]!; k < neighborStart[c + 1]!; k++) {
      const nb = neighborList[k]!;
      if (km[nb] === 0) continue;
      const far = km[c]! + kmApart(mesh, c, nb);
      if (far >= km[nb]!) continue;
      km[nb] = far;
      sheetOf[nb] = sheetOf[c]!;
      next.set(nb, far);
    }
  }

  const flats = plans.map((plan) => new Flattener(plan, mesh.radius));
  /** How far a cell lies from the middle of a sheet, km; Infinity where that has ended. */
  const kmFrom = (sheet: number, c: number): number => {
    const flat = flats[sheet]!;
    flat.put(spaceX[c]!, spaceY[c]!, spaceZ[c]!);
    return flat.isInside() ? flat.km : Infinity;
  };
  for (let c = 0; c < cellCount; c++) {
    if (provinceOf[c]! >= 0 || kmFrom(sheetOf[c]!, c) < Infinity) continue;
    sheetOf[c] = NO_SHEET;
    let least = Infinity;
    for (let i = 0; i < plans.length; i++) {
      const far = kmFrom(i, c);
      if (far < least) [sheetOf[c], least] = [i, far];
    }
  }
  return sheetOf;
}
