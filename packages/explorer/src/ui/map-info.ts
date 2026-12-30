import {
  Biome,
  LANDMARK_STATE,
  displayName,
  houseName,
  type EntityRef,
  type FlatWorld,
  type Geography,
  type World,
  type YearState,
} from "@palimpsest/core";
import { biomeName } from "../map/atlas/climate.js";
import { canalsIn, landmarksFor, symbolsFor } from "../map/overlay/render-overlay.js";
import type { OverlayScene } from "../map/overlay/overlay-scene.js";
import { regionAt, type MapViewKind, type ViewColouring } from "../map/overlay/views.js";
import { baseScale } from "../map/tiles.js";
import { densityIn, wealthIn } from "../state/province-figures.js";
import { densityText, inAllText, perPersonText, rankText } from "./figures-text.js";
import { capitalise, grouped, plural } from "./text.js";

/** The scale bar is at most this wide, CSS px. */
export const SCALE_BAR_MAX_PX = 120;

/** A land cell carrying at least this much water, m³/s, shows its river. */
export const RIVER_DISCHARGE = 30;

export interface ScaleBar {
  length: number;
  px: number;
  label: string;
}

const grouped1 = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

/**
 * The longest "nice" length (1, 2 or 5 x 10^n units) that fits in `SCALE_BAR_MAX_PX` at `scale`
 * CSS px per unit.
 */
export function scaleBar(scale: number, unit: "km" | "m" = "km"): ScaleBar {
  const most = SCALE_BAR_MAX_PX / scale;
  const exponent = Math.floor(Math.log10(most));
  const candidates = [5, 2, 1].map((m) => m * 10 ** exponent);
  // 1 x 10^exponent always fits; the last resort only guards against rounding in log10.
  let length = candidates.find((c) => c <= most) ?? 5 * 10 ** (exponent - 1);
  length = Number(length.toPrecision(6));
  return { length, px: length * scale, label: `${grouped1.format(length)} ${unit}` };
}

/** One decimal place, and never "-0.0". */
function oneDecimal(v: number): string {
  const text = v.toFixed(1);
  return text === "-0.0" ? "0.0" : text;
}

/** What the card at the pointer says of the ground, the last of its rows. */
export interface CellFigures {
  /** What it is when no province has it: "Sea", "Lake". */
  title: string;
  rows: Array<[label: string, value: string]>;
}

type FigureSource = Pick<
  Geography,
  "elevation" | "temperature" | "precipitation" | "biome" | "hydrology"
>;

/** What the card says of the ground of a cell, or null when the pointer is over no cell. */
export function cellFigures(g: FigureSource, cell: number): CellFigures | null {
  if (cell < 0 || cell >= g.elevation.length) return null;
  const elevation = g.elevation[cell]!;
  const lakeId = g.hydrology.lakeOf[cell]!;
  if (lakeId >= 0) {
    const lake = g.hydrology.lakes.find((l) => l.id === lakeId);
    const surface = lake ? lake.surface : elevation;
    return { title: "Lake", rows: [["Surface height", `${grouped.format(surface)} m`]] };
  }
  if (g.biome[cell] === Biome.Ocean) {
    return { title: "Sea", rows: [["Depth", `${grouped.format(Math.max(0, -elevation))} m`]] };
  }
  const title = biomeName(g.biome[cell]!);
  const warmth = `${oneDecimal(g.temperature[cell]!)} °C`;
  const rows: CellFigures["rows"] = [
    ["Land", `${title}, ${grouped.format(elevation)} m`],
    ["Climate", `${warmth}, ${grouped.format(g.precipitation[cell]!)} mm/yr`],
  ];
  const discharge = g.hydrology.discharge[cell]!;
  if (discharge >= RIVER_DISCHARGE) rows.push(["River", `${grouped.format(discharge)} m³/s`]);
  return { title, rows };
}

/** A settlement counts as under the pointer when its symbol is at most this far off, CSS px. */
export const SETTLEMENT_REACH_PX = 10;

/**
 * The most rows the card can show: three figures of the view, a province's realm, ruler, people and
 * faith, a settlement (or, where none is under the pointer, a landmark), and three of the ground.
 */
