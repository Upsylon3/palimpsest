import { generateWorld, stateAt } from "@palimpsest/core";
import { expect, test } from "vitest";
import { buildOverlayScene } from "../src/map/overlay/overlay-scene.js";
import { legendOf } from "../src/map/overlay/legend.js";
import { bandTint, TINTS } from "../src/map/overlay/render-overlay.js";
import { viewColouring } from "../src/map/overlay/views.js";
import { chipColour } from "../src/ui/chips.js";

test("a living realm's chip is its band tint", () => {
  const world = generateWorld({ seed: "e2e-history", size: "tiny" });
  const scene = buildOverlayScene(world);
  const h = world.society.history;
  const state = stateAt(h, h.years);
  let dead = 0;
  for (const r of h.realms) {
    const chip = chipColour(scene, state, { kind: "realm", id: r.id });
    if (state.realmAlive[r.id] === 1) {
      // A vassal's band, and so its chip, is its overlord's.
      expect(chip, `realm ${r.id}`).toBe(TINTS[bandTint(scene, state, r.id)]);
    } else {
      expect(chip, `realm ${r.id}, not alive`).toBeNull();
      dead++;
    }
  }
  expect(dead, "a realm that has ended or is yet to be").toBeGreaterThan(0);
  expect(chipColour(scene, state, { kind: "settlement", id: 0 })).toBeNull();
});

test("chips follow the view", () => {
  const world = generateWorld({ seed: "e2e-history", size: "tiny" });
  const scene = buildOverlayScene(world);
  const h = world.society.history;
  const state = stateAt(h, h.years);
  const faith = viewColouring("faith", world, scene, state);
  const legend = legendOf(faith, world, state);
  expect(legend.entries.length).toBeGreaterThan(0);
  for (const e of legend.entries) {
    expect(chipColour(scene, state, e.ref!, faith), e.text).toBe(e.colour);
  }
  // A faith nobody holds in the year has no colour on the map, and so no chip.
  const held = new Set(state.provinceReligion);
  const unheld = h.religions.find((r) => !held.has(r.id));
  if (unheld !== undefined) {
    expect(chipColour(scene, state, { kind: "religion", id: unheld.id }, faith)).toBeNull();
  }
  // Realms are not what the faith view colours.
  const living = h.realms.find((r) => state.realmAlive[r.id] === 1)!;
  expect(chipColour(scene, state, { kind: "realm", id: living.id }, faith)).toBeNull();
  expect(chipColour(scene, state, { kind: "realm", id: living.id })).toBe(
    TINTS[bandTint(scene, state, living.id)],
  );
});
