import {
  createDetails,
  cutSheet,
  generateWorld,
  homeBiomes,
  planAtlas,
  type Sheet,
} from "@palimpsest/core";
import { afterEach, expect, it, vi } from "vitest";
import { startPlanWorker } from "../src/plan/plan-client.js";
import {
  createPlanHandler,
  type FromPlanWorker,
  type ToPlanWorker,
} from "../src/plan/plan-worker.js";
import { workersHere } from "./worker-here.js";

afterEach(() => vi.unstubAllGlobals());

it("draws up the towns of a planet on the sheets of their lands", async () => {
  const store = { readDetails: async () => null, keepDetails: async () => {} };
  workersHere<ToPlanWorker, FromPlanWorker>((post) => createPlanHandler(post, store));
  const world = generateWorld({ seed: "p0", size: "tiny-planet", historyYears: 1500 });
  const atlas = planAtlas(world);
  const { settlements } = world.society.history;
  const planOf = (id: number): number => atlas.sheetOf[settlements[id]!.cell]!;

  const sheets = new Map<number, Sheet>();
  const sheet = vi.fn((plan: number): Promise<Sheet> => {
    if (!sheets.has(plan)) sheets.set(plan, cutSheet(world, atlas, plan));
    return Promise.resolve(sheets.get(plan)!);
  });
  const worker = startPlanWorker({ world, atlas, sheet }, Promise.resolve(null));
  // One whose people come from another part of the planet, its neighbour, and one far from both.
  const homes = homeBiomes(world);
  const biomeOn = (id: number): number =>
    homeBiomes(cutSheet(world, atlas, planOf(id)).world)[settlements[id]!.people]!;
  const first = settlements.findIndex(({ people }, id) => biomeOn(id) !== homes[people]);
  const second = settlements.findIndex((_, id) => id !== first && planOf(id) === planOf(first));
  const third = settlements.findIndex((_, id) => planOf(id) !== planOf(first));
  for (const id of [first, second, third]) {
    const made = await worker.open(id);
    expect(made).toEqual(createDetails(sheets.get(planOf(id))!.world, id, undefined, homes));
    expect(made.plan.settlement).toBe(id);
  }
  expect(sheet.mock.calls).toEqual([[planOf(first)], [planOf(third)]]);
  worker.end();
});
