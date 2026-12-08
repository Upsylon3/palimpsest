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
