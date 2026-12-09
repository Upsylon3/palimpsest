import { STAGES, type StageId } from "@palimpsest/core";

/** Plain names for what each stage is doing while it runs. */
export const STAGE_LABELS: Record<StageId, string> = {
  mesh: "Laying out the cells",
  plates: "Drawing the plates",
  elevation: "Raising the land",
  erosion: "Wearing down the land",
  climate: "Setting the climate",
  hydrology: "Running the rivers",
  biomes: "Mapping the biomes",
  regions: "Counting the lands and waters",
  land: "Judging the land",
  provinces: "Drawing the provinces",
  peoples: "Founding the peoples",
  history: "Living through the centuries",
};

/** Every step the generation screen lists: the core stages, then the explorer's own drawing step. */
export const GENERATION_STEPS: readonly string[] = [
  ...STAGES.map((stage) => STAGE_LABELS[stage]),
  "Drawing the map",
];

/** What the generation screen adds to the history step while it runs: "Year 812 of 1500". */
export function historyLine(year: number, years: number): string {
  return `Year ${year} of ${years}`;
}

/** How many ticker lines the generation screen keeps on show. */
export const TICKER_SHOWN = 5;

/** The ticker after `added` lines arrive: the last `TICKER_SHOWN`, oldest first. */
export function addTicker<T>(shown: readonly T[], added: readonly T[]): T[] {
  if (added.length === 0) return shown as T[];
  return [...shown, ...added].slice(-TICKER_SHOWN);
}
