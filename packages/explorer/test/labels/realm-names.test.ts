import {
  generateWorld,
  meshFromData,
  stateAt,
  type FlatWorld,
  type YearState,
} from "@palimpsest/core";
import { beforeAll, describe, expect, it } from "vitest";
import { fitCamera, type Camera, type Viewport } from "../../src/map/camera.js";
import { placeAt } from "../../src/map/labels/at.js";
import {
  visibleLabels,
  type DrawnLabel,
  type Rect,
  type InRealm,
} from "../../src/map/labels/draw-labels.js";
import { buildAtlasScene } from "../../src/map/atlas/scene.js";
import { buildOverlayScene, type OverlayScene } from "../../src/map/overlay/overlay-scene.js";
import { tileLevel } from "../../src/map/tiles.js";
import { largestLandmass, realmLandShares, realmUnderControls } from "../../src/test-hook-tools.js";

/**
 * Where the map screen keeps names off, in CSS px of the map canvas, read from the running app
 * (the `labelExclusions` of the test hook) at the two windows the first view is checked at: the
 * New world and Search group, the zoom buttons, the reserved hover corner, the scale bar, the
 * timeline with the seed chip and the compass, each with 6 px of air.
 */
const rect = (left: number, top: number, right: number, bottom: number): Rect => ({
  left,
  top,
  right,
  bottom,
});
const WINDOWS = [
  {
    name: "1280 x 800",
    vp: { widthCss: 1280, heightCss: 800, dpr: 1 } satisfies Viewport,
    /** The least share of the world's land cells a realm holds to be named at fit. */
    share: 0.025,
    exclusions: [
      rect(6, 46, 112, 127),
      rect(6, 6, 338, 54),
      rect(990, 6, 1274, 278),
      rect(6, 740, 94, 794),
      rect(346, 690, 934, 794),
      rect(1166, 686, 1274, 794),
    ],
  },
  {
    name: "800 x 600",
    vp: { widthCss: 800, heightCss: 600, dpr: 1 } satisfies Viewport,
    share: 0.05,
    exclusions: [
      rect(6, 46, 112, 127),
      rect(6, 6, 338, 54),
      rect(510, 6, 794, 278),
      rect(6, 540, 124, 594),
      rect(170, 490, 630, 594),
      rect(686, 486, 794, 594),
    ],
  },
];

// Two worlds where the biggest landmass has room for its name, and so have the large realms: one
// beside a control may not. docs/architecture/map-drawing.md gives the measured share.
for (const seed of ["look-9", "look-13"]) {
  describe(`names at fit on standard "${seed}" at the present`, () => {
    let world: FlatWorld;
    let overlay: OverlayScene;
    let state: YearState;
    let inRealm: InRealm;
    beforeAll(() => {
      world = generateWorld({ seed, size: "standard" });
      overlay = buildOverlayScene(world, buildAtlasScene(world));
      state = stateAt(world.society.history, world.society.history.years);
      const mesh = meshFromData(world.geography.mesh);
      inRealm = (realm, x, y) => {
        const owner = state.provinceOwner[world.provinces.provinceOf[mesh.cellAt(x, y)] ?? -1];
        return owner === undefined || owner < 0 ? null : owner === realm;
      };
    }, 120_000);

    for (const win of WINDOWS) {
      it(`draws the realms with ${win.share * 100} % of the land, and the biggest landmass, at ${win.name}`, () => {
        const dims = { width: world.geography.mesh.width, height: world.geography.mesh.height };
        const camera: Camera = fitCamera(dims, win.vp);
        const level = tileLevel(camera.scale, 1, dims);
        const placed = placeAt(world, overlay, state, level, 1, camera.scale);
        const drawn: DrawnLabel[] = visibleLabels(placed, camera, win.exclusions, win.vp, inRealm);
        const shares = realmLandShares(world, state);

        // Every realm with the share of the land the window asks for has its name in what is drawn.
        const drawnRealms = new Set(
          drawn.filter((d) => d.label.kind === "realm").map((d) => d.label.ref.id),
        );
        // Those the controls mostly cover are left out (at 800 x 600, a realm under the hover corner).
        const large = shares.filter(
          (r) =>
            // What counts is how large it is on the map, whose land was 0.36 of it when this was set.
            r.share * world.settings.landFraction >= win.share * 0.36 &&
            realmUnderControls(world, state, r.id, camera, win.vp, win.exclusions) <= 0.5,
        );
        const missing = large
          .filter((r) => !drawnRealms.has(r.id))
          .map(
            (r) =>
              `${r.name}: ${(100 * r.share).toFixed(2)} % of the land, ${
                placed.some((p) => p.kind === "realm" && p.ref.id === r.id)
                  ? "placed but not drawn"
                  : "not placed in any wording"
              }`,
          );
        expect(large.length, "enough large realms").toBeGreaterThan(0);
        expect(missing.length, missing.join("; ")).toBeLessThanOrEqual(1);

        // The landmass holding the most land is named.
        const biggest = largestLandmass(world);
        expect(
          drawn.some((d) => d.label.kind === "continent" && d.label.ref.id === biggest),
          `the biggest landmass (${biggest}) is named`,
        ).toBe(true);
      });
    }
  });
}
