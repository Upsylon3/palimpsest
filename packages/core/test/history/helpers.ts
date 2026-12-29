import { EventLog } from "../../src/history/log";
import { setOwner } from "../../src/history/owned";
import {
  createSimContext,
  createSimState,
  createSociety,
  simulateHistory,
  type HistorySystem,
  type SimContext,
  type SocietyInMaking,
} from "../../src/history/simulate";
import type { History, Society } from "../../src/history/types";
import { generateLanguage } from "../../src/language/lexicon";
import type { ProvinceMap } from "../../src/provinces/provinces";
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
      setOwner(ctx.state, province, realm);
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

/** The five tiny seeds the history system tests run on. */
export const HISTORY_SEEDS = ["palimpsest-golden", "inv-0", "det-0", "a", "history-5"] as const;

/** The context of an already generated world. What adds to its history needs an `editable` one. */
export function readContext(world: World): SimContext {
  const society = world.society as SocietyInMaking;
  return { ...contextFor(world, world.settings.historyYears), society };
}

/** Runs `systems` over the years and leaves the finished history in the society of `ctx`. */
export function runHistory(ctx: SimContext, systems: HistorySystem[]): History {
  const society: Society = ctx.society;
  return (society.history = simulateHistory(ctx, systems));
}

/**
 * A constructed graph over six real provinces: 0 is the cradle and borders 1 to 4 by land;
 * province 5 is an island, linked to 0 and 1 by 200 km of sea only. Every province holds 30 000
 * people (farming), the one people has the given seafaring.
 */
export function sixProvinces(base: World, seafaring: number) {
  // The six provinces with the most good building sites, so a settlements run has room.
  const good = (p: { cells: Int32Array }): number =>
    p.cells.filter((c) => base.land.siteQuality[c]! >= 0.3).length;
  const real = [...base.provinces.provinces]
    .sort((a, b) => good(b) - good(a) || a.id - b.id)
    .slice(0, 6);
  const provinces = real.map((p, id) => ({
    ...p,
    id,
    landmass: 0,
    capacity: 30_000,
    areaKm2: 1000,
  }));
  const land: number[][] = [[1, 2, 3, 4], [0], [0], [0], [0], []];
  const sea: number[][] = [[5], [5], [], [], [], [0, 1]];
  const csr = (lists: number[][]): { start: Int32Array; to: Int32Array } => {
    const start = new Int32Array(lists.length + 1);
    lists.forEach((l, i) => (start[i + 1] = start[i]! + l.length));
    return { start, to: Int32Array.from(lists.flat()) };
  };
  const a = csr(land);
  const s = csr(sea);
  const pm: ProvinceMap = {
    provinceOf: new Int32Array(0),
    provinces,
    adjacencyStart: a.start,
    adjacency: a.to,
    borderKm: new Float32Array(a.to.length).fill(50),
    seaLinkStart: s.start,
    seaLinks: s.to,
    seaKm: new Float32Array(s.to.length).fill(200),
  };
  const parts = {
    settings: { ...base.settings, historyYears: 300 },
    geography: base.geography,
    land: base.land,
    provinces: pm,
  };
  const book = { records: [], used: {}, skeletons: {} };
  const streams = createStreams("six-provinces");
  const ctx = createSimContext({
    world: parts,
    society: createSociety(parts, book),
    book,
    log: new EventLog(),
    state: createSimState(6),
    streams,
  });
  ctx.society.languages.push(generateLanguage(0, 0, streams("language")));
  ctx.society.peoples.push({
    id: 0,
    nameId: -1,
    languageId: 0,
    parent: -1,
    originProvince: 0,
    founded: 0,
    ended: -1,
    culture: { subsistence: "farming", seafaring, martial: 0.5, mercantile: 0.5 },
  });
  ctx.state.peopleAlive.push(1);
  ctx.state.provincePopulation[0] = 20_000;
  ctx.state.provincePeople[0] = 0;
  ctx.state.provinceSettled[0] = 0;
  return { ctx, island: 5 };
}
