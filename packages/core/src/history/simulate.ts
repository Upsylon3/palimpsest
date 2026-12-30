import type { NameBook } from "../language/names";
import type { Prng } from "../rng/prng";
import type { StreamFactory } from "../rng/streams";
import { ObjectList } from "../list/list";
import { PackedList, pack } from "../list/packed-list";
import type { World } from "../world/types";
import { GrowingEvents } from "./events";
import { findRanges } from "./features";
import { INNOVATIONS } from "./innovations";
import type { EventLog } from "./log";
import {
  CULTURE_TRAITS,
  type Character,
  type History,
  type People,
  type Snapshot,
  type Society,
} from "./types";

/** A snapshot is taken every this many years from year 0, and once more at the last year. */
export const SNAPSHOT_INTERVAL = 50;

export interface SimState {
  // Per province, typed arrays sized to the province count.
  provincePopulation: Float64Array;
  provincePeople: Int32Array;
  provinceOwner: Readonly<Int32Array>;
  provinceUnrest: Float32Array;
  /** Year the province was first settled, -1 while it is empty. */
  provinceSettled: Int32Array;
  // Per entity, plain arrays that grow as entities are created; snapshots copy them into typed arrays.
  settlementPopulation: number[];
  settlementAlive: number[];
  settlementRole: number[];
  realmAlive: readonly number[];
  realmCapital: readonly number[];
  realmGovernment: number[];
  warActive: number[];
  peopleAlive: number[];
  /** Per realm, its ruler (-1 for none) and the regent of a minor ruler (-1 for none). */
  realmRuler: number[];
  realmRegent: number[];
  /** Per realm, its law of succession as an index into `SUCCESSION_LAWS`. */
  realmLaw: number[];
  /** Per province, the realm occupying it in a war, -1 for none. */
  occupiedBy: Int32Array;
  /** Per realm, its wealth. */
  realmWealth: number[];
  /** Per route, 1 while it is open. */
  routeActive: number[];
  /** Per realm, its overlord, -1 for none. */
  realmOverlord: number[];
  /** Per treaty, 1 while it is in force. */
  treatyActive: number[];
  /** Per province, the religion it holds, -1 for none. */
  provinceReligion: Int32Array;
  /** Per realm, its religion. */
  realmReligion: number[];
  /** Per epidemic, 1 while it rages. */
  epidemicActive: number[];
  /** Per people, its seafaring, martial and mercantile now, 3 values each. */
  peopleCulture: number[];
  /** Per settlement, the name it goes by now. */
  settlementName: number[];
  /** Per realm, the innovations it knows, one bit per index of `INNOVATIONS`. */
  realmInnovations: number[];
  /** Per landmark, its state (`LANDMARK_STATE`). */
  landmarkState: number[];
  /** Per province, the circle of lands it belongs to (`circles.ts`). */
  circleOf: Int32Array;
  /** Per pair of circles, the year in which they met, -1 while they have not. */
  metSince: Int32Array[];
}

/** A history while it is made: its characters may still change, and its log is `SimContext.log`. */
export type HistoryInMaking = Omit<History, "characters"> & { characters: ObjectList<Character> };
export type SocietyInMaking = Omit<Society, "history"> & { history: HistoryInMaking };

export interface SimContext {
  world: Pick<World, "settings" | "geography" | "land" | "provinces">;
  /** Being filled: languages, peoples, names, features and the history's entity lists. */
  society: SocietyInMaking;
  /** The name book; its records become `society.names`. */
  book: NameBook;
  log: EventLog;
  state: SimState;
  /** The world's stream factory, for streams a system needs besides its own. */
  streams: StreamFactory;
  /** `streams("history." + system)`, created once per system: the same object on every call. */
  rng(system: string): Prng;
}

export interface HistorySystem {
  name: string;
  /** The system runs in years that are multiples of this. */
  every: number;
  step(ctx: SimContext, year: number): void;
}

