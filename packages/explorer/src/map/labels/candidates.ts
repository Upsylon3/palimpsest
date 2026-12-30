import {
  displayName,
  findRanges,
  legsIn,
  roadCourse,
  roadOpen,
  type EntityRef,
  type FlatWorld,
  type YearState,
} from "@palimpsest/core";
import { capitalise } from "../../ui/text.js";
import type { OverlayScene } from "../overlay/overlay-scene.js";
import type { MapViewKind } from "../overlay/views.js";
import type { RouteLine } from "../overlay/routes.js";
import {
  STAR_RADIUS,
  STAR_UP,
  symbolRadius,
  VOLCANO_PX,
  chooseSymbols,
  recordsOnMap,
} from "../overlay/symbols.js";
import { baseScale } from "../tiles.js";
import { LABEL_SLACK, modelMeasure, type TextMeasure } from "./measure.js";
import { isInFrame, realmSitesOf, type Sites } from "./sites.js";
import { clamp } from "../camera.js";

export type LabelKind =
  | "realm"
  | "continent"
  | "water"
  | "capital"
  | "city"
  | "river"
  | "road"
  | "lake"
  | "range"
  | "town"
  | "volcano"
  | "province"
  | "village";

/**
 * One way of writing a name: its lines (usually one), the size they are set at (CSS px) and the
 * room the name has set that way.
 */
export interface Wording {
  lines: readonly string[];
  size: number;
  /** km: the room the lines have where the name sits. Wider than this at the level, the wording is dropped. */
  extent?: number;
}

/** Another place a name may go: its centre and the room it has there, km. */
export interface Spot {
  x: number;
  y: number;
  extent: number;
}

export interface LabelCandidate {
  kind: LabelKind;
  /** The name in full (capitals already applied). Empty: not a label, only a symbol to keep clear of. */
  text: string;
  /** km: the centre of the text, or for a settlement the place of its symbol. */
  x: number;
  y: number;
  /** Radians, within (-PI/2, PI/2], so the text is never upside down. */
  angle: number;
  /** CSS px. */
  size: number;
  /** Higher is more important; kinds are 10 apart and the 0..9.99 within a kind breaks ties. */
  priority: number;
  ref: EntityRef;
  /** CSS px from `x`, `y` that the symbol takes, as drawn on screen; the label stays outside it. 0 for text over a place. */
  anchorRadius: number;
  /** A capital's star, CSS px: how far above `y` it reaches and its half-width. */
  star?: { reach: number; half: number };
  /** km: the room the name has where it sits. A name wider than this at the level is dropped. */
  extent?: number;
  /**
   * The ways to write the name in the order to try them, the first being `text` at `size` with
   * `extent`. Without it the name has the one wording. A realm has several (see `labelCandidates`).
   */
  wordings?: readonly Wording[];
  /**
   * Other places in the realm or landmass the name could go, nearest the first, for when the
   * window's controls hide it where it is placed (`visibleLabels`).
   */
  spots?: readonly Spot[];
}

/** How a kind is lettered. `spacing` is extra space between letters, in em. */
export interface LabelStyle {
  italic: boolean;
  bold: boolean;
  spacing: number;
  colour: string;
}

const INK = "rgb(58,44,30)";
const INK_SOFT = "rgb(96,80,58)";
const WATER_INK = "rgb(52,62,78)";

export const LABEL_STYLE: Record<LabelKind, LabelStyle> = {
  realm: { italic: true, bold: false, spacing: 0.14, colour: INK },
  continent: { italic: true, bold: false, spacing: 0.3, colour: INK_SOFT },
  water: { italic: true, bold: false, spacing: 0.1, colour: WATER_INK },
  capital: { italic: false, bold: true, spacing: 0, colour: INK },
  city: { italic: false, bold: false, spacing: 0, colour: INK },
  river: { italic: true, bold: false, spacing: 0.04, colour: WATER_INK },
  road: { italic: true, bold: true, spacing: 0.06, colour: INK },
  lake: { italic: true, bold: false, spacing: 0.04, colour: WATER_INK },
  range: { italic: false, bold: false, spacing: 0.42, colour: INK_SOFT },
  town: { italic: false, bold: false, spacing: 0, colour: INK },
  volcano: { italic: true, bold: false, spacing: 0.04, colour: INK_SOFT },
  province: { italic: false, bold: false, spacing: 0.16, colour: INK_SOFT },
  village: { italic: false, bold: false, spacing: 0, colour: INK_SOFT },
};

