import { Biome, createStreams, type FlatWorld, type Polyline } from "@palimpsest/core";
import { baseScale, maxTileLevel, TILE_SIZE, tileSizeKm, type TileKey } from "../tiles.js";
import { SegmentGrid } from "./seg-grid.js";
import type { Glyph, GlyphKind } from "./scene.js";

/** Elevation (m) from which a cell is drawn as a mountain, and from which as a hill. */
const MOUNTAIN_FROM = 1500;
const HILL_FROM = 400;

/** The least distance (device px) between two glyphs at a tile level. */
export const GLYPH_SPACING_PX = 14;
/** Clear paper kept between a glyph's footprint and a coast or a river (device px). */
const EDGE_MARGIN_PX = 2;
/** No glyph reaches farther than this from its point (device px, ink included). */
export const MAX_GLYPH_EXTENT_PX = 16;
/** From this scale (device px per km) on, a forest, hill or marsh cell offers three glyphs, not one. */
export const DENSE_FROM_PX_PER_KM = 3;
/** The extra candidates a dense cell offers. */
const DENSE_EXTRA = 2;
/** Mountains grow from 6 px at 1500 m to 14 px at the world's highest peak. */
const MOUNTAIN_MIN_PX = 6;
const MOUNTAIN_MAX_PX = 14;

/** Bare ground (device px) round a volcano, whose own mark is drawn over the borders. */
const VOLCANO_ROOM_PX = 20;

/** Rivers and shores the glyphs keep off, in km. A river carries the first level it is drawn at. */
export interface GlyphObstacles {
  shores: readonly Polyline[];
  rivers: ReadonlyArray<{ points: Float64Array; level: number }>;
}

/** How far a glyph reaches from its point, in device px. */
export interface GlyphExtent {
  left: number;
  right: number;
  up: number;
  down: number;
}

/** Half-width in px of a mountain of the given size (0..1). */
export function mountainHalfWidthPx(size: number): number {
  return MOUNTAIN_MIN_PX + (MOUNTAIN_MAX_PX - MOUNTAIN_MIN_PX) * size;
}

/** Which way a tree pair leans, from the glyph's rank: the pair's second tree is at +5 or -5 px. */
export function leansLeft(g: Glyph): boolean {
  return Math.floor(g.rank * 1024) % 2 === 1;
}

/** The box in device px (ink included) that a glyph draws inside, relative to its point. */
export function glyphExtent(g: Glyph): GlyphExtent {
  switch (g.kind) {
    case "mountain": {
      const s = mountainHalfWidthPx(g.size);
      return { left: s + 1, right: s + 1, up: s + 1, down: 0.55 * s + 1 };
    }
    case "hill":
      return { left: 5, right: 5, up: 3, down: 2 };
    case "broadleaf":
    case "conifer":
      return leansLeft(g)
        ? { left: 8, right: 4, up: 4, down: 8 }
        : { left: 4, right: 8, up: 4, down: 8 };
    case "palm":
      return leansLeft(g)
        ? { left: 10, right: 6, up: 6, down: 8 }
        : { left: 5, right: 11, up: 6, down: 8 };
    case "grass":
      return { left: 5, right: 5, up: 4, down: 3 };
    case "marsh":
      return { left: 8, right: 7, up: 6, down: 4 };
    case "dunes":
      return { left: 8, right: 8, up: 6, down: 4 };
    case "ice":
      return { left: 5, right: 5, up: 5, down: 4 };
  }
}

function footprintRadiusPx(kind: GlyphKind, size: number): number {
  return kind === "mountain" ? mountainHalfWidthPx(size) : 8;
}

/**
 * The rank of a glyph from its draw: mountains first, then forests, marshes, dunes and ice, then
 * hills, each tier in the random order of its draws. At the coarse levels, where only one glyph in
 * many survives, the ranges and woods then win over the hills, which cover most of the land and
 * would otherwise read as a uniform stipple.
 */
function rankOf(kind: GlyphKind, drawn: number): number {
  if (kind === "mountain") return 0.3 * drawn;
  if (kind === "hill" || kind === "grass") return 0.6 + 0.4 * drawn;
  return 0.3 + 0.3 * drawn;
}

