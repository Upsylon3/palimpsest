import {
  GOODS,
  type EntityKind,
  type EntityRef,
  type World,
  type YearState,
} from "@palimpsest/core";
import { createYearStates, type YearStates } from "../../../state/year-state.js";
import { STATUS_LABEL, type Fact } from "./common.js";

/** Whether the world has a record for the entity: a page for an id that has none says so. */
export function recordExists(world: World, ref: EntityRef): boolean {
  const h = world.society.history;
  const g = world.geography;
  switch (ref.kind) {
    case "world":
      return true;
    case "realm":
      return h.realms[ref.id] !== undefined;
    case "settlement":
      return h.settlements[ref.id] !== undefined;
    case "people":
      return world.society.peoples[ref.id] !== undefined;
    case "language":
      return world.society.languages[ref.id] !== undefined;
    case "war":
      return h.wars[ref.id] !== undefined;
    case "event":
      return h.events.get(ref.id) !== undefined;
    case "province":
      return world.provinces.provinces[ref.id] !== undefined;
    case "landmass":
      return g.landmasses[ref.id] !== undefined;
    case "water":
      return g.waterBodies[ref.id] !== undefined;
    case "lake":
      return g.hydrology.lakes.some((l) => l.id === ref.id);
    case "river":
      return g.hydrology.rivers.some((r) => r.id === ref.id);
    case "range":
      return world.society.features.range[ref.id] !== undefined;
    case "volcano":
      return g.volcanoes[ref.id] !== undefined;
    case "character":
      return h.characters.get(ref.id) !== undefined;
    case "dynasty":
      return h.dynasties[ref.id] !== undefined;
    case "religion":
      return h.religions[ref.id] !== undefined;
    case "landmark":
      return h.landmarks[ref.id] !== undefined;
    case "route":
      return h.routes[ref.id] !== undefined;
    case "road":
      return h.roads[ref.id] !== undefined;
    case "good":
      return ref.id < GOODS.length;
    case "epidemic":
      return h.epidemics[ref.id] !== undefined;
    case "innovation":
      return (h.innovations[ref.id]?.year ?? -1) >= 0;
    case "book":
      return h.books[ref.id] !== undefined;
    case "treasure":
      return h.treasures[ref.id] !== undefined;
  }
}

/** The states of the last years of ended entities, kept per world so a page does not replay the log each time. */
const pastStates = new WeakMap<World, YearStates>();

export function stateOf(world: World, year: number): YearState {
  let at = pastStates.get(world);
  if (at === undefined) pastStates.set(world, (at = createYearStates(world)));
  return at(year);
}

/**
 * The span of an entity's life: the year it was founded, born, begun, opened or first appeared,
 * and the year it ended, died out, closed or fell into ruin (-1 while it lasts); null for an
 * entity with no life span (a feature, the world, an event) or no record. An innovation that never
 * appeared has none either.
 */
function spanOf(world: World, ref: EntityRef): [number, number] | null {
  const h = world.society.history;
  switch (ref.kind) {
    case "realm": {
      const r = h.realms[ref.id];
      return r === undefined ? null : [r.founded, r.ended];
    }
    case "settlement": {
      const s = h.settlements[ref.id];
      return s === undefined ? null : [s.founded, s.abandoned];
    }
    case "people": {
      const p = world.society.peoples[ref.id];
      return p === undefined ? null : [p.founded, p.ended];
    }
    case "language": {
      const l = world.society.languages[ref.id];
      return l === undefined ? null : [l.born, -1];
    }
    case "war": {
      const w = h.wars[ref.id];
      return w === undefined ? null : [w.started, w.ended];
    }
    case "character": {
      const c = h.characters.get(ref.id);
      return c === undefined ? null : [c.born, c.died];
    }
    case "dynasty": {
      const d = h.dynasties[ref.id];
      return d === undefined ? null : [d.founded, d.extinct];
    }
    case "religion": {
      const r = h.religions[ref.id];
      return r === undefined ? null : [r.founded, r.ended];
    }
    case "landmark": {
      const l = h.landmarks[ref.id];
      return l === undefined ? null : [l.begun, l.ruined];
    }
    case "road": {
      const r = h.roads[ref.id];
      return r === undefined ? null : [r.begun, r.ended];
    }
    case "route": {
      const r = h.routes[ref.id];
      return r === undefined ? null : [r.opened, r.closed];
    }
    case "epidemic": {
      const e = h.epidemics[ref.id];
      return e === undefined ? null : [e.began, e.ended];
    }
    case "innovation": {
      const x = h.innovations[ref.id];
      return x === undefined || x.year < 0 ? null : [x.year, -1];
    }
    case "book": {
      const b = h.books[ref.id];
      return b === undefined ? null : [b.year, h.events.get(b.lost)?.year ?? -1];
    }
    case "treasure": {
      const t = h.treasures[ref.id];
      return t === undefined ? null : [t.made, h.events.get(t.ended)?.year ?? -1];
    }
    default:
      return null;
  }
}

