import { generateWorld, stateAt } from "@palimpsest/core";
import { expect, test } from "vitest";
import { buildOverlayScene } from "../src/map/overlay/overlay-scene.js";
import { bandTint, TINTS } from "../src/map/overlay/render-overlay.js";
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
