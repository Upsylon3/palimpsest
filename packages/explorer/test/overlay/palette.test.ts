import { Biome } from "@palimpsest/core";
import { expect, it } from "vitest";
import { PAINTED_SEA } from "../../src/map/atlas/palette.js";
import { LABEL_STYLE } from "../../src/map/labels/candidates.js";
import { LABEL_HALO } from "../../src/map/labels/draw-labels.js";
import {
  CLIMATE_TINTS,
  CLIMATE_WASH,
  DENSITY_STEPS,
  NEAR_TINTS,
  onLand,
  PAINTED_LAND,
  STEP_WASH,
  TINT_WASH,
  TINTS,
  WEALTH_STEPS,
} from "../../src/map/overlay/palette.js";
import { contrast, difference, lab, over, rgbOf, SIGHTS } from "../colour.js";

const tints = TINTS.map((c) => rgbOf(onLand(c, TINT_WASH)));
const sea = rgbOf(PAINTED_SEA);

it("the tints stay apart on the map, for eyes weak in red or green too", () => {
  const near: string[] = [];
  for (const sight of SIGHTS) {
    tints.forEach((tint, i) => {
      const water = difference(tint, sea, sight);
      expect(water, `${TINTS[i]} and the sea, ${sight}`).toBeGreaterThan(sight === "full" ? 15 : 7);
      tints.slice(0, i).forEach((other, j) => {
        const apart = difference(tint, other, sight);
        const pair = `${TINTS[j]} and ${TINTS[i]}, ${sight}`;
        expect(apart, pair).toBeGreaterThan(sight === "full" ? 10 : 6);
        if (sight !== "full" && apart < 10) near.push(`${j}/${i}`);
      });
    });
  }
  // The tints that neighbours do not get while there is a choice are the nearest ones.
  expect([...new Set(near)].sort()).toEqual(NEAR_TINTS.map((pair) => pair.join("/")).sort());
});

/** The climates that have the most border in common. */
const MEET: readonly (readonly [Biome, Biome])[] = [
  [Biome.TemperateForest, Biome.TemperateGrassland],
  [Biome.TemperateForest, Biome.Taiga],
  [Biome.TemperateForest, Biome.TropicalForest],
  [Biome.TemperateForest, Biome.Shrubland],
  [Biome.TemperateForest, Biome.Savanna],
  [Biome.TemperateGrassland, Biome.Desert],
  [Biome.TemperateGrassland, Biome.Shrubland],
  [Biome.TemperateGrassland, Biome.Taiga],
  [Biome.Taiga, Biome.Tundra],
  [Biome.Taiga, Biome.Alpine],
  [Biome.Tundra, Biome.Desert],
  [Biome.Tundra, Biome.Alpine],
  [Biome.Savanna, Biome.TropicalForest],
  [Biome.Shrubland, Biome.Desert],
];

it("the climates stay apart on the map, most of all those that meet", () => {
  const climates = Object.entries(CLIMATE_TINTS).map(([biome, tint]) => ({
    biome: Number(biome),
    drawn: rgbOf(onLand(tint, CLIMATE_WASH)),
  }));
  for (const sight of SIGHTS) {
    const [apart, meeting] = sight === "full" ? [11, 13] : [6, 8.5];
    climates.forEach(({ biome, drawn }, i) => {
      expect(difference(drawn, sea, sight), `${biome} and the sea, ${sight}`).toBeGreaterThan(7.5);
      for (const other of climates.slice(0, i)) {
        const isMet = MEET.some((pair) => pair.every((b) => b === biome || b === other.biome));
        expect(
          difference(drawn, other.drawn, sight),
          `${biome} and ${other.biome}, ${sight}`,
        ).toBeGreaterThan(isMet ? meeting : apart);
      }
    });
  }
});

it("the steps run evenly from light land to dark", () => {
  for (const steps of [DENSITY_STEPS, [...WEALTH_STEPS].reverse()]) {
    const land = steps.map((c) => rgbOf(onLand(c, STEP_WASH)));
    for (const sight of SIGHTS) {
      expect(difference(land[0]!, rgbOf(PAINTED_LAND), sight)).toBeGreaterThan(15);
      expect(difference(land[0]!, sea, sight)).toBeGreaterThan(15);
      for (let i = 1; i < land.length; i++) {
        const name = `${steps[i - 1]} and ${steps[i]}, ${sight}`;
        expect(lab(land[i - 1]!, sight)[0] - lab(land[i]!, sight)[0], name).toBeGreaterThan(5);
        expect(difference(land[i - 1]!, land[i]!, sight), name).toBeGreaterThan(5.5);
      }
    }
  }
});

it("the names on the map can be read on every colour", () => {
  const washes = [
    ...TINTS.map((c) => over(rgbOf(c), TINT_WASH.alpha, rgbOf(PAINTED_LAND))),
    ...[...DENSITY_STEPS, ...WEALTH_STEPS].map((c) =>
      over(rgbOf(c), STEP_WASH.alpha, rgbOf(PAINTED_LAND)),
    ),
    ...Object.values(CLIMATE_TINTS).map((c) =>
      over(rgbOf(c), CLIMATE_WASH.alpha, rgbOf(PAINTED_LAND)),
    ),
  ];
  const [halo, strength] = [rgbOf(LABEL_HALO), Number(/([\d.]+)\)$/.exec(LABEL_HALO)![1])];
  for (const ink of new Set(Object.values(LABEL_STYLE).map((style) => style.colour))) {
    for (const wash of washes) {
      expect(contrast(rgbOf(ink), over(halo, strength, wash)), `${ink} on ${wash}`).toBeGreaterThan(
        4.5,
      );
    }
  }
});
