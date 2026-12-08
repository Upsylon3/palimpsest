import { EventLog } from "../../src/history/log";
import {
  createSimContext,
  createSimState,
  createSociety,
  type HistorySystem,
  type SimContext,
} from "../../src/history/simulate";
import { createStreams } from "../../src/rng/streams";
import type { World } from "../../src/world/types";

/** A context over `world`'s geography with `years` of history and no founding. */
export function contextFor(world: World, years: number): SimContext {
  const settings = { ...world.settings, historyYears: years };
  const book = { records: [], used: {}, skeletons: {} };
  const parts = {
    settings,
    geography: world.geography,
    land: world.land,
    provinces: world.provinces,
  };
  return createSimContext({
    world: parts,
    society: createSociety(parts, book),
    book,
    log: new EventLog(),
    state: createSimState(world.provinces.provinces.length),
    streams: createStreams(settings.seed),
  });
}

/**
 * Every year, flips the owner of a few random provinces and records each flip as an event whose
 * effect matches, so replaying the log reproduces the state.
 */
export const flipper: HistorySystem = {
  name: "flipper",
  every: 1,
  step(ctx, year) {
    const rng = ctx.rng("flipper");
    const n = ctx.state.provinceOwner.length;
    for (let i = 0; i < 3; i++) {
      const province = rng.int(0, n - 1);
      const realm = rng.int(-1, 4);
      ctx.state.provinceOwner[province] = realm;
      ctx.state.provincePopulation[province] = rng.range(0, 50_000);
      ctx.log.add({
        year,
        type: "province-joined",
        province,
        cell: -1,
        realms: [],
        peoples: [],
        settlements: [],
        wars: [],
        provinces: [province],
        causes: [{ kind: "condition", code: "kinship", province, realm, people: -1, value: 1 }],
        effects: [{ kind: "owner", province, realm }],
        notable: false,
      });
    }
  },
};
