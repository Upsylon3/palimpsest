import { generateWorld, stateAt } from "@palimpsest/core";
import { expect, it } from "vitest";
import { buildLabelSites, holdersIn, realmSitesOf } from "../../src/map/labels/sites.js";

it("finds the realms' places from those of another year as from none", () => {
  const world = generateWorld({ seed: "a", size: "tiny", historyYears: 1500 });
  const { history } = world.society;
  const last = stateAt(history, history.years);
  const known = buildLabelSites(world, holdersIn(last));
  for (const year of [history.years, 1200, 1201, 700]) {
    const state = stateAt(history, year);
    const { sites } = realmSitesOf(world, known, state);
    expect(sites.cell.filter((c) => c >= 0).length).toBeGreaterThan(1);
    expect(sites).toEqual(realmSitesOf(world, buildLabelSites(world), state).sites);
  }
});
