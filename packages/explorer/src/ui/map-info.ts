import {
  Biome,
  LANDMARK_STATE,
  displayName,
  houseName,
  type Geography,
  type World,
  type YearState,
} from "@palimpsest/core";
import { landmarksFor, symbolsFor } from "../map/overlay/render-overlay.js";
import type { OverlayScene } from "../map/overlay/overlay-scene.js";
import { baseScale } from "../map/tiles.js";

/** The scale bar is at most this wide, CSS px. */
export const SCALE_BAR_MAX_PX = 120;

/** A land cell carrying at least this much water, m³/s, shows its river. */
export const RIVER_DISCHARGE = 30;

export interface ScaleBar {
  km: number;
  px: number;
  label: string;
}

const grouped = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const grouped1 = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

/**
 * The longest "nice" length (1, 2 or 5 x 10^n km) that fits in `SCALE_BAR_MAX_PX` at `scale` CSS px
 * per km.
 */
export function scaleBar(scale: number): ScaleBar {
  const maxKm = SCALE_BAR_MAX_PX / scale;
  const exponent = Math.floor(Math.log10(maxKm));
  const candidates = [5, 2, 1].map((m) => m * 10 ** exponent);
  // 1 x 10^exponent always fits; the last resort only guards against rounding in log10.
  let km = candidates.find((c) => c <= maxKm) ?? 5 * 10 ** (exponent - 1);
  km = Number(km.toPrecision(6));
  return { km, px: km * scale, label: `${grouped1.format(km)} km` };
}

/** One decimal place, and never "-0.0". */
function oneDecimal(v: number): string {
  const text = v.toFixed(1);
  return text === "-0.0" ? "0.0" : text;
}

const BIOME_NAMES: Record<Biome, string> = {
  [Biome.Ocean]: "Sea",
  [Biome.Lake]: "Lake",
  [Biome.Ice]: "Ice",
  [Biome.Tundra]: "Tundra",
  [Biome.Taiga]: "Taiga",
  [Biome.TemperateForest]: "Temperate forest",
  [Biome.TemperateGrassland]: "Temperate grassland",
  [Biome.Shrubland]: "Shrubland",
  [Biome.Desert]: "Desert",
  [Biome.Savanna]: "Savanna",
  [Biome.TropicalForest]: "Tropical forest",
  [Biome.Wetland]: "Wetland",
  [Biome.Alpine]: "Alpine",
};

export function biomeName(biome: number): string {
  return BIOME_NAMES[biome as Biome] ?? "Unknown";
}

export interface CellFigures {
  title: string;
  rows: Array<[label: string, value: string]>;
}

type FigureSource = Pick<
  Geography,
  "elevation" | "temperature" | "precipitation" | "biome" | "hydrology"
>;

/** What the hover panel says about a cell, or null when the pointer is over no cell. */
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
  const rows: CellFigures["rows"] = [
    ["Elevation", `${grouped.format(elevation)} m`],
    ["Temperature", `${oneDecimal(g.temperature[cell]!)} °C`],
    ["Precipitation", `${grouped.format(g.precipitation[cell]!)} mm/yr`],
  ];
  const discharge = g.hydrology.discharge[cell]!;
  if (discharge >= RIVER_DISCHARGE) rows.push(["River", `${grouped.format(discharge)} m³/s`]);
  return { title: biomeName(g.biome[cell]!), rows };
}

/** A settlement counts as under the pointer when its symbol is at most this far off, CSS px. */
export const SETTLEMENT_REACH_PX = 10;

/**
 * The most rows the hover panel can show: a river's cell with a province, its realm, its ruler
 * (with the house), the people and their faith, and a settlement (a landmark takes one row, only
 * where no settlement is under the pointer).
 */
export const HOVER_ROWS_MAX = 12;

const ROLE_NAMES = ["Village", "Town", "City"] as const;

/** A name as a panel value: its first letter in capitals ("the House of X" reads "The House of X"). */
const capitalised = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * The settlement whose symbol is drawn at tile level `level` in `state` and lies within
 * `SETTLEMENT_REACH_PX` CSS px of the point (`x`, `y`) km at the camera scale `scale` (CSS px per
 * km); the nearest if several, ties to the lower id. -1 when there is none. Only what the overlay
 * draws counts (the same `chooseSymbols` list): a settlement that is thinned away, not founded yet
 * or hidden at a coarse level is never found, and a ruin is found only as the cross it is drawn as.
 */
