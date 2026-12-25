import { Biome } from "@palimpsest/core";
import { expect, it } from "vitest";
import { GROUND, buildClimateGrid } from "../../src/map/atlas/climate.js";
import { gridMesh } from "./grid-mesh.js";

it("colours the ground by its climate, softly from one to the next, and never by the sea", () => {
  // Three belts of 8 by 12 cells: sea, desert, jungle.
  const mesh = gridMesh(24, 12);
  const belt = (c: number): number => Math.floor((c % 24) / 8);
  const cells = Array.from({ length: mesh.cellCount }, (_, c) => c);
  const grid = buildClimateGrid({
    mesh,
    isLand: Uint8Array.from(cells, (c) => (belt(c) === 0 ? 0 : 1)),
    biome: Uint8Array.from(
      cells,
      (c) => [Biome.Ocean, Biome.Desert, Biome.TropicalForest][belt(c)]!,
    ),
  });
  const at = (xCells: number): number[] => {
    const unit = mesh.width / 24;
    const i = Math.round((xCells * unit) / grid.step);
    const j = Math.round(mesh.height / 2 / grid.step);
    return [...grid.rgba.slice(4 * (j * grid.width + i), 4 * (j * grid.width + i) + 4)];
  };
  const [desert, jungle] = [GROUND[Biome.Desert]!, GROUND[Biome.TropicalForest]!];
  expect(at(12)).toEqual([...desert, 255]);
  expect(at(20)).toEqual([...jungle, 255]);
  // The coast has the colour of the land beside it, and the border is between the two.
  expect(at(8)).toEqual([...desert, 255]);
  const border = at(16);
  for (let k = 0; k < 3; k++) {
    expect(border[k]).toBeGreaterThan(Math.min(desert[k]!, jungle[k]!));
    expect(border[k]).toBeLessThan(Math.max(desert[k]!, jungle[k]!));
  }
});
