import type { StageId } from "@palimpsest/core";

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
};
