import {
  createNoise3D,
  createStreams,
  type Noise3D,
  type Place,
  type World,
} from "@palimpsest/core";
import { globeLines, type GlobeLines } from "./lines.js";
import { groundSites, siteLevel, type GroundSites } from "./sites.js";

/** What the globe is drawn from. */
export interface GlobeFaces {
  /** Of the planet, km. */
  radius: number;
  /** The planet's pictures, and the same ever smaller: each has half as many dots along a side. */
  levels: readonly FaceLevel[];
  paper: Paper;
  lines: GlobeLines;
  /** Where the names of lands and waters may stand. */
  sites: readonly GroundSites[];
}

/**
 * The planet as six square pictures, the sides of a cube seen from its middle, row by row and side
 * after side: x, -x, y, -y, z, -z. Dots are as far apart in angle, so that they are about as wide
 * everywhere. Each side has a rim that shows what lies beyond its edge.
 */
export interface FaceLevel {
  /** Dots along a side, both rims included, and how many of them are rim at each end. */
  size: number;
  rim: number;
  /** A little way out to sea that of the nearest land, then `OPEN_SEA`; `UNCLAIMED` on land without one. */
  province: Uint16Array;
  /** How far the nearest shore is (`shoreDots`): 128 and more on land. */
  shore: Uint8Array;
  /** A `Biome` on land and close to it; farther out how deep the sea is, from `SHALLOW` on. */
  ground: Uint8Array;
  /** Light (more than 128) and shade (less) on the hills, 200 for the whole of either. */
  light: Uint8Array;
}

/** How uneven the paper is that the globe is made of, as six pictures of the same kind. */
export interface Paper {
  size: number;
  rim: number;
  /** Two numbers a dot: pale blotches (over 128) and stains, and how much of the paint is missing. */
  grain: Uint8Array;
}

/** How wide a dot is, in radians. */
export const dotAngle = ({ size, rim }: Pick<FaceLevel, "size" | "rim">): number =>
  Math.PI / 2 / (size - 2 * rim);

export const OPEN_SEA = 65535;
export const UNCLAIMED = 65534;
/** The first number of `ground` that stands for a depth. The last is `DEEPEST_M` down or more. */
export const SHALLOW = 32;
const DEEPEST_M = 6000;

/** One dot in so many along a side is rim, at each end: enough to look around a dot at any zoom. */
export const RIM_SHARE = 64;
/** The smallest level has a rim of so many dots. */
const LEAST_RIM = 2;
/** Close to a shore its distance is kept to a 32nd of a dot, and farther out ever more roughly. */
const EXACT_DOTS = 2;
const FARTHEST_DOTS = 52;
const BEND = 1.7;

/** The distance from the shore that a number of `shore` stands for, in dots; below 0 on water. */
export function shoreDots(code: number): number {
  const a = Math.abs(code - 128);
  const dots =
    a <= 64 ? a / 32 : EXACT_DOTS + (FARTHEST_DOTS - EXACT_DOTS) * ((a - 64) / 63) ** BEND;
  return code < 128 ? -dots : dots;
}

/** What `shore` holds for so many dots, read from a table with this many places a dot. */
const PLACES = 64;
const SHORE_CODES = Uint8Array.from({ length: FARTHEST_DOTS * PLACES + 1 }, (_, i) => {
  const dots = i / PLACES;
  if (dots <= EXACT_DOTS) return Math.round(32 * dots);
  return Math.round(64 + 63 * ((dots - EXACT_DOTS) / (FARTHEST_DOTS - EXACT_DOTS)) ** (1 / BEND));
});
function shoreCode(dots: number): number {
  const code = SHORE_CODES[Math.round(Math.min(FARTHEST_DOTS, Math.abs(dots)) * PLACES)]!;
  return dots < 0 ? 128 - Math.max(1, code) : 128 + code;
}

/** Far from any shore, in `shore`. */
const INLAND = 255;
/** From afar only lakes are shown that are so many dots wide: the ink of its shores fills a smaller one. */
const LEAST_LAKE = 6;
/** The level up to which a water is shown that is never left out. */
const ALWAYS = 255;

