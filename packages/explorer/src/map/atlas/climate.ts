import { Biome, type FlatGeography } from "@palimpsest/core";

/** The colour of the ground on a square grid, small enough to travel with the atlas scene. */
export interface ClimateGrid {
  width: number;
  height: number;
  /** Km between two samples. Sample (i, j) lies at (i * step, j * step). */
  step: number;
  /** Opaque colours, row by row. */
  rgba: Uint8ClampedArray<ArrayBuffer>;
}

type Rgb = readonly [number, number, number];

/** Paper where the ground is of no climate, far out at sea: `LAND` of the palette. */
const BARE: Rgb = [239, 228, 198];

/**
 * The ground by biome, each a little off the paper towards what grows there: names and borders
 * have to stay as easy to read on a jungle as on a desert.
 */
export const GROUND: readonly Rgb[] = (() => {
  const ground = new Array<Rgb>(Object.keys(Biome).length).fill(BARE);
  ground[Biome.TemperateForest] = [225, 223, 184];
  ground[Biome.TropicalForest] = [199, 212, 160];
  ground[Biome.Taiga] = [206, 215, 192];
  ground[Biome.TemperateGrassland] = [235, 230, 180];
  ground[Biome.Savanna] = [241, 219, 160];
  ground[Biome.Shrubland] = [235, 218, 173];
  ground[Biome.Desert] = [246, 214, 158];
  ground[Biome.Wetland] = [207, 216, 186];
  ground[Biome.Tundra] = [226, 227, 216];
  ground[Biome.Alpine] = [226, 218, 205];
  ground[Biome.Ice] = [244, 244, 240];
  return ground;
})();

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

/** How far a cell's colour reaches, in cell spacings: climates run into each other. */
const REACH = 2.8;

/** The colours of the land's cells spread over a grid of the cells' size. The sea has no say. */
export function buildClimateGrid({
  mesh,
  isLand,
  biome,
}: Pick<FlatGeography, "mesh" | "isLand" | "biome">): ClimateGrid {
  const step = Math.sqrt((mesh.width * mesh.height) / mesh.cellCount);
  const width = Math.ceil(mesh.width / step) + 1;
  const height = Math.ceil(mesh.height / step) + 1;
  const sums = new Float32Array(3 * width * height);
  const weights = new Float32Array(width * height);
  const reach = REACH * step;
  for (let c = 0; c < mesh.cellCount; c++) {
    if (isLand[c] !== 1) continue;
    const x = mesh.x[c]!;
    const y = mesh.y[c]!;
    const colour = GROUND[biome[c]!] ?? BARE;
    const i1 = Math.min(width - 1, Math.floor((x + reach) / step));
    const j1 = Math.min(height - 1, Math.floor((y + reach) / step));
    for (let j = Math.max(0, Math.ceil((y - reach) / step)); j <= j1; j++) {
      const dy = j * step - y;
      for (let i = Math.max(0, Math.ceil((x - reach) / step)); i <= i1; i++) {
        const dx = i * step - x;
        const near = 1 - (dx * dx + dy * dy) / (reach * reach);
        if (near <= 0) continue;
        const at = j * width + i;
        const w = near * near;
        weights[at]! += w;
        for (let k = 0; k < 3; k++) sums[3 * at + k]! += w * colour[k]!;
      }
    }
  }
  const rgba = new Uint8ClampedArray(4 * width * height);
  for (let at = 0; at < weights.length; at++) {
    const w = weights[at]!;
    for (let k = 0; k < 3; k++) rgba[4 * at + k] = w > 0 ? sums[3 * at + k]! / w : BARE[k]!;
    rgba[4 * at + 3] = 255;
  }
  return { width, height, step, rgba };
}