/**
 * A state of an empty world with `provinceCount` provinces: nobody anywhere, no entities. The lands
 * are one circle unless `circleOf` (`firstCircles`) says otherwise.
 */
export function createSimState(
  provinceCount: number,
  circleOf: Int32Array = new Int32Array(provinceCount),
): SimState {
  const circles = 1 + circleOf.reduce((most, circle) => Math.max(most, circle), 0);
  return {
    provincePopulation: new Float64Array(provinceCount),
    provincePeople: new Int32Array(provinceCount).fill(-1),
    provinceOwner: new Int32Array(provinceCount).fill(-1),
    provinceUnrest: new Float32Array(provinceCount),
    provinceSettled: new Int32Array(provinceCount).fill(-1),
    settlementPopulation: [],
    settlementAlive: [],
    settlementRole: [],
    realmAlive: [],
    realmCapital: [],
    realmGovernment: [],
    warActive: [],
    peopleAlive: [],
    realmRuler: [],
    realmRegent: [],
    realmLaw: [],
    occupiedBy: new Int32Array(provinceCount).fill(-1),
    realmWealth: [],
    routeActive: [],
    realmOverlord: [],
    treatyActive: [],
    provinceReligion: new Int32Array(provinceCount).fill(-1),
    realmReligion: [],
    epidemicActive: [],
    peopleCulture: [],
    settlementName: [],
    realmInnovations: [],
    landmarkState: [],
    circleOf: circleOf.slice(),
    metSince: Array.from({ length: circles }, () => new Int32Array(circles).fill(-1)),
  };
}

/** Builds a context whose `rng` memoises one stream per system name. */
export function createSimContext(parts: Omit<SimContext, "rng">): SimContext {
  const cache = new Map<string, Prng>();
  return {
    ...parts,
    rng(system: string): Prng {
      let rng = cache.get(system);
      if (rng === undefined) {
        rng = parts.streams("history." + system);
        cache.set(system, rng);
      }
      return rng;
    },
  };
}

type Typed = Float32Array | Uint8Array | Int32Array | Uint32Array;

/** `a` grown to `length` entries, the new ones set to `fill`. */
function grow<T extends Typed>(a: T, length: number, fill: number): T {
  const out = new (a.constructor as new (n: number) => T)(length);
  if (fill !== 0) out.fill(fill);
  out.set(a);
  return out;
}

/** A snapshot of `state` with per-entity arrays as long as the lists are now. */
function takeSnapshot(state: SimState, year: number): Snapshot {
  return {
    year,
    provincePopulation: Float32Array.from(state.provincePopulation),
    provincePeople: state.provincePeople.slice(),
    provinceOwner: state.provinceOwner.slice(),
    settlementPopulation: Float32Array.from(state.settlementPopulation),
    settlementAlive: Uint8Array.from(state.settlementAlive),
    settlementRole: Uint8Array.from(state.settlementRole),
    realmAlive: Uint8Array.from(state.realmAlive),
    realmCapital: Int32Array.from(state.realmCapital),
    realmGovernment: Uint8Array.from(state.realmGovernment),
    warActive: Uint8Array.from(state.warActive),
    peopleAlive: Uint8Array.from(state.peopleAlive),
    realmRuler: Int32Array.from(state.realmRuler),
    realmRegent: Int32Array.from(state.realmRegent),
    realmLaw: Uint8Array.from(state.realmLaw),
    realmWealth: Float32Array.from(state.realmWealth),
    routeActive: Uint8Array.from(state.routeActive),
    realmOverlord: Int32Array.from(state.realmOverlord),
    treatyActive: Uint8Array.from(state.treatyActive),
    provinceReligion: state.provinceReligion.slice(),
    realmReligion: Int32Array.from(state.realmReligion),
    epidemicActive: Uint8Array.from(state.epidemicActive),
    peopleCulture: Float32Array.from(state.peopleCulture),
    settlementName: Int32Array.from(state.settlementName),
    realmInnovations: Uint32Array.from(state.realmInnovations),
    landmarkState: Uint8Array.from(state.landmarkState),
  };
}