/** The kind of glyph a cell gets, or null. */
function kindOf(elevation: number, biome: number): GlyphKind | null {
  if (elevation >= MOUNTAIN_FROM) return "mountain";
  if (elevation >= HILL_FROM) return "hill";
  if (biome === Biome.Ice || biome === Biome.Alpine) return "ice";
  if (biome === Biome.Taiga) return "conifer";
  if (biome === Biome.TemperateForest) return "broadleaf";
  if (biome === Biome.TropicalForest) return "palm";
  if (biome === Biome.TemperateGrassland || biome === Biome.Savanna) return "grass";
  if (biome === Biome.Wetland) return "marsh";
  if (biome === Biome.Desert) return "dunes";
  return null;
}

/** Whether a kind fills in at close zoom: woods, hills and marshes, which cover ground evenly. */
function fillsIn(kind: GlyphKind): boolean {
  return kind !== "mountain" && kind !== "grass" && kind !== "dunes" && kind !== "ice";
}

/**
 * One candidate per dry cell, jittered inside its cell, in a fixed draw order (cells ascending,
 * the same four numbers from the "glyphs" stream for every cell, so a change in one cell's
 * terrain moves no other glyph). The kind follows elevation, then biome. The rank decides who is
 * kept first when two glyphs crowd each other.
 *
 * A forest, hill or marsh cell offers two more candidates of its kind, from the "glyphs-dense"
 * stream (eight numbers for every cell), that may be kept only from the first level of at least
 * `DENSE_FROM_PX_PER_KM`: close in, where a cell spans many glyph spacings, the ground is filled
 * rather than dotted. They are tried after every single candidate, so they only fill the room
 * the others leave.
 *
 * Each glyph is given the first tile level at which it is drawn, `level`; it is drawn at every
 * finer one. The levels are built from coarse to fine: level 0 is a greedy pass in rank order
 * that keeps a glyph only if no kept one lies within the level's spacing, and level z + 1 starts
 * from every glyph kept at z and adds more the same way, so the spacing holds at every level and
 * a glyph never disappears as you zoom in. With `obstacles`, a glyph is held back until its
 * footprint (constant in px, so shrinking in km as you zoom in) fits on dry land: clear of every
 * shore, and for a mountain, of every river drawn from that level on.
 */