/** The axes of each side: the one it faces, and those along its rows and its columns. */
const SIDES = [
  [1, 0, 0, 0, 1, 0, 0, 0, 1],
  [-1, 0, 0, 0, 1, 0, 0, 0, 1],
  [0, 1, 0, 1, 0, 0, 0, 0, 1],
  [0, -1, 0, 1, 0, 0, 0, 0, 1],
  [0, 0, 1, 1, 0, 0, 0, 1, 0],
  [0, 0, -1, 1, 0, 0, 0, 1, 0],
] as const;

/** The dot of a picture that a place lies in: never one of the rims. */
export function dotAt({ size, rim }: Pick<FaceLevel, "size" | "rim">, { x, y, z }: Place): number {
  const [ax, ay, az] = [Math.abs(x), Math.abs(y), Math.abs(z)];
  let [side, a, b] = [z > 0 ? 4 : 5, x / az, y / az];
  if (ax >= ay && ax >= az) [side, a, b] = [x > 0 ? 0 : 1, y / ax, z / ax];
  else if (ay >= az) [side, a, b] = [y > 0 ? 2 : 3, x / ay, z / ay];
  const inner = size - 2 * rim;
  const on = (v: number): number =>
    rim + Math.min(inner - 1, Math.floor((Math.atan(v) / (Math.PI / 2) + 0.5) * inner));
  return (side * size + on(b)) * size + on(a);
}

/** The place in the middle of a dot, on the unit sphere. A dot of a rim lies beyond its side. */
export function placeOfDot({ size, rim }: Pick<FaceLevel, "size" | "rim">, dot: number): Place {
  const tan = (i: number): number =>
    Math.tan((Math.PI / 4) * ((2 * (i + 0.5 - rim)) / (size - 2 * rim) - 1));
  const row = Math.floor(dot / size);
  const [nx, ny, nz, ax, ay, az, bx, by, bz] = SIDES[Math.floor(row / size)]!;
  const [a, b] = [tan(dot % size), tan(row % size)];
  const k = 1 / Math.sqrt(1 + a * a + b * b);
  return {
    x: k * (nx + a * ax + b * bx),
    y: k * (ny + a * ay + b * by),
    z: k * (nz + a * az + b * bz),
  };
}

/** How far a cell counts for what lies around it, in cells. */
const REACH = 2;
/** The sea floor counts as this deep where the hills are lit: a coast must not show the depths. */
const SEA_FLOOR = -60;
/** Dots are looked up in squares of this side, so that what they need stays at hand. */
const BLOCK = 64;
/** A dot at sea belongs to the nearest land's province up to so many dots from it, and to its climate. */
const PROVINCE_DOTS = 8;
const CLIMATE_DOTS = 2.5;

// The hills between the cells, and their light, as `map/atlas/relief.ts` has them.
const LONGEST_KM = 46;
const SHORTEST_DOTS = 2.2;
const DETAIL_LOW = 90;
const DETAIL_HIGH = 2600;
const HILLS_END = 120;
const MOUNTAINS_FULL = 1820;
const EXAGGERATION = 9;
const SHADOW = 1.6;
const LIGHT = 1.41;

/** More than a cell and its neighbours ever are. */
const MOST_AROUND = 64;
/** What a cell and those around it are: land or water (bit 0), and whether both occur (bit 1). */
const LAND = 1;
const COAST = 2;

/** Paints the six sides of a planet, `size` dots along each: a power of 2, and 128 or more. */
export function paintFaces(world: World, size: number): GlobeFaces {
  const { mesh } = world.geography;
  if (mesh.kind !== "round") throw new TypeError("a flat map has no globe");
  let level = blank(size, size / RIM_SHARE);
  const painter = new Painter(world, level);
  for (let side = 0; side < 6; side++) painter.paint(side);
  const levels = [level];
  let { lasts } = painter;
  while (level.rim > LEAST_RIM) {
    [level, lasts] = halved(level, lasts, levels.length);
    levels.push(level);
  }
  const paper = paperOf(size / 4, size / 4 / RIM_SHARE);
  const sites = groundSites(world, siteLevel(levels));
  return { radius: mesh.radius, levels, paper, lines: globeLines(world), sites };
}

function blank(size: number, rim: number): FaceLevel {
  const dots = 6 * size * size;
  return {
    size,
    rim,
    province: new Uint16Array(dots),
    shore: new Uint8Array(dots),
    ground: new Uint8Array(dots),
    light: new Uint8Array(dots),
  };
}