/** Priority of the first of each kind (the tie-break adds up to 9.99). */
const TIER: Record<LabelKind, number> = {
  realm: 90,
  continent: 80,
  water: 80,
  capital: 70,
  city: 60,
  road: 75,
  river: 50,
  lake: 40,
  range: 40,
  volcano: 40,
  town: 30,
  province: 20,
  village: 10,
};

/** What the land view adds to the priority of rivers, lakes, ranges and volcanoes: they come before the capitals. */
const NATURE_FIRST = 31;

/** Levels from which each kind is named (settlements: see `settlementShown`). */
export const RIVER_LABEL_LEVEL = 2;
export const PROVINCE_LABEL_LEVEL = 3;
export const LAKE_LABEL_LEVEL = 1;
export const RANGE_LABEL_LEVEL = 1;
export const VOLCANO_LABEL_LEVEL = 2;
/** From here on a great road is named along each of its routes, not only the longest. */
export const ROAD_LABELS_LEVEL = 2;
export const CITY_LEVEL = 1;
export const TOWN_LABEL_LEVEL = 2;
export const VILLAGE_LABEL_LEVEL = 4;
/** A city this big is named at every level. */
export const BIG_CITY = 20_000;
/** Air kept between a symbol and the names beside it, CSS px. */
export const SYMBOL_AIR = 3;

/** A realm's name takes up to this much of its room, and is set between these sizes (CSS px). */
const REALM_FILL = 0.9;
const REALM_MIN_SIZE = 10.5;
const REALM_MAX_SIZE = 28;
/** The smallest a realm's bare name is set at, as a last resort, where no wording fits at 10.5 px. */
export const REALM_TIGHT_SIZE = 9;
/** Each smaller wording of a continent's name is this share of the one before, down to its floor. */
const LAND_STEP = 0.8;
/** A continent's name is set between these sizes, within the room it has. */
const LAND_MIN_SIZE = 12;
const LAND_MAX_SIZE = 24;
/** The smallest size (CSS px) a name that moves to another place (`visibleLabels`) is shrunk to. */
export const NAME_FLOOR: Partial<Record<LabelKind, number>> = {
  realm: REALM_MIN_SIZE,
  continent: LAND_MIN_SIZE,
  water: 12,
};

/** 0..9.99: grows with `v`, reaching half of it at `half`. */
export function tie(v: number, half: number): number {
  return (9.99 * v) / (v + half);
}

/**
 * The width a name of `size` px may have in a place `chord` km wide whose centre is `radius` km
 * from its edge: the chord, or none at all where the lines of text would not fit across.
 */
function roomFor(chord: number, radius: number, size: number, pxPerKm: number): number {
  return (size * 1.15) / pxPerKm > 2.2 * radius ? 0 : chord;
}

/** The spots of group `g` (see `Sites.spotStart`), nearest the name's own place (`x`, `y`) first. */
function spotsOf(sites: Sites, g: number, x: number, y: number): Spot[] {
  const out: Spot[] = [];
  for (let i = sites.spotStart[g]!; i < sites.spotStart[g + 1]!; i++) {
    out.push({ x: sites.spotX[i]!, y: sites.spotY[i]!, extent: sites.spotChord[i]! });
  }
  return out.sort((p, q) => Math.hypot(p.x - x, p.y - y) - Math.hypot(q.x - x, q.y - y));
}

/** Where a mountain range's name goes: along its principal axis, km and radians. */
export interface RangeAxis {
  x: number;
  y: number;
  angle: number;
  /** km: how far the range reaches along the axis. */
  length: number;
}

