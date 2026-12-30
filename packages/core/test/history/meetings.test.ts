import { expect, it, vi } from "vitest";
import { firstCircles } from "../../src/history/circles";
import { generateWorld } from "../../src/world/generate";
import { checkWorld } from "../world-with";

// No ship ever leaves for the open sea, so the lands of a planet stay strangers for good.
vi.mock("../../src/history/voyages", async (original) => ({
  ...(await original<typeof import("../../src/history/voyages")>()),
  createVoyagesSystem: () => ({ name: "voyages", every: 1, step: () => {} }),
}));

it("lets nothing pass between lands that no ship has found, however near they lie", () => {
  const world = generateWorld({ seed: "p437", size: "tiny-planet", historyYears: 1500 });
  const { events, snapshots } = world.society.history;
  const lands = firstCircles(world);
  const peopled = [...snapshots[0]!.provincePeople].flatMap((p, i) => (p < 0 ? [] : [lands[i]!]));
  expect(new Set(peopled).size).toBeGreaterThan(1);
  // Both go by how far it is from town to town.
  expect(events.of("league-formed", "league-joined").length).toBeGreaterThan(0);
  const undersold = events
    .of("craft-ended")
    .filter((e) => e.causes.some((c) => c.kind === "condition" && c.code === "undersold"));
  expect(undersold.length).toBeGreaterThan(0);
  checkWorld(world);
});