function padSnapshot(
  s: Snapshot,
  counts: {
    settlements: number;
    realms: number;
    wars: number;
    peoples: number;
    routes: number;
    treaties: number;
    epidemics: number;
    landmarks: number;
  },
  history: Pick<History, "settlements">,
  peoples: readonly People[],
): Snapshot {
  // A people or a settlement founded after the snapshot has its founding culture and name in it,
  // so interpolation and replay start from them.
  const culture = new Float32Array(peoples.length * CULTURE_TRAITS.length);
  culture.set(s.peopleCulture);
  for (let p = s.peopleCulture.length / CULTURE_TRAITS.length; p < peoples.length; p++) {
    CULTURE_TRAITS.forEach(
      (t, i) => (culture[p * CULTURE_TRAITS.length + i] = peoples[p]!.culture[t]),
    );
  }
  const names = new Int32Array(counts.settlements);
  names.set(s.settlementName);
  for (let i = s.settlementName.length; i < counts.settlements; i++) {
    names[i] = history.settlements[i]!.nameId;
  }
  return {
    year: s.year,
    provincePopulation: s.provincePopulation,
    provincePeople: s.provincePeople,
    provinceOwner: s.provinceOwner,
    settlementPopulation: grow(s.settlementPopulation, counts.settlements, 0),
    settlementAlive: grow(s.settlementAlive, counts.settlements, 0),
    settlementRole: grow(s.settlementRole, counts.settlements, 0),
    realmAlive: grow(s.realmAlive, counts.realms, 0),
    realmCapital: grow(s.realmCapital, counts.realms, -1),
    realmGovernment: grow(s.realmGovernment, counts.realms, 0),
    warActive: grow(s.warActive, counts.wars, 0),
    peopleAlive: grow(s.peopleAlive, counts.peoples, 0),
    realmRuler: grow(s.realmRuler, counts.realms, -1),
    realmRegent: grow(s.realmRegent, counts.realms, -1),
    realmLaw: grow(s.realmLaw, counts.realms, 0),
    realmWealth: grow(s.realmWealth, counts.realms, 0),
    routeActive: grow(s.routeActive, counts.routes, 0),
    realmOverlord: grow(s.realmOverlord, counts.realms, -1),
    treatyActive: grow(s.treatyActive, counts.treaties, 0),
    provinceReligion: s.provinceReligion,
    realmReligion: grow(s.realmReligion, counts.realms, -1),
    epidemicActive: grow(s.epidemicActive, counts.epidemics, 0),
    peopleCulture: culture,
    settlementName: names,
    realmInnovations: grow(s.realmInnovations, counts.realms, 0),
    landmarkState: grow(s.landmarkState, counts.landmarks, 0),
  };
}

/**
 * Runs the year loop and returns the history. Founding has already happened: the year-0
 * snapshot is taken first, before any system. Then for each year 1..`historyYears` every
 * system whose `every` divides the year runs in list order, and a snapshot follows the last
 * system of every 50th year and of the final year. Nothing runs at year 0. `onYear` is called
 * after each year's snapshot, from year 1. When the run is over every snapshot's entity arrays
 * are padded to the final entity counts (0, or -1 for a capital, a ruler, a regent, an overlord or
 * a religion).
 */