/**
 * The same with a dot for every four: it shows what most of them do, or their mean. `lasts` says of
 * each dot up to which level the water is shown whose shore is the nearest, and `level` which this is.
 */
function halved(from: FaceLevel, lasts: Uint8Array, level: number): [FaceLevel, Uint8Array] {
  const to = blank(from.size / 2, from.rim / 2);
  const toLasts = new Uint8Array(to.shore.length);
  const { province, shore, ground, light } = from;
  const most = (a: number, b: number, c: number, d: number): number => {
    if (a === b || a === c || a === d) return a;
    return b === c || b === d ? b : c === d ? c : a;
  };
  let at = 0;
  for (let row = 0; row < 6 * from.size; row += 2) {
    for (let i = 0; i < from.size; i += 2) {
      const a = row * from.size + i;
      const b = a + 1;
      const c = a + from.size;
      const d = c + 1;
      to.province[at] = most(province[a]!, province[b]!, province[c]!, province[d]!);
      let [sum, nearest, last] = [2, Infinity, ALWAYS];
      for (const dot of [a, b, c, d]) {
        const isGone = lasts[dot]! < level;
        const code = isGone ? INLAND : shore[dot]!;
        sum += code;
        if (isGone || Math.abs(code - 128) >= nearest) continue;
        nearest = Math.abs(code - 128);
        last = lasts[dot]!;
      }
      to.shore[at] = sum >> 2;
      toLasts[at] = last;
      to.light[at] = (light[a]! + light[b]! + light[c]! + light[d]! + 2) >> 2;
      let depth = 0;
      let deep = 0;
      for (const dot of [a, b, c, d]) {
        if (ground[dot]! < SHALLOW) continue;
        depth += ground[dot]!;
        deep++;
      }
      to.ground[at] =
        deep > 2 ? depth / deep : most(ground[a]!, ground[b]!, ground[c]!, ground[d]!);
      at++;
    }
  }
  return [to, toLasts];
}

class Painter {
  /** Per dot of the whole picture up to which level the water is shown whose shore is the nearest. */
  readonly lasts: Uint8Array;
  /** The same per body of water. */
  private readonly bodyLasts: Uint8Array;
  /** Four numbers a cell: where it lies on the unit sphere, and how high. */
  private readonly site: Float32Array;
  private readonly kind: Uint8Array;
  /** One over the square of how far a cell counts. */
  private readonly near: Float32Array;
  /** How wide a dot is, in radians. */
  private readonly dot: number;
  /** Where the dots of a row lie on the plane of their side. */
  private readonly tan: Float64Array;
  private readonly noise: Noise3D;
  private readonly radius: number;

  // Per dot of the side in hand.
  /** From 1, all land, to -1, all water. */
  private readonly share: Float32Array;
  /** m, over the cells around: of land with its hills, of water with its depth. */
  private readonly height: Float32Array;
  /** The nearest cell of land, for dots on land. */
  private readonly cell: Int32Array;
  /** The nearest of the points that the shores go through, and how far it is, squared. */
  private readonly seed: Int32Array;
  private readonly away: Float32Array;
  /** The cell that a dot lies in, and after it its neighbours. */
  private readonly here = {
    count: 0,
    id: new Int32Array(MOST_AROUND),
    /** Three numbers each, on the unit sphere. */
    site: new Float64Array(3 * MOST_AROUND),
    metres: new Float64Array(MOST_AROUND),
    land: new Uint8Array(MOST_AROUND),
  };
  /** Three numbers a point of the shores, and the cell of land beside it. */
  private seeds: number[] = [];
  private seedCell: number[] = [];
  /** Up to which level the water beside it is shown. */
  private seedLasts: number[] = [];