export function placeGlyphs(
  world: Pick<FlatWorld, "geography" | "settings">,
  obstacles?: GlyphObstacles,
): Glyph[] {
  const g = world.geography;
  const mesh = g.mesh;
  const n = mesh.cellCount;
  const dims = { width: mesh.width, height: mesh.height };
  const streams = createStreams(world.settings.seed);
  const rng = streams("glyphs");
  const dense = streams("glyphs-dense");

  let maxElevation = MOUNTAIN_FROM + 1;
  for (let c = 0; c < n; c++) {
    if (g.isLand[c] === 1 && g.elevation[c]! > maxElevation) maxElevation = g.elevation[c]!;
  }

  const shores = new SegmentGrid(20, mesh.width, mesh.height);
  const rivers = new SegmentGrid(20, mesh.width, mesh.height);
  if (obstacles) {
    for (const l of obstacles.shores) shores.addPolyline(l.points, l.closed);
    for (const r of obstacles.rivers) rivers.addPolyline(r.points, false, r.level);
  }

  const maxLevel = maxTileLevel(dims);
  const scaleAt = (z: number): number => baseScale(dims) * 2 ** z;
  // Beyond this a shore is far enough at level z: a candidate kept only from z on looks no farther.
  const farthest = (z: number): number => (MAX_GLYPH_EXTENT_PX + EDGE_MARGIN_PX) / scaleAt(z);
  let denseLevel = 0;
  while (denseLevel <= maxLevel && scaleAt(denseLevel) < DENSE_FROM_PX_PER_KM) denseLevel++;

  const glyphs: Glyph[] = [];
  const shoreGap: number[] = []; // km to the nearest shore, Infinity beyond `farthest(from)`
  const fromLevel: number[] = []; // the first level a candidate may be kept at
  const offer = (c: number, kind: GlyphKind, draws: number[], from: number): void => {
    const [pick, ua, ub, drawn] = draws as [number, number, number, number];
    // A point of the cell: a uniform point of one of the triangles that the site makes with the
    // cell's edges (the cell is convex).
    const first = mesh.polygonStart[c]!;
    const m = mesh.polygonStart[c + 1]! - first;
    const k = Math.min(m - 1, Math.floor(pick * m));
    const sx = mesh.x[c]!;
    const sy = mesh.y[c]!;
    const v0 = first + k;
    const v1 = first + ((k + 1) % m);
    const r1 = Math.sqrt(ua);
    const x = sx + r1 * ((1 - ub) * (mesh.polygonX[v0]! - sx) + ub * (mesh.polygonX[v1]! - sx));
    const y = sy + r1 * ((1 - ub) * (mesh.polygonY[v0]! - sy) + ub * (mesh.polygonY[v1]! - sy));

    let gap = Infinity;
    if (obstacles) {
      // The point must be on the same side of every shore as the cell's site.
      if (shores.crosses(sx, sy, x, y)) return;
      gap = shores.nearestDistance(x, y, farthest(from));
    }
    const size =
      kind === "mountain"
        ? Math.min(1, (g.elevation[c]! - MOUNTAIN_FROM) / (maxElevation - MOUNTAIN_FROM))
        : 0.5;
    glyphs.push({ kind, x, y, size, rank: rankOf(kind, drawn), level: maxLevel + 1 });
    shoreGap.push(gap);
    fromLevel.push(from);
  };
  for (let c = 0; c < n; c++) {
    // Always the same draws, whether or not the cell gets a glyph.
    const draws = [rng.next(), rng.next(), rng.next(), rng.next()];
    const extra: number[][] = [];
    for (let e = 0; e < DENSE_EXTRA; e++) {
      extra.push([dense.next(), dense.next(), dense.next(), dense.next()]);
    }
    if (g.isLand[c] !== 1 || g.hydrology.lakeOf[c]! >= 0) continue;
    const kind = kindOf(g.elevation[c]!, g.biome[c]!);
    if (kind === null) continue;
    offer(c, kind, draws, 0);
    if (fillsIn(kind) && denseLevel <= maxLevel) {
      for (const d of extra) offer(c, kind, d, denseLevel);
    }
  }

  const reach = (i: number, z: number): number =>
    (footprintRadiusPx(glyphs[i]!.kind, glyphs[i]!.size) + EDGE_MARGIN_PX) / scaleAt(z);
  const fits = (i: number, z: number): boolean => {
    const need = reach(i, z);
    if (shoreGap[i]! < need) return false;
    const gl = glyphs[i]!;
    if (gl.kind !== "mountain" || !obstacles) return true;
    // A river first drawn at level L is there from L on: from the glyph's own level on, it must
    // keep clear of the river as measured at the later of the two levels.
    let ok = true;
    rivers.forEachNear(gl.x, gl.y, need, (d, level) => {
      if (d < reach(i, Math.max(z, level))) ok = false;
    });
    return ok;
  };

  // Candidates that cannot fit even at the deepest level are never drawn.
  let waiting: number[] = [];
  for (let i = 0; i < glyphs.length; i++) if (shoreGap[i]! >= reach(i, maxLevel)) waiting.push(i);
  waiting.sort(
    (a, b) => fromLevel[a]! - fromLevel[b]! || glyphs[a]!.rank - glyphs[b]!.rank || a - b,
  );

  const kept: number[] = [];
  const volcanoes = Array.from(g.volcanoes, (c) => [mesh.x[c]!, mesh.y[c]!] as const);
  for (let z = 0; z <= maxLevel; z++) {
    const spacing = GLYPH_SPACING_PX / scaleAt(z);
    const room = VOLCANO_ROOM_PX / scaleAt(z);
    const grid = new Map<number, number[]>();
    const keyOf = (v: number): number => Math.floor(v / spacing);
    const add = (i: number): void => {
      const key = keyOf(glyphs[i]!.x) * 262144 + keyOf(glyphs[i]!.y);
      const list = grid.get(key);
      if (list === undefined) grid.set(key, [i]);
      else list.push(i);
    };
    const crowded = (i: number): boolean => {
      const { x, y } = glyphs[i]!;
      if (volcanoes.some(([vx, vy]) => (vx - x) ** 2 + (vy - y) ** 2 < room ** 2)) return true;
      const gx = keyOf(x);
      const gy = keyOf(y);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          for (const j of grid.get((gx + dx) * 262144 + gy + dy) ?? []) {
            const ex = glyphs[j]!.x - x;
            const ey = glyphs[j]!.y - y;
            if (ex * ex + ey * ey < spacing * spacing) return true;
          }
        }
      }
      return false;
    };
    for (const i of kept) add(i);
    const rest: number[] = [];
    for (const i of waiting) {
      if (fromLevel[i]! <= z && fits(i, z) && !crowded(i)) {
        glyphs[i]!.level = z;
        add(i);
        kept.push(i);
      } else rest.push(i);
    }
    waiting = rest;
  }
  return glyphs.filter((gl) => gl.level <= maxLevel);
}

