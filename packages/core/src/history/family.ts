import { armsKey } from "./heraldry";
import type { SimContext, SimState } from "./simulate";
import type { Character, CharacterRole } from "./types";

/**
 * What the characters system keeps between years beside the records: who is married, who are
 * whose children, who rules, and the living members of each dynasty. One per run, keyed by the
 * run's state; built from the records the first time it is asked for, so a test can set up
 * characters by hand.
 */
export interface Family {
  /** The characters who die in each year still to come, in the order they were created. */
  deaths: Map<number, number[]>;
  /** Per character, the spouse (-1 for none; a dead spouse leaves the other free to marry). */
  spouse: number[];
  /** Per character, the children, by birth. */
  children: number[][];
  /** Per people, the name ids of its given names. */
  pools: Map<number, { male: number[]; female: number[] }>;
  /** Per realm, its open reign, -1 for none. */
  reignOf: number[];
  /** Per realm, the ruler before the present one, for choosing a regent (-1 for none). */
  lateRuler: number[];
  /** Per realm, the succession event that began the present regency. */
  regencyEvent: number[];
  /** Per character ruling now, the realm. */
  rules: Map<number, number>;
  /** Rulers whose realm fell, while they live. */
  exRulers: number[];
  /** Per dynasty, its living members. */
  members: Map<number, Set<number>>;
  /** The `armsKey` of every dynasty's arms. */
  armsTaken: Set<string>;
}

const families = new WeakMap<SimState, Family>();

/** The run's family store, indexing the characters already recorded the first time. */
export function familyOf(ctx: SimContext): Family {
  let fam = families.get(ctx.state);
  if (fam !== undefined) return fam;
  fam = {
    deaths: new Map(),
    spouse: [],
    children: [],
    pools: new Map(),
    reignOf: [],
    lateRuler: [],
    regencyEvent: [],
    rules: new Map(),
    exRulers: [],
    members: new Map(),
    armsTaken: new Set(),
  };
  const history = ctx.society.history;
  for (let i = 0; i < history.characters.length; i++) {
    fam.spouse.push(-1);
    fam.children.push([]);
  }
  for (const d of history.dynasties) fam.armsTaken.add(armsKey(d.arms));
  for (const c of history.characters) {
    for (const parent of [c.father, c.mother]) if (parent >= 0) fam.children[parent]!.push(c.id);
    if (c.died < 0 && c.dynasty >= 0) joinDynasty(fam, c.id, c.dynasty);
  }
  for (let realm = 0; realm < ctx.state.realmRuler.length; realm++) {
    const ruler = ctx.state.realmRuler[realm]!;
    if (ruler >= 0) fam.rules.set(ruler, realm);
  }
  families.set(ctx.state, fam);
  return fam;
}

export const alive = (c: Character): boolean => c.died < 0;

export function addRole(c: Character, role: CharacterRole): void {
  if (!c.roles.includes(role)) c.roles.push(role);
}

export function joinDynasty(fam: Family, id: number, dynasty: number): void {
  let set = fam.members.get(dynasty);
  if (set === undefined) {
    set = new Set();
    fam.members.set(dynasty, set);
  }
  set.add(id);
}

/** Takes `id` out of the living members of `dynasty`; true when none is left. */
export function leaveDynasty(fam: Family, id: number, dynasty: number): boolean {
  const set = fam.members.get(dynasty);
  if (set === undefined) return false;
  set.delete(id);
  return set.size === 0;
}

/** The living members of `dynasty`, ascending. */
export function membersOf(fam: Family, dynasty: number): number[] {
  return [...(fam.members.get(dynasty) ?? [])].sort((a, b) => a - b);
}

/** The living spouse of `id`, -1 for none. */
export function spouseOf(ctx: SimContext, fam: Family, id: number): number {
  const s = fam.spouse[id] ?? -1;
  return s >= 0 && alive(ctx.society.history.characters[s]!) ? s : -1;
}

/** The children of `id`, eldest first. */
export function childrenOf(ctx: SimContext, fam: Family, id: number): number[] {
  const chars = ctx.society.history.characters;
  return [...(fam.children[id] ?? [])].sort((a, b) => chars[a]!.born - chars[b]!.born || a - b);
}

/** The children of `id`'s father and mother other than `id`, ascending. */
export function siblingsOf(ctx: SimContext, fam: Family, id: number): number[] {
  const c = ctx.society.history.characters[id]!;
  const out = new Set<number>();
  for (const parent of [c.father, c.mother]) {
    if (parent >= 0) for (const s of fam.children[parent]!) if (s !== id) out.add(s);
  }
  return [...out].sort((a, b) => a - b);
}

/**
 * The event fields every event of `realm`'s rulers and houses shares: it happens at the capital,
 * and its only participant is the realm (the characters and houses are its subjects).
 */
export function realmEvent(ctx: SimContext, realm: number, year: number) {
  const seat = seatOf(ctx, realm);
  return {
    year,
    province: seat.province,
    cell: seat.cell,
    realms: [realm],
    peoples: [],
    settlements: [],
    wars: [],
    provinces: [],
    notable: false,
  };
}

/** The province, cell and id of `realm`'s capital (-1 each when it has none). */
export function seatOf(
  ctx: SimContext,
  realm: number,
): { province: number; cell: number; id: number } {
  const s = ctx.society.history.settlements[ctx.state.realmCapital[realm] ?? -1];
  return s === undefined
    ? { province: -1, cell: -1, id: -1 }
    : { province: s.province, cell: s.cell, id: s.id };
}