  constructor(
    private readonly world: World,
    private readonly level: FaceLevel,
  ) {
    const { mesh, elevation, isLand } = world.geography;
    if (mesh.kind !== "round") throw new TypeError("a flat map has no globe");
    const { cellCount: n, spaceX, spaceY, spaceZ, radius, area } = mesh;
    const { neighborStart, neighborList } = mesh;
    this.radius = radius;
    this.noise = createNoise3D(createStreams(world.settings.seed)("globe"));
    this.site = new Float32Array(4 * n);
    this.kind = new Uint8Array(n);
    this.near = new Float32Array(n);
    for (let c = 0; c < n; c++) {
      this.site[4 * c] = spaceX[c]! / radius;
      this.site[4 * c + 1] = spaceY[c]! / radius;
      this.site[4 * c + 2] = spaceZ[c]! / radius;
      this.site[4 * c + 3] = elevation[c]!;
      this.near[c] = (radius * radius) / (REACH * REACH * area[c]!);
      let kind = isLand[c]!;
      for (let k = neighborStart[c]!; k < neighborStart[c + 1]!; k++) {
        if (isLand[neighborList[k]!] !== isLand[c]) kind |= COAST;
      }
      this.kind[c] = kind;
    }
    const { size, rim } = level;
    this.dot = dotAngle(level);
    this.lasts = new Uint8Array(level.shore.length).fill(ALWAYS);
    this.bodyLasts = Uint8Array.from(world.geography.waterBodies, ({ kind, areaKm2 }) => {
      const dots = Math.sqrt(areaKm2) / (this.dot * radius);
      return kind === "lake" ? Math.max(0, Math.floor(Math.log2(dots / LEAST_LAKE))) : ALWAYS;
    });
    this.tan = Float64Array.from({ length: size }, (_, i) =>
      Math.tan((Math.PI / 4) * ((2 * (i + 0.5 - rim)) / (size - 2 * rim) - 1)),
    );
    const dots = size * size;
    this.share = new Float32Array(dots);
    this.height = new Float32Array(dots);
    this.cell = new Int32Array(dots);
    this.seed = new Int32Array(dots);
    this.away = new Float32Array(dots);
    this.goTo(0);
  }

  paint(side: number): void {
    this.look(side);
    this.findShores(side);
    this.spread(side);
    this.write(side);
  }

  /** What every dot of a side lies on: found from the last one, by going over to nearer neighbours. */
  private look(side: number): void {
    const { near, kind, tan, share, height, cell, noise, radius, here } = this;
    const { size } = this.level;
    const dotKm = this.dot * radius;
    const [nx, ny, nz, ax, ay, az, bx, by, bz] = SIDES[side]!;
    const { site, metres: deep, land: isLand, id } = here;
    const gaps = new Float64Array(id.length);
    for (let top = 0; top < size; top += BLOCK) {
      for (let left = 0; left < size; left += BLOCK) {
        const wide = Math.min(BLOCK, size - left);
        for (let j = top; j < Math.min(size, top + BLOCK); j++) {
          for (let step = 0; step < wide; step++) {
            const i = left + ((j & 1) === 0 ? step : wide - 1 - step);
            const a = tan[i]!;
            const b = tan[j]!;
            const k = 1 / Math.sqrt(1 + a * a + b * b);
            const x = k * (nx + a * ax + b * bx);
            const y = k * (ny + a * ay + b * by);
            const z = k * (nz + a * az + b * bz);

            // The cell at hand is the first, its neighbours follow.
            for (;;) {
              let next = 0;
              let least = Infinity;
              for (let q = 0; q < here.count; q++) {
                const dx = site[3 * q]! - x;
                const dy = site[3 * q + 1]! - y;
                const dz = site[3 * q + 2]! - z;
                const d = dx * dx + dy * dy + dz * dz;
                gaps[q] = d;
                if (d < least) {
                  least = d;
                  next = q;
                }
              }
              if (next === 0) break;
              this.goTo(id[next]!);
            }

            // The cell and its neighbours count, the nearer the more.
            const c = id[0]!;
            const what = kind[c]!;
            const close = near[c]!;
            let weight = 0;
            let metres = 0;
            let land = 0;
            let nearest = -1;
            let gap = Infinity;
            for (let q = 0; q < here.count; q++) {
              const v = 1 - gaps[q]! * close;
              if (v <= 0) continue;
              const w = v * v * v;
              weight += w;
              metres += w * deep[q]!;
              if (isLand[q] === 0) continue;
              land += w;
              if (gaps[q]! < gap) {
                gap = gaps[q]!;
                nearest = id[q]!;
              }
            }
            const dot = j * size + i;
            const high = metres / weight;
            share[dot] = (what & COAST) === 0 ? (what === LAND ? 1 : -1) : (2 * land) / weight - 1;
            cell[dot] = nearest;
            height[dot] = what === 0 ? high : high + hills(noise, radius, dotKm, x, y, z, high);
          }
        }
      }
    }
  }