/** Back to front: by y, then x and rank, so that every tile stacks the same glyphs the same way. */
export function compareGlyphs(a: Glyph, b: Glyph): number {
  return a.y - b.y || a.x - b.x || a.rank - b.rank;
}

const BUCKETS_PER_SIDE = 32;

/**
 * The glyphs in a bucket grid, each bucket sorted by first level, so a tile reads only the
 * buckets it touches and, in each, only the glyphs drawn at its level.
 */
export class GlyphIndex {
  private readonly size: number;
  private readonly nx: number;
  private readonly ny: number;
  private readonly buckets: Glyph[][];

  constructor(
    glyphs: readonly Glyph[],
    private readonly world: { width: number; height: number },
  ) {
    this.size = Math.max(world.width, world.height) / BUCKETS_PER_SIDE;
    this.nx = Math.ceil(world.width / this.size);
    this.ny = Math.ceil(world.height / this.size);
    this.buckets = Array.from({ length: this.nx * this.ny }, () => []);
    for (const g of [...glyphs].sort((a, b) => a.level - b.level)) {
      this.buckets[this.bucketOf(g.x, g.y)]!.push(g);
    }
  }

  private bucketOf(x: number, y: number): number {
    const gx = Math.max(0, Math.min(this.nx - 1, Math.floor(x / this.size)));
    const gy = Math.max(0, Math.min(this.ny - 1, Math.floor(y / this.size)));
    return gy * this.nx + gx;
  }

  /** The glyphs of the tile's level whose footprint meets the tile, in no particular order. */
  forTile(key: TileKey): Glyph[] {
    const scale = baseScale(this.world) * 2 ** key.z;
    const km = tileSizeKm(key.z, this.world);
    const left = key.tx * km;
    const top = key.ty * km;
    const reach = MAX_GLYPH_EXTENT_PX / scale;
    const gx0 = Math.max(0, Math.floor((left - reach) / this.size));
    const gx1 = Math.min(this.nx - 1, Math.floor((left + km + reach) / this.size));
    const gy0 = Math.max(0, Math.floor((top - reach) / this.size));
    const gy1 = Math.min(this.ny - 1, Math.floor((top + km + reach) / this.size));
    const out: Glyph[] = [];
    for (let gy = gy0; gy <= gy1; gy++) {
      for (let gx = gx0; gx <= gx1; gx++) {
        for (const g of this.buckets[gy * this.nx + gx]!) {
          if (g.level > key.z) break;
          if (meetsTile(g, left, top, scale)) out.push(g);
        }
      }
    }
    return out;
  }
}

/** Whether the glyph's box meets the 256 px tile whose corner is (left, top) km. */
export function meetsTile(g: Glyph, left: number, top: number, scale: number): boolean {
  const e = glyphExtent(g);
  const px = (g.x - left) * scale;
  const py = (g.y - top) * scale;
  return (
    px + e.right >= 0 && px - e.left <= TILE_SIZE && py + e.down >= 0 && py - e.up <= TILE_SIZE
  );
}

const indexes = new WeakMap<readonly Glyph[], GlyphIndex>();

/** The index of a scene's glyphs, built the first time it is asked for. */
export function glyphIndexFor(
  glyphs: readonly Glyph[],
  world: { width: number; height: number },
): GlyphIndex {
  let index = indexes.get(glyphs);
  if (!index) {
    index = new GlyphIndex(glyphs, world);
    indexes.set(glyphs, index);
  }
  return index;
}