/** The kinds that have a life span when they have a record. */
const LIVED: ReadonlySet<EntityKind> = new Set([
  "realm",
  "settlement",
  "people",
  "language",
  "war",
  "character",
  "dynasty",
  "religion",
  "landmark",
  "route",
  "road",
  "epidemic",
  "innovation",
  "book",
  "treasure",
]);

/** Whether an entity has been founded, born or begun by `year`: only those can be linked to in a fact. */
export function existsAt(world: World, ref: EntityRef, year: number): boolean {
  if (ref.kind === "event") return world.society.history.events.get(ref.id) !== undefined;
  const span = spanOf(world, ref);
  if (span !== null) return span[0] <= year;
  // A feature, a province or the world always exists; a kind with a life span but no span (no
  // record, or an innovation that never appeared) never does.
  return !LIVED.has(ref.kind);
}

export type Life =
  | { phase: "timeless" }
  | { phase: "unborn"; from: number }
  | { phase: "alive"; from: number }
  | { phase: "ended"; from: number; at: number };

/** Where `year` falls in the life of an entity: before it, in it, after it, or it has none. */
export function lifeOf(world: World, ref: EntityRef, year: number): Life {
  const span = spanOf(world, ref);
  if (span === null) return { phase: "timeless" };
  const [from, end] = span;
  if (year < from) return { phase: "unborn", from };
  if (end >= 0 && end <= year) return { phase: "ended", from, at: end };
  return { phase: "alive", from };
}

/** What a status says before an entity's life, by kind ("Not yet founded — founded in Year N"). */
const NOT_YET: Partial<Record<EntityKind, (from: number) => string>> = {
  war: (y) => `Not yet begun — begins in Year ${y}`,
  character: (y) => `Not yet born — born in Year ${y}`,
  landmark: (y) => `Not yet begun — begun in Year ${y}`,
  route: (y) => `Not yet opened — opens in Year ${y}`,
  road: (y) => `Not yet travelled — gets its name in Year ${y}`,
  epidemic: (y) => `Not yet broken out — breaks out in Year ${y}`,
  innovation: (y) => `Not yet known — first appears in Year ${y}`,
  book: (y) => `Not yet written — written in Year ${y}`,
  treasure: (y) => `Not yet known — first told of in Year ${y}`,
};

/** What a status says after an entity's life, by kind ("Ended in Year N"). */
const NO_LONGER: Partial<Record<EntityKind, (at: number) => string>> = {
  settlement: (y) => `Abandoned in Year ${y}`,
  character: (y) => `Died in Year ${y}`,
  dynasty: (y) => `Died out in Year ${y}`,
  landmark: (y) => `In ruins since Year ${y}`,
  route: (y) => `Closed in Year ${y}`,
  road: (y) => `Silent since Year ${y}`,
  book: (y) => `Lost since Year ${y}`,
  treasure: (y) => `Destroyed in Year ${y}`,
};

export function statusFact(ref: EntityRef, life: Life): Fact | null {
  if (life.phase === "unborn") {
    const say = NOT_YET[ref.kind] ?? ((y: number) => `Not yet founded — founded in Year ${y}`);
    return { label: STATUS_LABEL, value: [say(life.from)] };
  }
  if (life.phase === "ended") {
    const say = NO_LONGER[ref.kind] ?? ((y: number) => `Ended in Year ${y}`);
    return { label: STATUS_LABEL, value: [say(life.at)] };
  }
  return null;
}