  /** Lays the cell `c` and those around it at hand. */
  private goTo(c: number): void {
    const { site, kind, here } = this;
    const { neighborStart, neighborList } = this.world.geography.mesh;
    const floor = kind[c] === 0 ? -Infinity : SEA_FLOOR;
    const first = neighborStart[c]!;
    here.count = neighborStart[c + 1]! - first + 1;
    for (let q = 0; q < here.count; q++) {
      const n = q === 0 ? c : neighborList[first + q - 1]!;
      here.id[q] = n;
      for (let k = 0; k < 3; k++) here.site[3 * q + k] = site[4 * n + k]!;
      here.metres[q] = Math.max(floor, site[4 * n + 3]!);
      here.land[q] = kind[n]! & LAND;
    }
  }

  /** The points where a shore passes between two dots. */
  private findShores(side: number): void {
    const { share, cell, seed, away, tan } = this;
    const { size } = this.level;
    const [nx, ny, nz, ax, ay, az, bx, by, bz] = SIDES[side]!;
    this.seeds = [];
    this.seedCell = [];
    this.seedLasts = [];
    seed.fill(-1);
    away.fill(Infinity);
    const put = (dot: number, id: number, d2: number): void => {
      if (d2 >= away[dot]!) return;
      away[dot] = d2;
      seed[dot] = id;
    };
    const between = (i: number, j: number, i2: number, j2: number): void => {
      const [p, q] = [j * size + i, j2 * size + i2];
      const [s, t] = [share[p]!, share[q]!];
      if (s > 0 === t > 0) return;
      const part = s / (s - t);
      const u = tan[i]! + part * (tan[i2]! - tan[i]!);
      const v = tan[j]! + part * (tan[j2]! - tan[j]!);
      const k = 1 / Math.sqrt(1 + u * u + v * v);
      const land = cell[s > 0 ? p : q]!;
      const id = this.seedCell.push(land) - 1;
      const x = k * (nx + u * ax + v * bx);
      const y = k * (ny + u * ay + v * by);
      const z = k * (nz + u * az + v * bz);
      this.seeds.push(x, y, z);
      this.seedLasts.push(this.lastsBeside(land, x, y, z));
      const across = this.dot ** 2;
      put(p, id, part * part * across);
      put(q, id, (1 - part) * (1 - part) * across);
    };
    for (let j = 0; j < size; j++) {
      for (let i = 0; i < size; i++) {
        if (i + 1 < size) between(i, j, i + 1, j);
        if (j + 1 < size) between(i, j, i, j + 1);
      }
    }
  }

  /** Up to which level the water is shown that a cell of the land has nearest to a place. */
  private lastsBeside(land: number, x: number, y: number, z: number): number {
    const { mesh, isLand, waterBodyOf } = this.world.geography;
    let [body, least] = [-1, Infinity];
    for (let k = mesh.neighborStart[land]!; k < mesh.neighborStart[land + 1]!; k++) {
      const c = mesh.neighborList[k]!;
      if (isLand[c] === 1) continue;
      const [sx, sy, sz] = [this.site[4 * c]!, this.site[4 * c + 1]!, this.site[4 * c + 2]!];
      const d = (sx - x) ** 2 + (sy - y) ** 2 + (sz - z) ** 2;
      if (d < least) [body, least] = [waterBodyOf[c]!, d];
    }
    return body < 0 ? ALWAYS : this.bodyLasts[body]!;
  }

