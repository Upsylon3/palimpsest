import { Biome, createStreams, type FlatWorld, type Polyline } from "@palimpsest/core";
import { baseScale, maxTileLevel, TILE_SIZE, tileSizeKm, type TileKey } from "../tiles.js";
import { SegmentGrid } from "./seg-grid.js";
import { GLYPH_KINDS, type Glyph, type GlyphKind, type Glyphs } from "./scene.js";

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
/** Buckets along the map's longer side, at most, in which the glyphs kept so far are looked up. */
const KEPT_BUCKETS = 1024;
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
): Glyphs {
  const g = world.geography;
  const mesh = g.mesh;
  const dims = { width: mesh.width, height: mesh.height };
  const streams = createStreams(world.settings.seed);
  const rng = streams("glyphs");
  const dense = streams("glyphs-dense");

  let maxElevation = MOUNTAIN_FROM + 1;
  for (let c = 0; c < mesh.cellCount; c++) {
    if (g.isLand[c] === 1 && g.elevation[c]! > maxElevation) maxElevation = g.elevation[c]!;
  }

  const gridOf = (): SegmentGrid => new SegmentGrid(20, mesh.width, mesh.height);
  const shores = gridOf();
  for (const l of obstacles?.shores ?? []) shores.addPolyline(l.points, l.closed);
  /** The rivers, by the first level that draws them. */
  const rivers = new Map<number, SegmentGrid>();
  for (const { points, level } of obstacles?.rivers ?? []) {
    if (!rivers.has(level)) rivers.set(level, gridOf());
    rivers.get(level)!.addPolyline(points, false);
  }
  const volcanoes = gridOf();
  for (const c of g.volcanoes) volcanoes.addPolyline(Float64Array.of(mesh.x[c]!, mesh.y[c]!), true);

  const maxLevel = maxTileLevel(dims);
  const scaleAt = (z: number): number => baseScale(dims) * 2 ** z;
  let denseLevel = 0;
  while (denseLevel <= maxLevel && scaleAt(denseLevel) < DENSE_FROM_PX_PER_KM) denseLevel++;

  // The candidates, a list for each of their fields; those of the cells themselves, and the extra.
  const kinds: number[] = [];
  const xs: number[] = [];
  const ys: number[] = [];
  const sizes: number[] = [];
  const ranks: number[] = [];
  const own: number[] = [];
  const extra: number[] = [];
  const offer = (c: number, kind: GlyphKind, draws: Float64Array, at: number): void => {
    const [pick, ua, ub] = [draws[at]!, draws[at + 1]!, draws[at + 2]!];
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
    // The point must be on the same side of every shore as the cell's site.
    if (shores.crosses(sx, sy, x, y)) return;
    (at === 0 ? own : extra).push(xs.length);
    kinds.push(GLYPH_KINDS.indexOf(kind));
    xs.push(x);
    ys.push(y);
    sizes.push(
      kind === "mountain"
        ? Math.min(1, (g.elevation[c]! - MOUNTAIN_FROM) / (maxElevation - MOUNTAIN_FROM))
        : 0.5,
    );
    ranks.push(rankOf(kind, draws[at + 3]!));
  };
  // Four draws for the cell's own candidate, then four for each of the extra ones.
  const draws = new Float64Array(4 + 4 * DENSE_EXTRA);
  for (let c = 0; c < mesh.cellCount; c++) {
    // Always the same draws, whether or not the cell gets a glyph.
    for (let i = 0; i < draws.length; i++) draws[i] = (i < 4 ? rng : dense).next();
    if (g.isLand[c] !== 1 || g.hydrology.lakeOf[c]! >= 0) continue;
    const kind = kindOf(g.elevation[c]!, g.biome[c]!);
    if (kind === null) continue;
    offer(c, kind, draws, 0);
    if (!fillsIn(kind) || denseLevel > maxLevel) continue;
    for (let at = 4; at < draws.length; at += 4) offer(c, kind, draws, at);
  }

  // From here on they go by their place in the order in which they are tried.
  const count = xs.length;
  const order = new Int32Array(count);
  order.set(byRank(own, ranks));
  order.set(byRank(extra, ranks), own.length);
  const x = new Float64Array(count);
  const y = new Float64Array(count);
  /** How far (device px) it has to be from any shore, and a mountain from any river. */
  const clear = new Float64Array(count);
  const isMountain = new Uint8Array(count);
  order.forEach((i, k) => {
    x[k] = xs[i]!;
    y[k] = ys[i]!;
    clear[k] = footprintRadiusPx(GLYPH_KINDS[kinds[i]!]!, sizes[i]!) + EDGE_MARGIN_PX;
    isMountain[k] = Number(GLYPH_KINDS[kinds[i]!] === "mountain");
  });

  /** Whether there is room at level z between the shores, the volcanoes and the rivers. */
  const fits = (k: number, z: number): boolean => {
    const [atX, atY, px] = [x[k]!, y[k]!, clear[k]!];
    if (shores.isNear(atX, atY, px / scaleAt(z))) return false;
    if (volcanoes.isNear(atX, atY, VOLCANO_ROOM_PX / scaleAt(z))) return false;
    if (isMountain[k] === 0) return true;
    // A river first drawn at level L is there from L on: from the glyph's own level on, it must
    // keep clear of the river as measured at the later of the two levels.
    for (const [level, grid] of rivers)
      if (grid.isNear(atX, atY, px / scaleAt(Math.max(z, level)))) return false;
    return true;
  };

  // Those kept so far in buckets, each with a list: its last one, and for each the one before.
  const least = Math.max(dims.width, dims.height) / KEPT_BUCKETS;
  const last = new Int32Array((KEPT_BUCKETS + 1) ** 2);
  const before = new Int32Array(count);
  let bucketKm = 0;
  const bucketAt = (v: number): number =>
    Math.max(0, Math.min(KEPT_BUCKETS, Math.floor(v / bucketKm)));
  const add = (k: number): void => {
    const bucket = bucketAt(y[k]!) * (KEPT_BUCKETS + 1) + bucketAt(x[k]!);
    before[k] = last[bucket]!;
    last[bucket] = k;
  };
  const isCrowdedFrom = (k: number, bx: number, by: number, spacing: number): boolean => {
    for (let j = last[by * (KEPT_BUCKETS + 1) + bx]!; j >= 0; j = before[j]!) {
      const ex = x[j]! - x[k]!;
      const ey = y[j]! - y[k]!;
      if (ex * ex + ey * ey < spacing * spacing) return true;
    }
    return false;
  };
  const isCrowded = (k: number, spacing: number): boolean => {
    // Most of those that are have the other one in their own bucket.
    if (isCrowdedFrom(k, bucketAt(x[k]!), bucketAt(y[k]!), spacing)) return true;
    const x1 = bucketAt(x[k]! + spacing);
    const y1 = bucketAt(y[k]! + spacing);
    for (let by = bucketAt(y[k]! - spacing); by <= y1; by++) {
      for (let bx = bucketAt(x[k]! - spacing); bx <= x1; bx++) {
        if (isCrowdedFrom(k, bx, by, spacing)) return true;
      }
    }
    return false;
  };

  /** The level of each candidate, in the order of the cells, and those that have one. */
  const levels = new Uint8Array(count).fill(maxLevel + 1);
  const kept: number[] = [];
  const waiting = new Int32Array(count);
  let left = 0;
  for (let z = 0; z <= maxLevel; z++) {
    if (z === 0) for (let k = 0; k < own.length; k++) waiting[left++] = k;
    if (z === denseLevel) for (let k = own.length; k < count; k++) waiting[left++] = k;
    const spacing = GLYPH_SPACING_PX / scaleAt(z);
    if (bucketKm !== Math.max(spacing, least)) {
      bucketKm = Math.max(spacing, least);
      last.fill(-1);
      for (const k of kept) add(k);
    }
    let still = 0;
    for (let w = 0; w < left; w++) {
      const k = waiting[w]!;
      if (isCrowded(k, spacing) || !fits(k, z)) {
        waiting[still++] = k;
        continue;
      }
      levels[order[k]!] = z;
      kept.push(k);
      add(k);
    }
    left = still;
  }

  const glyphs: Glyphs = {
    kind: new Uint8Array(kept.length),
    x: new Float64Array(kept.length),
    y: new Float64Array(kept.length),
    size: new Float64Array(kept.length),
    rank: new Float64Array(kept.length),
    level: new Uint8Array(kept.length),
  };
  let n = 0;
  for (let i = 0; i < count; i++) {
    if (levels[i]! > maxLevel) continue;
    glyphs.kind[n] = kinds[i]!;
    glyphs.x[n] = xs[i]!;
    glyphs.y[n] = ys[i]!;
    glyphs.size[n] = sizes[i]!;
    glyphs.rank[n] = ranks[i]!;
    glyphs.level[n++] = levels[i]!;
  }
  return glyphs;
}