export function settlementNear(
  world: World,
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

/**
 * The landmark whose symbol is drawn at tile level `level` in `state` and lies within
 * `SETTLEMENT_REACH_PX` CSS px of (`x`, `y`) km at the camera scale `scale`, as `settlementNear`
 * finds settlements: the nearest, ties to the lower id, -1 for none.
 */
export function landmarkNear(
  world: World,
  state: YearState,
  level: number,
  scale: number,
  x: number,
  y: number,
  dpr = 1,
): number {
  const dims = { width: world.geography.mesh.width, height: world.geography.mesh.height };
  const marks = landmarksFor(world, state, level, baseScale(dims) * 2 ** level, dpr);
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

/**
 * What the hover panel adds about a cell in the year of `state`: its province, who rules it ("No
 * realm" before a realm takes it, "Uninhabited" where no people lives) with the realm's ruler and
 * the ruler's house in one row, the people living there and their faith, then the settlement
 * under the pointer (`settlement`, an id or -1): its name, role and population, or "Ruins of" its
 * name when it was abandoned by then, or, where there is none, the landmark under it (`landmark`,
 * an id or -1) with its state. Names are those `displayName` gives for that year. A cell outside
 * the provinces (sea, lake) has none of the first rows.
 */
export function hoverRows(
  world: World,
  state: YearState,
  cell: number,
  settlement: number,
  landmark = -1,
): Array<[label: string, value: string]> {
  const rows: Array<[string, string]> = [];
  const province = cell >= 0 ? (world.provinces.provinceOf[cell] ?? -1) : -1;
  if (province >= 0) {
    rows.push(["Province", provinceNameAt(world, province, state.year) ?? "Unnamed"]);
    const people = state.provincePeople[province]!;
    const owner = state.provinceOwner[province]!;
    if (owner >= 0 && state.realmAlive[owner] === 1) {
      rows.push(["Ruled by", displayName(world, { kind: "realm", id: owner }, state.year)]);
      const ruler = state.realmRuler[owner] ?? -1;
      const person = ruler >= 0 ? world.society.history.characters[ruler] : undefined;
      if (person !== undefined) {
        const name = displayName(world, { kind: "character", id: ruler }, state.year);
        const house = person.dynasty >= 0 ? houseName(world, person.dynasty, "") : "";
        rows.push(["Ruler", house === "" ? name : `${name} of ${house}`]);
      }
    } else {
      rows.push(["Ruled by", people >= 0 ? "No realm" : "Uninhabited"]);
    }
    if (people >= 0) {
      rows.push(["People", displayName(world, { kind: "people", id: people }, state.year)]);
    }
    const faith = state.provinceReligion[province] ?? -1;
    if (faith >= 0) {
      rows.push([
        "Faith",
        capitalised(displayName(world, { kind: "religion", id: faith }, state.year)),
      ]);
    }
  }
  const record = settlement >= 0 ? world.society.history.settlements[settlement] : undefined;
  if (record !== undefined && record.founded <= state.year) {
    const name = displayName(world, { kind: "settlement", id: record.id }, state.year);
    if (state.settlementAlive[record.id] === 1) {
      rows.push(["Settlement", name]);
      rows.push(["Role", ROLE_NAMES[state.settlementRole[record.id]!] ?? "Village"]);
      rows.push(["Population", grouped.format(state.settlementPopulation[record.id]!)]);
    } else if (record.abandoned >= 0 && record.abandoned <= state.year) {
      rows.push(["Settlement", `Ruins of ${name}`]);
    }
  }
  const shown = rows.some(([label]) => label === "Settlement");
  const mark = landmark >= 0 && !shown ? (state.landmarkState[landmark] ?? LANDMARK_STATE.none) : 0;
  if (mark >= LANDMARK_STATE.standing) {
    const name = capitalised(displayName(world, { kind: "landmark", id: landmark }, state.year));
    const word =
      mark === LANDMARK_STATE.ruined ? "ruined" : mark === LANDMARK_STATE.damaged ? "damaged" : "";
    rows.push(["Landmark", word === "" ? name : `${name} (${word})`]);
  }
  return rows;
}