export function simulateHistory(
  ctx: SimContext,
  systems: readonly HistorySystem[],
  onYear?: (year: number) => void,
): History {
  const years = ctx.world.settings.historyYears;
  for (const system of systems) {
    if (!Number.isInteger(system.every) || system.every < 1) {
      throw new RangeError(`simulateHistory: system ${system.name} has every = ${system.every}`);
    }
  }

  const raw: Snapshot[] = [takeSnapshot(ctx.state, 0)];
  for (let year = 1; year <= years; year++) {
    for (const system of systems) {
      if (year % system.every === 0) system.step(ctx, year);
    }
    if (year % SNAPSHOT_INTERVAL === 0 || year === years) raw.push(takeSnapshot(ctx.state, year));
    if (onYear !== undefined) onYear(year);
  }

  const h = ctx.society.history;
  const counts = {
    settlements: h.settlements.length,
    realms: h.realms.length,
    wars: h.wars.length,
    peoples: ctx.society.peoples.length,
    routes: h.routes.length,
    treaties: h.treaties.length,
    epidemics: h.epidemics.length,
    landmarks: h.landmarks.length,
  };
  const sizes: [string, number, number][] = [
    ["settlement", ctx.state.settlementAlive.length, counts.settlements],
    ["realm", ctx.state.realmAlive.length, counts.realms],
    ["ruled realm", ctx.state.realmRuler.length, counts.realms],
    ["war", ctx.state.warActive.length, counts.wars],
    ["people", ctx.state.peopleAlive.length, counts.peoples],
    ["wealthy realm", ctx.state.realmWealth.length, counts.realms],
    ["route", ctx.state.routeActive.length, counts.routes],
    ["vassal realm", ctx.state.realmOverlord.length, counts.realms],
    ["treatie", ctx.state.treatyActive.length, counts.treaties],
    ["faithful realm", ctx.state.realmReligion.length, counts.realms],
    ["epidemic", ctx.state.epidemicActive.length, counts.epidemics],
    ["named settlement", ctx.state.settlementName.length, counts.settlements],
    ["cultured people", ctx.state.peopleCulture.length / CULTURE_TRAITS.length, counts.peoples],
    ["learned realm", ctx.state.realmInnovations.length, counts.realms],
    ["landmark", ctx.state.landmarkState.length, counts.landmarks],
  ];
  for (const [what, inState, inList] of sizes) {
    if (inState > inList) {
      throw new Error(`simulateHistory: state has ${inState} ${what}s but only ${inList} exist`);
    }
  }

  return {
    years,
    events: ctx.log.events.finish(),
    snapshots: raw.map((s) => padSnapshot(s, counts, h, ctx.society.peoples)),
    settlements: h.settlements,
    realms: h.realms,
    wars: h.wars,
    characters: new PackedList(pack(h.characters)),
    reigns: h.reigns,
    dynasties: h.dynasties,
    marriages: h.marriages,
    routes: h.routes,
    treaties: h.treaties,
    religions: h.religions,
    epidemics: h.epidemics,
    innovations: h.innovations,
    landmarks: h.landmarks,
    books: h.books,
    treasures: h.treasures,
    sources: h.sources,
    crafts: h.crafts,
    roads: h.roads,
  };
}

/**
 * The society of a world before anyone is founded: no languages, peoples or history entities,
 * the book's records as the names, and every feature name -1 (sized to its feature count).
 */
export function createSociety(
  world: Pick<World, "settings" | "geography" | "provinces">,
  book: NameBook,
): SocietyInMaking {
  const g = world.geography;
  const unnamed = (n: number): Int32Array => new Int32Array(n).fill(-1);
  return {
    languages: [],
    peoples: [],
    names: book.records,
    features: {
      landmass: unnamed(g.landmasses.length),
      waterBody: unnamed(g.waterBodies.length),
      river: unnamed(g.hydrology.rivers.length),
      lake: unnamed(g.hydrology.lakes.length),
      province: unnamed(world.provinces.provinces.length),
      range: unnamed(findRanges(world).start.length - 1),
      volcano: unnamed(g.volcanoes.length),
    },
    history: {
      years: world.settings.historyYears,
      events: new GrowingEvents(),
      snapshots: [],
      settlements: [],
      realms: [],
      wars: [],
      characters: new ObjectList(),
      reigns: [],
      dynasties: [],
      marriages: [],
      routes: [],
      treaties: [],
      religions: [],
      epidemics: [],
      innovations: INNOVATIONS.map((_, innovation) => ({
        innovation,
        year: -1,
        realm: -1,
        province: -1,
        out: -1,
      })),
      landmarks: [],
      books: [],
      treasures: [],
      sources: [],
      crafts: [],
      roads: [],
    },
  };
}
