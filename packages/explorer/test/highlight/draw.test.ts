import { generateWorld, type World } from "@palimpsest/core";
import { beforeAll, expect, test } from "vitest";
import type { Camera, Viewport } from "../../src/map/camera.js";
import { ARROW_EDGE_PX, drawHighlights } from "../../src/map/highlight/draw.js";
import { highlightOf, type Highlight } from "../../src/map/highlight/geometry.js";
import { buildOverlayScene, type OverlayScene } from "../../src/map/overlay/overlay-scene.js";
import { createYearStates } from "../../src/state/year-state.js";

let world: World;
let scene: OverlayScene;
let town: Highlight;

/** A 2D context that does nothing: drawHighlights reports what it drew. */
const quiet = new Proxy({}, { get: () => () => undefined, set: () => true }) as never;

beforeAll(() => {
  world = generateWorld({ seed: "e2e-history", size: "tiny" });
  scene = buildOverlayScene(world);
  const h = world.society.history;
  const s = h.settlements.find((x) => x.abandoned < 0)!;
  town = highlightOf(
    world,
    scene,
    createYearStates(world),
    { kind: "settlement", id: s.id },
    h.years,
  );
});

test("draws an arrow toward a thing off screen", () => {
  const vp: Viewport = { widthCss: 800, heightCss: 600, dpr: 1 };
  const none = { left: 0, top: 0, right: 0, bottom: 0 };
  const at = town.rings[0]!;
  const draw = (camera: Camera, inset = none) =>
    drawHighlights(
      quiet,
      [{ highlight: town, strength: "hover" }],
      scene,
      camera,
      vp,
      inset,
      "serif",
    );

  // In view: its name, no arrow.
  const seen = draw({ centerX: at.x, centerY: at.y, scale: 1 });
  expect(seen.names).toEqual([town.name!.text]);
  expect(seen.arrows).toEqual([]);

  // Far to the left of the view: an arrow with its name, inside the map and off its edges.
  const far = draw({ centerX: at.x + 5000, centerY: at.y, scale: 1 });
  expect(far.arrows.map((a) => a.text)).toEqual([town.name!.text]);
  const { x, y } = far.arrows[0]!;
  expect(x).toBeGreaterThanOrEqual(ARROW_EDGE_PX);
  expect(x).toBeLessThan(vp.widthCss / 2);
  expect(y).toBeGreaterThanOrEqual(ARROW_EDGE_PX);
  expect(y).toBeLessThanOrEqual(vp.heightCss - ARROW_EDGE_PX);

  // Under the page panel counts as off screen; the arrow stays on the map's side of the panel.
  const panel = { ...none, right: 500 };
  const under = draw({ centerX: at.x - 100, centerY: at.y, scale: 1 }, panel);
  expect(under.arrows.map((a) => a.text)).toEqual([town.name!.text]);
  expect(under.arrows[0]!.x).toBeLessThanOrEqual(vp.widthCss - panel.right - ARROW_EDGE_PX);
});

test("names a story's place only when the map does not name it itself", () => {
  const vp: Viewport = { widthCss: 800, heightCss: 600, dpr: 1 };
  const none = { left: 0, top: 0, right: 0, bottom: 0 };
  const { id, founded } = world.society.history.settlements.find((s) => s.founded > 1)!;
  const named = (year: number): string[] => {
    const states = createYearStates(world);
    const highlight = highlightOf(world, scene, states, { kind: "settlement", id }, year);
    const at = highlight.rings[0]!;
    const camera = { centerX: at.x, centerY: at.y, scale: 1 };
    const items = [{ highlight, strength: "story" as const }];
    return drawHighlights(quiet, items, scene, camera, vp, none, "serif").names;
  };
  expect(named(founded)).toEqual([]);
  // The map of a year without the town has no name for it.
  expect(named(founded - 1)).toHaveLength(1);
});