const axisCache = new WeakMap<object, RangeAxis[]>();

/**
 * Each mountain range's axis, once per world: the line through the middle of its cells along
 * which they spread the most (the principal axis of their positions), with the name's centre at
 * the range cell nearest their mean, so it sits on the mountains even where the range bends. The
 * angle is turned to within (-PI/2, PI/2], so the name never reads upside down.
 */
export function rangeAxes(world: Pick<FlatWorld, "geography" | "settings">): RangeAxis[] {
  const g = world.geography;
  const cached = axisCache.get(g);
  if (cached !== undefined) return cached;
  const { start, cells: all } = findRanges(world);
  const mx = g.mesh.x;
  const my = g.mesh.y;
  const out: RangeAxis[] = [];
  for (let r = 0; r + 1 < start.length; r++) {
    const range = all.subarray(start[r], start[r + 1]);
    // Of a range that leaves the map, what is on it.
    const inside = range.filter((c) => isInFrame(g.mesh, c));
    const cells = inside.length > 0 ? inside : range;
    let sx = 0;
    let sy = 0;
    for (const c of cells) {
      sx += mx[c]!;
      sy += my[c]!;
    }
    const cx = sx / cells.length;
    const cy = sy / cells.length;
    let xx = 0;
    let yy = 0;
    let xy = 0;
    for (const c of cells) {
      const dx = mx[c]! - cx;
      const dy = my[c]! - cy;
      xx += dx * dx;
      yy += dy * dy;
      xy += dx * dy;
    }
    let angle = 0.5 * Math.atan2(2 * xy, xx - yy);
    if (angle > Math.PI / 2) angle -= Math.PI;
    else if (angle <= -Math.PI / 2) angle += Math.PI;
    const ux = Math.cos(angle);
    const uy = Math.sin(angle);
    let lo = Infinity;
    let hi = -Infinity;
    let best = cells[0]!;
    let bestD = Infinity;
    for (const c of cells) {
      const t = (mx[c]! - cx) * ux + (my[c]! - cy) * uy;
      lo = Math.min(lo, t);
      hi = Math.max(hi, t);
      const d = Math.hypot(mx[c]! - cx, my[c]! - cy);
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    out.push({ x: mx[best]!, y: my[best]!, angle, length: hi - lo });
  }
  axisCache.set(g, out);
  return out;
}

/** The point of a line, km, this share of its length along. */
function pointAlong(line: Float32Array, share: number): [number, number] {
  const lengths: number[] = [];
  for (let i = 2; i < line.length; i += 2)
    lengths.push(Math.hypot(line[i]! - line[i - 2]!, line[i + 1]! - line[i - 1]!));
  let left = share * lengths.reduce((a, b) => a + b, 0);
  let i = 0;
  while (i < lengths.length - 1 && left > lengths[i]!) left -= lengths[i++]!;
  const t = lengths[i]! > 0 ? left / lengths[i]! : 0;
  const [x, y] = [line[2 * i]!, line[2 * i + 1]!];
  return [x + (line[2 * i + 2]! - x) * t, y + (line[2 * i + 3]! - y) * t];
}

/**
 * The middle of a route's longest stretch, km, how it runs there and the straight way over its
 * middle half.
 */
function legLine(
  line: RouteLine | undefined,
): { x: number; y: number; angle: number; chord: number } | null {
  const reach = (l: Float32Array): number =>
    Math.hypot(l[l.length - 2]! - l[0]!, l[l.length - 1]! - l[1]!);
  const [longest] = [...(line?.roads ?? []), ...(line?.ships ?? [])].sort(
    (a, b) => reach(b) - reach(a),
  );
  if (longest === undefined) return null;
  const [ax, ay] = pointAlong(longest, 0.25);
  const [x, y] = pointAlong(longest, 0.5);
  const [bx, by] = pointAlong(longest, 0.75);
  let angle = Math.atan2(by - ay, bx - ax);
  if (angle > Math.PI / 2) angle -= Math.PI;
  else if (angle <= -Math.PI / 2) angle += Math.PI;
  return { x, y, angle, chord: Math.hypot(bx - ax, by - ay) };
}

/**
 * The ways to write a realm's name, as lines: the full name, the name without its government
 * form ("THATSJEMXO" for "KINGDOM OF THATSJEMXO" or "THATSJEMXO EMPIRE"), then the full name
 * over two lines, split where the form ends ("KINGDOM OF" above "THATSJEMXO"). A name with no
 * form round it has the one wording.
 */
export function realmWordings(full: string, bare: string | undefined): string[][] {
  const name = bare?.toUpperCase();
  const at = name === undefined || name === "" ? -1 : full.indexOf(name);
  if (at < 0 || name === undefined || name === full) return [[full]];
  const before = full.slice(0, at).trim();
  const after = full.slice(at + name.length).trim();
  const split = [before, name, after].filter((line) => line !== "");
  return split.length === 2 ? [[full], [name], split] : [[full], [name]];
}

/**
 * `realmWordings` with the size each is set at in a realm of `areaKm2`, whose land is `chord` km
 * wide where the name goes, `radius` km from its edge. Last, for a long name in a narrow realm, the
 * bare name smaller than the other wordings, down to `REALM_TIGHT_SIZE`.
 */
export function sizedRealmWordings(
  full: string,
  bare: string | undefined,
  areaKm2: number,
  chord: number,
  radius: number,
  pxPerKm: number,
  measure: TextMeasure,
): Wording[] {
  const natural = 10.5 + Math.sqrt(areaKm2) / 45;
  const fitting = (lines: readonly string[]): number =>
    (REALM_FILL * chord * pxPerKm) /
    Math.max(...lines.map((l) => measure(l, 1, LABEL_STYLE.realm)));
  const sized = (lines: readonly string[], size: number): Wording => ({
    lines,
    size,
    extent: roomFor(chord, radius, size * lines.length, pxPerKm),
  });
  const ways = realmWordings(full, bare);
  const out = ways.map((lines) => {
    const size = clamp(Math.min(natural, fitting(lines)), REALM_MIN_SIZE, REALM_MAX_SIZE);
    return sized(lines, Math.round(size * 2) / 2);
  });
  const short = ways[Math.min(1, ways.length - 1)]!;
  const tight = Math.max(REALM_TIGHT_SIZE, Math.floor(fitting(short) * 2) / 2);
  if (tight < REALM_MIN_SIZE) out.push(sized(short, tight));
  return out;
}

/**
 * The name of a landmass in the sizes to try: as large as its `areaKm2` and the `extent` km of room
 * have it, then smaller and smaller, down to the floor, so that it finds room between other names.
 */
export function landWordings(
  text: string,
  areaKm2: number,
  extent: number,
  pxPerKm: number,
  measure: TextMeasure,
): Wording[] {
  const natural = clamp(10 + Math.sqrt(areaKm2) / 50, LAND_MIN_SIZE, LAND_MAX_SIZE);
  const fits = (REALM_FILL * extent * pxPerKm) / measure(text, 1, LABEL_STYLE.continent);
  const sizes = [Math.round(clamp(Math.min(natural, fits), LAND_MIN_SIZE, LAND_MAX_SIZE) * 2) / 2];
  for (let k = sizes[0]! * LAND_STEP; k >= LAND_MIN_SIZE - 0.25; k *= LAND_STEP)
    sizes.push(Math.round(k * 2) / 2);
  if (sizes.at(-1)! > LAND_MIN_SIZE) sizes.push(LAND_MIN_SIZE);
  return sizes.map((size) => ({ lines: [text], size, extent }));
}

/** The size of a sea's name, CSS px. */
export const seaNameSize = ({ kind, areaKm2 }: { kind: string; areaKm2: number }): number =>
  kind === "ocean" ? 19 : Math.round(clamp(12 + Math.sqrt(areaKm2) / 120, 12, 18));

/**
 * The names to put on the map at tile `level` in the world as `state` has it, most of them with
 * a place of their own. Realms are named by their government in the year, at the cell farthest
 * from the realm's edge; continents, seas, lakes, ranges, rivers and provinces only once they have a name
 * (it is coined when a people first settles near them), and settlements only while they stand.
 * A settlement whose symbol is thinned away at the level has no label, except a realm's seat;
 * every symbol that is drawn is also listed, with empty text, so a label keeps clear of it.
 * The trade view names the great roads as well. The land view names nature before all that people
 * built, and neither realms nor provinces, whose borders it does not show.
 */
export function labelCandidates(
  world: FlatWorld,
  overlay: OverlayScene,
  state: YearState,
  level: number,
  dpr = 1,
  scale?: number,
  measure: TextMeasure = modelMeasure,
  view: MapViewKind = "political",
): LabelCandidate[] {
  const isLand = view === "land";
  const lift = isLand ? NATURE_FIRST : 0;
  const society = world.society;
  const mesh = world.geography.mesh;
  const s = overlay.labelSites;
  const dims = { width: mesh.width, height: mesh.height };
  // CSS px per km at the top of the tile level (tiles are in device px, so the dpr divides),
  // and the scale the names are measured at: given, or a share of the level's.
  const top = (baseScale(dims) * 2 ** level) / dpr;
  const pxPerKm = scale ?? top * LABEL_SLACK;
  // A symbol is CSS px at the top of its level (the overlay draws it dpr times as many tile px), so
  // on screen it is (camera scale / top of its level) of its size.
  const symbolCss = scale === undefined ? 1 : Math.min(1, (scale * 2 ** 0.25) / top);
  const year = state.year;
  const out: LabelCandidate[] = [];
  const named = (id: number): boolean => {
    const record = id >= 0 ? society.names[id] : undefined;
    return record !== undefined && record.coinedYear <= year;
  };

  // Realms: sized by their area, but never wider than the room the realm has at the level. A
  // realm is written in up to three ways, tried in this order: its full name ("KINGDOM OF X"),
  // the name alone ("X"), and the full name over two lines ("KINGDOM OF" above "X").
  const { sites: realmAt, area: realmArea } = realmSitesOf(world, s, state);
  for (let r = 0; !isLand && r < realmAt.cell.length; r++) {
    const cell = realmAt.cell[r]!;
    if (cell < 0 || state.realmAlive[r] !== 1) continue;
    const ref: EntityRef = { kind: "realm", id: r };
    const text = displayName(world, ref, year).toUpperCase();
    const wordings = sizedRealmWordings(
      text,
      society.names[world.society.history.realms[r]!.nameId]?.text,
      realmArea[r]!,
      realmAt.chord[r]!,
      realmAt.radius[r]!,
      pxPerKm,
      measure,
    );
    const first = wordings[0]!;
    out.push({
      kind: "realm",
      text,
      x: realmAt.chordX[r]!,
      y: realmAt.chordY[r]!,
      angle: 0,
      size: first.size,
      priority: TIER.realm + tie(realmArea[r]!, 100_000),
      ref,
      anchorRadius: 0,
      ...(first.extent !== undefined ? { extent: first.extent } : {}),
      wordings,
      spots: spotsOf(realmAt, r, realmAt.chordX[r]!, realmAt.chordY[r]!),
    });
  }

  // Landmasses: continents and named islands.
  world.geography.landmasses.forEach((l, id) => {
    const cell = s.landmass.cell[id]!;
    const nameId = society.features.landmass[id]!;
    if (cell < 0 || !named(nameId)) return;
    if (l.kind === "islet" || (l.kind === "island" && level < 1)) return;
    const text = society.names[nameId]!.text.toUpperCase();
    const extent = s.landmass.chord[id]!;
    const wordings = landWordings(text, l.areaKm2, extent, pxPerKm, measure);
    out.push({
      kind: "continent",
      text,
      x: s.landmass.chordX[id]!,
      y: s.landmass.chordY[id]!,
      angle: 0,
      size: wordings[0]!.size,
      priority: TIER.continent + tie(l.areaKm2, 200_000),
      ref: { kind: "landmass", id },
      anchorRadius: 0,
      extent,
      wordings,
      spots: spotsOf(s.landmass, id, s.landmass.chordX[id]!, s.landmass.chordY[id]!),
    });
  });

  // Seas and oceans: at the water cell farthest from land; an ocean one label per 1500 km.
  const seen = new Map<number, number>();
  for (let i = 0; i < s.seaBody.length; i++) {
    const id = s.seaBody[i]!;
    const w = world.geography.waterBodies[id]!;
    const nameId = society.features.waterBody[id]!;
    const k = seen.get(id) ?? 0;
    seen.set(id, k + 1);
    if (w.kind === "lake" || !named(nameId)) continue;
    out.push({
      kind: "water",
      text: society.names[nameId]!.text,
      x: s.seaChordX[i]!,
      y: s.seaChordY[i]!,
      angle: 0,
      size: seaNameSize(w),
      priority: TIER.water + tie(w.areaKm2, 500_000) - 0.001 * k,
      ref: { kind: "water", id },
      anchorRadius: 0,
      extent: s.seaChord[i]!,
    });
  }

  // Lakes.
  if (level >= LAKE_LABEL_LEVEL) {
    world.geography.hydrology.lakes.forEach((lake, id) => {
      const nameId = society.features.lake[id]!;
      const cell = s.lake.cell[id]!;
      if (cell < 0 || !named(nameId)) return;
      out.push({
        kind: "lake",
        text: society.names[nameId]!.text,
        x: mesh.x[cell]!,
        y: mesh.y[cell]!,
        angle: 0,
        size: 11,
        priority: TIER.lake + lift + tie(lake.cells.length, 20),
        ref: { kind: "lake", id },
        anchorRadius: 0,
      });
    });
  }

  // Mountain ranges, once named: in spaced capitals along their axis, as important as lakes.
  if (level >= RANGE_LABEL_LEVEL) {
    const axes = rangeAxes(world);
    society.features.range.forEach((nameId, id) => {
      const axis = axes[id];
      if (axis === undefined || !named(nameId)) return;
      out.push({
        kind: "range",
        text: society.names[nameId]!.text.toUpperCase(),
        x: axis.x,
        y: axis.y,
        angle: axis.angle,
        size: 11,
        priority: TIER.range + lift + tie(axis.length, 300),
        ref: { kind: "range", id },
        anchorRadius: 0,
        extent: axis.length,
      });
    });
  }

  // Volcanoes, once named: beside their mark.
  if (level >= VOLCANO_LABEL_LEVEL) {
    society.features.volcano.forEach((nameId, id) => {
      if (!named(nameId)) return;
      const cell = world.geography.volcanoes[id]!;
      out.push({
        kind: "volcano",
        text: society.names[nameId]!.text,
        x: overlay.spotXY[2 * cell]!,
        y: overlay.spotXY[2 * cell + 1]!,
        angle: 0,
        size: 11,
        priority: TIER.volcano + lift,
        ref: { kind: "volcano", id },
        anchorRadius: VOLCANO_PX,
      });
    });
  }

  // Rivers: along the middle third, as far as the atlas draws them.
  if (level >= RIVER_LABEL_LEVEL) {
    world.geography.hydrology.rivers.forEach((river, id) => {
      const nameId = society.features.river[id]!;
      if (!named(nameId) || level < (overlay.riverLevel[id] ?? 0)) return;
      const cells = river.cells.filter((c) => isInFrame(mesh, c));
      const n = cells.length;
      if (n < 4) return;
      const a = cells[Math.floor(n / 3)]!;
      const b = cells[Math.ceil((2 * n) / 3) - 1]!;
      const dx = mesh.x[b]! - mesh.x[a]!;
      const dy = mesh.y[b]! - mesh.y[a]!;
      let angle = Math.atan2(dy, dx);
      if (angle > Math.PI / 2) angle -= Math.PI;
      else if (angle <= -Math.PI / 2) angle += Math.PI;
      const mid = cells[n >> 1]!;
      out.push({
        kind: "river",
        text: society.names[nameId]!.text,
        x: mesh.x[mid]!,
        y: mesh.y[mid]!,
        angle,
        size: 10.5,
        priority: TIER.river + lift + tie(river.dischargeAtEnd, 400),
        ref: { kind: "river", id },
        anchorRadius: 0,
        extent: 1.7 * Math.hypot(dx, dy),
      });
    });
  }

  // Great roads, on the trade map alone: along the longest route on each, and from the third level
  // on along every one that has room for the name.
  if (view === "trade") {
    for (const road of society.history.roads) {
      if (!roadOpen(road, year)) continue;
      const legs = legsIn(society.history, roadCourse(road, year).stops, year)
        .map((r) => legLine(overlay.routes.lines[r.id]))
        .filter((l) => l !== null)
        .sort((a, b) => b.chord - a.chord);
      const ref: EntityRef = { kind: "road", id: road.id };
      for (const l of level < ROAD_LABELS_LEVEL ? legs.slice(0, 1) : legs) {
        out.push({
          kind: "road",
          text: capitalise(displayName(world, ref, year).replace(/^the /, "")),
          x: l.x,
          y: l.y,
          angle: l.angle,
          size: 12,
          priority: TIER.road + tie(l.chord, 800),
          ref,
          anchorRadius: 0,
          extent: 1.6 * l.chord,
        });
      }
    }
  }

  // Provinces, once settled (that is when they are named).
  if (!isLand && level >= PROVINCE_LABEL_LEVEL) {
    world.provinces.provinces.forEach((p, id) => {
      const nameId = society.features.province[id]!;
      const cell = s.province.cell[id]!;
      if (cell < 0 || !named(nameId)) return;
      out.push({
        kind: "province",
        text: society.names[nameId]!.text.toUpperCase(),
        x: s.province.chordX[id]!,
        y: s.province.chordY[id]!,
        angle: 0,
        size: 9.5,
        priority: TIER.province + tie(p.areaKm2, 20_000),
        ref: { kind: "province", id },
        anchorRadius: 0,
        extent: roomFor(s.province.chord[id]!, s.province.radius[id]!, 9.5, pxPerKm),
      });
    });
  }

  // Settlements: the symbols the overlay draws at this level, exactly.
  const symbols = chooseSymbols(
    recordsOnMap(world).settlements,
    overlay.settlementXY,
    state,
    level,
    top,
    society.peoples,
  );
  for (const sym of symbols) {
    const population = state.settlementPopulation[sym.id]!;
    const kind: LabelKind = sym.capital ? "capital" : sym.kind === "ruin" ? "village" : sym.kind;
    let shown = false;
    if (sym.kind !== "ruin") {
      if (sym.capital) shown = true;
      else if (sym.kind === "city") shown = population >= BIG_CITY || level >= CITY_LEVEL;
      else if (sym.kind === "town") shown = level >= TOWN_LABEL_LEVEL;
      else shown = level >= VILLAGE_LABEL_LEVEL;
    }
    const ref: EntityRef = { kind: "settlement", id: sym.id };
    out.push({
      kind,
      text: shown ? displayName(world, ref, year) : "",
      x: sym.x,
      y: sym.y,
      angle: 0,
      size: kind === "capital" ? 13.5 : kind === "city" ? 12.5 : kind === "town" ? 11.5 : 10.5,
      priority: TIER[kind] + tie(population, 5_000),
      ref,
      anchorRadius: symbolRadius(sym) * symbolCss + SYMBOL_AIR,
      ...(sym.capital
        ? {
            star: {
              reach: (STAR_UP[sym.kind as "village" | "town" | "city"] + STAR_RADIUS) * symbolCss,
              half: STAR_RADIUS * symbolCss,
            },
          }
        : {}),
    });
  }
  // A sheet goes on a little beyond its frame, but no name stands there.
  return out.filter(({ x, y }) => x >= 0 && x <= mesh.width && y >= 0 && y <= mesh.height);
}