export const HOVER_ROWS_MAX = 11;
/** The most that are left beside an open page, which says the rest: those that are not `isMore`. */
export const HOVER_ROWS_SHORT = 5;

const ROLE_NAMES = ["Village", "Town", "City"] as const;

/**
 * The settlement whose symbol is drawn at tile level `level` in `state` and lies within
 * `SETTLEMENT_REACH_PX` CSS px of the point (`x`, `y`) km at the camera scale `scale` (CSS px per
 * km); the nearest if several, ties to the lower id. -1 when there is none. Only what the overlay
 * draws counts (the same `chooseSymbols` list): a settlement that is thinned away, not founded yet
 * or hidden at a coarse level is never found, and a ruin is found only as the cross it is drawn as.
 */
export function settlementNear(
  world: FlatWorld,
  overlay: OverlayScene,
  state: YearState,
  level: number,
  scale: number,
  x: number,
  y: number,
  dpr = 1,
): number {
  const dims = { width: world.geography.mesh.width, height: world.geography.mesh.height };
  const symbols = symbolsFor(overlay, world, state, level, baseScale(dims) * 2 ** level, dpr);
  const reachKm = SETTLEMENT_REACH_PX / scale;
  let best = -1;
  let bestKm = Infinity;
  for (const s of symbols) {
    const dx = s.x - x;
    if (dx > reachKm || dx < -reachKm) continue;
    const d = Math.hypot(dx, s.y - y);
    if (d <= reachKm && (d < bestKm || (d === bestKm && s.id < best))) {
      best = s.id;
      bestKm = d;
    }
  }
  return best;
}

/** A canal is found within so many CSS px of its line. */
const CANAL_REACH_PX = 6;

/** How far (`x`, `y`) lies from a line of x, y pairs. */
function kmToLine(line: Float32Array, x: number, y: number): number {
  let km = Infinity;
  for (let i = 3; i < line.length; i += 2) {
    const [ax, ay] = [line[i - 3]!, line[i - 2]!];
    const [dx, dy] = [line[i - 1]! - ax, line[i]! - ay];
    const along = ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1);
    const at = Math.min(1, Math.max(0, along));
    km = Math.min(km, Math.hypot(ax + at * dx - x, ay + at * dy - y));
  }
  return km;
}

/**
 * The landmark whose symbol is drawn at tile level `level` in `state` and lies within
 * `SETTLEMENT_REACH_PX` CSS px of (`x`, `y`) km at the camera scale `scale`, as `settlementNear`
 * finds settlements: the nearest, ties to the lower id. Where no symbol is as near, the canal that
 * `view` draws there. -1 for none.
 */
export function landmarkNear(
  world: FlatWorld,
  overlay: OverlayScene,
  state: YearState,
  level: number,
  scale: number,
  x: number,
  y: number,
  dpr = 1,
  view: MapViewKind = "political",
): number {
  const dims = { width: world.geography.mesh.width, height: world.geography.mesh.height };
  const marks = landmarksFor(overlay, world, state, level, baseScale(dims) * 2 ** level, dpr);
  const reachKm = SETTLEMENT_REACH_PX / scale;
  let best = -1;
  let bestKm = Infinity;
  for (const l of marks) {
    const d = Math.hypot(l.x - x, l.y - y);
    if (d <= reachKm && (d < bestKm || (d === bestKm && l.id < best))) {
      best = l.id;
      bestKm = d;
    }
  }
  if (best >= 0) return best;
  bestKm = CANAL_REACH_PX / scale;
  for (const { id, line } of canalsIn(overlay, state, view, level)) {
    const km = Math.min(...line.roads.map((piece) => kmToLine(piece, x, y)));
    if (km < bestKm) [best, bestKm] = [id, km];
  }
  return best;
}

/**
 * The name of a province as it stood in `year`: its name once the record's `coinedYear` has come
 * (a province is named when a people settles it), else null, so nothing shows a name before it
 * exists. A province the world never named gives null too.
 */