/**
 * Candidates by their rank, and those of the same rank in their own order. Sorted by hand, since
 * comparing them pair by pair takes ten times as long.
 */
function byRank(candidates: readonly number[], ranks: readonly number[]): Int32Array {
  const n = candidates.length;
  // As many buckets as candidates, so about one in each.
  const bucketOf = (i: number): number => Math.floor(ranks[i]! * n);
  const start = new Int32Array(n + 1);
  for (const i of candidates) start[bucketOf(i) + 1]!++;
  for (let b = 1; b <= n; b++) start[b]! += start[b - 1]!;
  const end = start.slice();
  const out = new Int32Array(n);
  for (const i of candidates) {
    const b = bucketOf(i);
    let at = end[b]!++;
    for (; at > start[b]! && ranks[out[at - 1]!]! > ranks[i]!; at--) out[at] = out[at - 1]!;
    out[at] = i;
  }
  return out;
}

/** One of the glyphs. */
export function glyphAt({ kind, x, y, size, rank, level }: Glyphs, i: number): Glyph {
  return {
    kind: GLYPH_KINDS[kind[i]!]!,
    x: x[i]!,
    y: y[i]!,
    size: size[i]!,
    rank: rank[i]!,
    level: level[i]!,
  };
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
  /** Bucket b has the glyphs `items[start[b]]` to `items[start[b + 1] - 1]`. */
  private readonly start: Int32Array;
  private readonly items: Int32Array;

  constructor(
    private readonly glyphs: Glyphs,
    private readonly world: { width: number; height: number },
  ) {
    this.size = Math.max(world.width, world.height) / BUCKETS_PER_SIDE;
    this.nx = Math.ceil(world.width / this.size);
    this.ny = Math.ceil(world.height / this.size);
    const { x, y, level } = glyphs;
    const bucket = Int32Array.from(x, (at, i) => this.bucketOf(at, y[i]!));
    this.start = new Int32Array(this.nx * this.ny + 1);
    for (const b of bucket) this.start[b + 1]!++;
    for (let b = 1; b < this.start.length; b++) this.start[b]! += this.start[b - 1]!;
    this.items = new Int32Array(x.length);
    const end = this.start.slice();
    const deepest = level.reduce((a, b) => Math.max(a, b), 0);
    for (let z = 0; z <= deepest; z++) {
      for (let i = 0; i < level.length; i++) {
        if (level[i] === z) this.items[end[bucket[i]!]!++] = i;
      }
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
        const b = gy * this.nx + gx;
        for (let k = this.start[b]!; k < this.start[b + 1]!; k++) {
          const g = glyphAt(this.glyphs, this.items[k]!);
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

const indexes = new WeakMap<Glyphs, GlyphIndex>();

/** The index of a scene's glyphs, built the first time it is asked for. */
export function glyphIndexFor(
  glyphs: Glyphs,
  world: { width: number; height: number },
): GlyphIndex {
  let index = indexes.get(glyphs);
  if (!index) {
    index = new GlyphIndex(glyphs, world);
    indexes.set(glyphs, index);
  }
  return index;
}