  /** Hands the nearest point of a shore on from dot to dot, down the side and up again. */
  private spread(side: number): void {
    const { seed, away, tan } = this;
    const { size } = this.level;
    const seeds = Float64Array.from(this.seeds);
    const [nx, ny, nz, ax, ay, az, bx, by, bz] = SIDES[side]!;
    const most = (FARTHEST_DOTS * this.dot) ** 2;
    let [x, y, z] = [0, 0, 0];
    const ask = (dot: number, other: number): void => {
      const s = seed[other]!;
      if (s < 0 || s === seed[dot]) return;
      const d =
        (seeds[3 * s]! - x) ** 2 + (seeds[3 * s + 1]! - y) ** 2 + (seeds[3 * s + 2]! - z) ** 2;
      if (d >= away[dot]! || d > most) return;
      away[dot] = d;
      seed[dot] = s;
    };
    for (const down of [1, -1]) {
      for (let row = 0; row < size; row++) {
        const j = down > 0 ? row : size - 1 - row;
        const b = tan[j]!;
        for (const right of [down, -down]) {
          for (let step = 0; step < size; step++) {
            const i = right > 0 ? step : size - 1 - step;
            const dot = j * size + i;
            const before = i - right >= 0 && i - right < size;
            const after = i + right >= 0 && i + right < size;
            const above = row > 0 && right === down ? dot - down * size : -1;
            if (
              (!before || seed[dot - right]! < 0) &&
              (above < 0 ||
                (seed[above]! < 0 &&
                  (!before || seed[above - right]! < 0) &&
                  (!after || seed[above + right]! < 0)))
            )
              continue;
            const a = tan[i]!;
            const k = 1 / Math.sqrt(1 + a * a + b * b);
            x = k * (nx + a * ax + b * bx);
            y = k * (ny + a * ay + b * by);
            z = k * (nz + a * az + b * bz);
            if (before) ask(dot, dot - right);
            if (above < 0) continue;
            ask(dot, above);
            if (before) ask(dot, above - right);
            if (after) ask(dot, above + right);
          }
        }
      }
    }
  }

  /** Turns what was found out into the numbers of the pictures. */
  private write(side: number): void {
    const { share, height, cell, seed, away, tan, kind } = this;
    const { size, province, shore, ground, light } = this.level;
    const { provinceOf } = this.world.provinces;
    const { biome } = this.world.geography;
    const [nx, ny, nz, ax, ay, az, bx, by, bz] = SIDES[side]!;
    const first = side * size * size;
    const steep = EXAGGERATION / 1000 / this.radius;
    for (let j = 0; j < size; j++) {
      const b = tan[j]!;
      for (let i = 0; i < size; i++) {
        const dot = j * size + i;
        const at = first + dot;
        const isLand = share[dot]! > 0;
        const s = seed[dot]!;
        const c = isLand ? cell[dot]! : s < 0 ? -1 : this.seedCell[s]!;
        let dots = s < 0 ? FARTHEST_DOTS : Math.sqrt(away[dot]!) / this.dot;

        // One dot along a row and one along a column lead this way over the ground, and what
        // changes on the way tells how steeply it rises and to where.
        const a = tan[i]!;
        const k2 = 1 / (1 + a * a + b * b);
        const [da, db] = [this.dot * (1 + a * a), this.dot * (1 + b * b)];
        const [aa, bb] = [da * da * k2 * (1 - a * a * k2), db * db * k2 * (1 - b * b * k2)];
        const ab = -da * db * a * b * k2 * k2;
        const det = aa * bb - ab * ab;
        const [west, east] = [i > 0 ? dot - 1 : dot, i + 1 < size ? dot + 1 : dot];
        const [north, south] = [j > 0 ? dot - size : dot, j + 1 < size ? dot + size : dot];
        const [acrossI, acrossJ] = [Math.max(1, east - west), Math.max(1, (south - north) / size)];

        if (dots < 3) {
          // This near a shore is where the land's share runs out.
          const u = (share[east]! - share[west]!) / acrossI;
          const v = (share[south]! - share[north]!) / acrossJ;
          const rise2 = (u * u * bb - 2 * u * v * ab + v * v * aa) / det;
          const straight = Math.abs(share[dot]!) / Math.sqrt(rise2 || 1) / this.dot;
          const trust = Math.min(1, Math.max(0, 2 - straight));
          dots = trust * straight + (1 - trust) * dots;
        }
        shore[at] = shoreCode(isLand ? dots : -dots);
        const last = s < 0 ? ALWAYS : this.seedLasts[s]!;
        this.lasts[at] = last;
        if (c < 0 || (!isLand && dots > PROVINCE_DOTS)) province[at] = OPEN_SEA;
        else province[at] = provinceOf[c]! < 0 ? UNCLAIMED : provinceOf[c]!;
        // A lake has no depths. Where it is left out its place looks as the land beside it.
        const isBeside = c >= 0 && (dots <= CLIMATE_DOTS || last < ALWAYS);
        if (isLand || isBeside) ground[at] = biome[c]!;
        else {
          const deep = Math.sqrt(Math.min(1, Math.max(0, -height[dot]!) / DEEPEST_M));
          ground[at] = SHALLOW + Math.round((255 - SHALLOW) * deep);
        }

        light[at] = 128;
        if (!isLand && (dots > CLIMATE_DOTS || c < 0 || (kind[c]! & COAST) === 0)) continue;
        const u = (height[east]! - height[west]!) / acrossI;
        const v = (height[south]! - height[north]!) / acrossJ;
        const alongI = (steep * da * (u * bb - v * ab)) / det;
        const alongJ = (steep * db * (v * aa - u * ab)) / det;
        const k = Math.sqrt(k2);
        const x = k * (nx + a * ax + b * bx);
        const y = k * (ny + a * ay + b * by);
        const z = k * (nz + a * az + b * bz);
        const out = alongI * a + alongJ * b;
        const gx = k * (alongI * ax + alongJ * bx) - out * k2 * x;
        const gy = k * (alongI * ay + alongJ * by) - out * k2 * y;
        const gz = k * (alongI * az + alongJ * bz) - out * k2 * z;
        const r = Math.sqrt(x * x + y * y) || 1;
        const eastward = (x * gy - y * gx) / r;
        const southward = (z * (x * gx + y * gy)) / r - r * gz;
        const flat = Math.SQRT1_2;
        const lit =
          ((eastward + southward) / 2 + flat) /
            Math.sqrt(1 + eastward * eastward + southward * southward) -
          flat;
        light[at] =
          lit < 0
            ? 128 - Math.round(200 * Math.min(0.62, -lit * SHADOW))
            : 128 + Math.round(200 * Math.min(0.6, lit * LIGHT));
      }
    }
  }
}