export function provinceNameAt(world: World, province: number, year: number): string | null {
  const nameId = world.society.features.province[province] ?? -1;
  const record = nameId >= 0 ? world.society.names[nameId] : undefined;
  if (record === undefined || record.coinedYear > year) return null;
  return displayName(world, { kind: "province", id: province }, year);
}

/** One row of the card at the pointer. */
export interface HoverRow {
  label: string;
  value: string;
  /** On the row of what the view colours the land by: that colour, before it is painted. */
  colour?: string;
  /** Left out beside an open page. */
  isMore?: boolean;
}

/** The figures that the view colours a peopled province by, the one that counts first; none in other views. */
function figureRows(
  world: World,
  state: YearState,
  view: ViewColouring,
  province: number,
): HoverRow[] {
  const people = state.provincePopulation[province]!;
  if (!(people > 0)) return [];
  if (view.kind === "population") {
    const density = densityIn(world, state);
    return [
      { label: "People per km²", value: densityText(density[province]!) },
      { label: "In all", value: grouped.format(people) },
      { label: "Rank", value: `${rankText(density, province)} provinces` },
    ];
  }
  if (view.kind !== "wealth") return [];
  const wealth = wealthIn(world, state);
  const by = view.by ?? "person";
  const rows = [
    { label: "Wealth per person", value: perPersonText(wealth.person[province]!) },
    { label: "Wealth in all", value: inAllText(wealth.all[province]!) },
  ];
  if (by === "all") rows.reverse();
  return [
    rows[0]!,
    { ...rows[1]!, label: by === "all" ? "Per person" : "In all" },
    { label: "Rank", value: `${rankText(wealth[by], province)} provinces` },
  ];
}

/**
 * What the card adds about a cell in the year of `state`. Of its province: first what `view`
 * colours it by (its people per km², its wealth, its realm, people or faith), then who rules it
 * ("No realm" before a realm takes it, "Uninhabited" where no people lives) with the realm's ruler
 * and the ruler's house in one row, the people living there and their faith. Then the settlement
 * under the pointer (`settlement`, an id or -1), by its role, with its own population, or as ruins
 * when it was abandoned by then, or, where there is none, the landmark under it (`landmark`, an id
 * or -1) with its state. Names are those `displayName` gives for that year. A cell outside the
 * provinces (sea, lake) has none of the first rows.
 */
export function hoverRows(
  world: World,
  state: YearState,
  view: ViewColouring,
  cell: number,
  settlement: number,
  landmark = -1,
): HoverRow[] {
  const rows: HoverRow[] = [];
  const province = cell >= 0 ? (world.provinces.provinceOf[cell] ?? -1) : -1;
  const nameOf = (ref: EntityRef): string => displayName(world, ref, state.year);
  if (province >= 0) {
    // What the view colours the land by leads, with its colour.
    const group = view.kind === "land" ? -1 : view.groupOf(province);
    const colour = group < 0 ? {} : { colour: view.colourOf(group) };
    const [figure, ...figures] = figureRows(world, state, view, province);
    if (figure !== undefined) rows.push({ ...figure, ...colour }, ...figures);
    const people = state.provincePeople[province]!;
    const owner = state.provinceOwner[province]!;
    const faith = state.provinceReligion[province] ?? -1;
    const told: (HoverRow & { of?: MapViewKind })[] = [];
    if (owner >= 0 && state.realmAlive[owner] === 1) {
      const value = nameOf({ kind: "realm", id: owner });
      told.push({ of: "political", label: "Ruled by", value });
      const ruler = state.realmRuler[owner] ?? -1;
      const person = ruler >= 0 ? world.society.history.characters.get(ruler) : undefined;
      if (person !== undefined) {
        const name = nameOf({ kind: "character", id: ruler });
        const house = person.dynasty >= 0 ? houseName(world, person.dynasty, "") : "";
        const value = house === "" ? name : `${name} of ${house}`;
        told.push({ label: "Ruler", value, isMore: true });
      }
    } else {
      told.push({ label: "Ruled by", value: people >= 0 ? "No realm" : "Uninhabited" });
    }
    if (people >= 0) {
      const value = nameOf({ kind: "people", id: people });
      told.push({ of: "peoples", label: "People", value, isMore: true });
    }
    if (faith >= 0) {
      const value = capitalise(nameOf({ kind: "religion", id: faith }));
      told.push({ of: "faith", label: "Faith", value, isMore: true });
    }
    const lead = told.find((row) => row.of === view.kind);
    if (lead !== undefined) rows.push({ label: lead.label, value: lead.value, ...colour });
    for (const { label, value, isMore = false } of told.filter((row) => row !== lead))
      rows.push({ label, value, isMore });
  }
  const record = settlement >= 0 ? world.society.history.settlements[settlement] : undefined;
  if (record !== undefined && record.founded <= state.year) {
    const name = nameOf({ kind: "settlement", id: record.id });
    if (state.settlementAlive[record.id] === 1) {
      const people = plural(Math.round(state.settlementPopulation[record.id]!), "person", "people");
      const label = ROLE_NAMES[state.settlementRole[record.id]!] ?? "Village";
      return [...rows, { label, value: `${name}, ${people}` }];
    }
    if (record.abandoned >= 0 && record.abandoned <= state.year)
      return [...rows, { label: "Ruins", value: name }];
  }
  const mark = landmark >= 0 ? (state.landmarkState[landmark] ?? LANDMARK_STATE.none) : 0;
  if (mark >= LANDMARK_STATE.standing) {
    const name = capitalise(nameOf({ kind: "landmark", id: landmark }));
    const word =
      mark === LANDMARK_STATE.ruined ? "ruined" : mark === LANDMARK_STATE.damaged ? "damaged" : "";
    rows.push({ label: "Landmark", value: word === "" ? name : `${name} (${word})` });
  }
  return rows;
}

