import { generateWorld, placeOf, stateAt, type YearState } from "@palimpsest/core";
import { expect, it } from "vitest";
import { provinceColours } from "../../src/globe/colours.js";
import { paintFaces } from "../../src/globe/faces.js";
import { globeOver } from "../../src/globe/globe-camera.js";
import { paintsOf } from "../../src/globe/look.js";
import { globePicture } from "../../src/globe/painter-canvas.js";
import { TINT_WASH, TINTS, UNEVEN_MEAN } from "../../src/map/overlay/palette.js";
import { politicalColouring } from "../../src/map/overlay/render-overlay.js";
import { giveTints } from "../../src/map/overlay/tints.js";
import { ownerOf } from "../../src/state/year-state.js";
import { difference, over, rgbOf, type Rgb } from "../colour.js";

const planet = generateWorld({ seed: "p7", size: "tiny-planet", historyYears: 1500 });
const faces = paintFaces(planet, 256);
const tints = giveTints(planet, TINTS.length);

const LOOK = {
  kind: "political",
  style: "painted",
  under: null,
  isAlone: false,
  lit: null,
} as const;

it("has the plain sea of a map where it lies flat under one", () => {
  const plan = { middle: { x: 1, y: 0, z: 0 }, width: 1, height: 1, provinces: new Int32Array(0) };
  const [round, half, flat] = [0, 0.5, 1].map((share) =>
    paintsOf({ ...LOOK, under: { plan, share } }),
  );
  expect(paintsOf(LOOK)).toEqual(round);
  expect(round!.deepSea).not.toEqual(round!.sea);
  expect(round!.net).toBeGreaterThan(half!.net);
  expect([flat!.deepSea, flat!.net]).toEqual([flat!.sea, 0]);
});

/** For each living realm a cell with nothing but its own land around, if there is one. */
function middles(state: YearState): Map<number, number> {
  const { neighborStart, neighborList, cellCount } = planet.geography.mesh;
  const holder = (c: number): number => {
    const province = planet.provinces.provinceOf[c]!;
    return province < 0 ? -1 : ownerOf(state, province);
  };
  const around = (c: number): number[] => [
    ...neighborList.subarray(neighborStart[c], neighborStart[c + 1]),
  ];
  const found = new Map<number, number>();
  for (let c = 0; c < cellCount; c++) {
    const realm = holder(c);
    if (realm < 0 || found.has(realm)) continue;
    const near = around(c).flatMap((n) => [n, ...around(n)]);
    if (near.every((n) => holder(n) === realm)) found.set(realm, c);
  }
  return found;
}

it("shows the realm that holds the middle of the view in its colour, in any year", () => {
  const VP = { widthCss: 200, heightCss: 200, dpr: 1 };
  const paint = TINT_WASH.alpha * (1 - TINT_WASH.uneven * UNEVEN_MEAN);
  for (const year of [500, 1500]) {
    const state = stateAt(planet.society.history, year);
    const view = politicalColouring({ realmTint: tints.realms }, state);
    const colours = provinceColours(view, state);
    const seats = middles(state);
    expect(seats.size).toBeGreaterThan(3);
    for (const [realm, cell] of seats) {
      const { x, y, z } = placeOf(planet.geography.mesh, cell);
      const at = { x: x / faces.radius, y: y / faces.radius, z: z / faces.radius };
      const middleIn = (table: Uint8Array): Rgb => {
        const pixels = globePicture(faces, table, globeOver(at, 2), VP, LOOK);
        const middle = 4 * (100 * 200 + 100);
        return [pixels[middle]!, pixels[middle + 1]!, pixels[middle + 2]!];
      };
      const [bare, painted] = [middleIn(new Uint8Array(0)), middleIn(colours)];
      const apart = TINTS.map((tint) => difference(painted, over(rgbOf(tint), paint, bare)));
      const shown = TINTS[apart.indexOf(Math.min(...apart))];
      expect(shown, `realm ${realm} in ${year}`).toBe(view.colourOf(realm));
    }
  }
});
