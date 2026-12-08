import { Biome, type Geography } from "@palimpsest/core";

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