/** The card at the pointer: whose land it is over, and what there is to say of it. */
export interface HoverCard {
  title: string;
  /** Whether the title is the name of a province. */
  isProvince: boolean;
  rows: HoverRow[];
}

/**
 * What is under the pointer: the cell, and the settlement and the landmark whose signs are drawn
 * within its reach; -1 for none.
 */
export interface Hover {
  cell: number;
  settlement: number;
  landmark: number;
}

export const NOTHING_UNDER: Hover = { cell: -1, settlement: -1, landmark: -1 };

/** What a click there opens: the settlement, else the landmark, the province, the lake or the sea. */
export function refUnder(world: World, { cell, settlement, landmark }: Hover): EntityRef | null {
  if (settlement >= 0) return { kind: "settlement", id: settlement };
  if (landmark >= 0) return { kind: "landmark", id: landmark };
  if (cell < 0) return null;
  const province = world.provinces.provinceOf[cell] ?? -1;
  if (province >= 0) return { kind: "province", id: province };
  const lake = world.geography.hydrology.lakeOf[cell] ?? -1;
  if (lake >= 0) return { kind: "lake", id: lake };
  const water = world.geography.waterBodyOf[cell] ?? -1;
  return water >= 0 ? { kind: "water", id: water } : null;
}

/** The card for what is under the pointer, or null over no cell. */
export function hoverCard(
  world: World,
  state: YearState,
  view: ViewColouring,
  { cell, settlement, landmark }: Hover,
): HoverCard | null {
  const ground = cellFigures(world.geography, cell);
  if (ground === null) return null;
  const province = world.provinces.provinceOf[cell] ?? -1;
  const isProvince = province >= 0;
  const title = isProvince
    ? (provinceNameAt(world, province, state.year) ?? "Unnamed")
    : ground.title;
  const people = hoverRows(world, state, view, cell, settlement, landmark);
  const land = ground.rows.map(([label, value]): HoverRow => ({ label, value }));
  if (isProvince && view.kind === "land") {
    // The ground is what this view is about.
    const colour = view.colourOf(view.groupOf(regionAt(world, view.kind, cell)));
    return { title, isProvince, rows: [{ ...land[0]!, colour }, ...land.slice(1), ...people] };
  }
  const isMore = isProvince;
  return { title, isProvince, rows: [...people, ...land.map((row) => ({ ...row, isMore }))] };
}