/** The hills between the cells, m: low ones everywhere, and high ones where the ground is high. */
function hills(
  noise: Noise3D,
  radius: number,
  dotKm: number,
  x: number,
  y: number,
  z: number,
  metres: number,
): number {
  const high = Math.min(1, Math.max(0, (metres - HILLS_END) / (MOUNTAINS_FULL - HILLS_END)));
  let sum = 0;
  let size = 0.9;
  for (let km = LONGEST_KM; km > SHORTEST_DOTS * dotKm; km /= 2) {
    const k = radius / km;
    sum += size * noise(x * k + km, y * k, z * k);
    size /= 2;
  }
  return (DETAIL_LOW + DETAIL_HIGH * high * high * (3 - 2 * high)) * sum;
}

/** Waves of the paper's blotches and of the paint, each so long and so strong; the planet's radius is 1. */
const BLOTCHES = [
  [0.141, 0.11],
  [0.063, 0.16],
  [0.028, 0.18],
  [0.0135, 0.16],
] as const;
const PIGMENT = [
  [0.173, 0.17],
  [0.09, 0.13],
  [0.036, 0.09],
] as const;
/** The share of the paint that is missing where it is as thick as anywhere (`UNEVEN_MEAN`). */
const PIGMENT_MEAN = 0.36;

/** The same paper for every planet. */
function paperOf(size: number, rim: number): Paper {
  const noise = createNoise3D(createStreams("paper")("globe"));
  const grain = new Uint8Array(12 * size * size);
  const turn = Math.PI / 2 / (size - 2 * rim);
  const tan = Float64Array.from({ length: size }, (_, i) =>
    Math.tan((i + 0.5 - rim) * turn - Math.PI / 4),
  );
  let at = 0;
  for (const [nx, ny, nz, ax, ay, az, bx, by, bz] of SIDES) {
    for (const b of tan) {
      for (const a of tan) {
        const k = 1 / Math.sqrt(1 + a * a + b * b);
        const x = k * (nx + a * ax + b * bx);
        const y = k * (ny + a * ay + b * by);
        const z = k * (nz + a * az + b * bz);
        const sum = (waves: readonly (readonly [number, number])[], shift: number): number =>
          waves.reduce(
            (all, [long, high], i) =>
              all + high * noise(x / long + shift + 7 * i, y / long, z / long),
            0,
          );
        grain[at++] = 128 + Math.round(127 * Math.max(-1, Math.min(1, sum(BLOTCHES, 0.5))));
        const missing = PIGMENT_MEAN + sum(PIGMENT, 50.5);
        grain[at++] = Math.round(255 * Math.max(0, Math.min(1, missing)));
      }
    }
  }
  return { size, rim, grain };
}
