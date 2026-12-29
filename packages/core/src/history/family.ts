import { armsKey } from "./heraldry";
import type { SimContext, SimState } from "./simulate";
import type { Cause, Character, CharacterRole, ReignEnd } from "./types";

/** What killed somebody whose death was no natural one: how their reign ends, and why. */
export interface Fate {
  out: ReignEnd;
  cause: Cause;
}

/** A ruler in the hands of another realm. */
export interface Captivity {
  ruler: number;
  /** The realm that holds them. */
  captor: number;
  since: number;
  /** The `ruler-captured` event. */
  event: number;
}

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
  /** Per character, their latest marriage, -1 for none. */
  marriageOf: number[];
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
  /** Per realm, the generals who have led its side in 3 battles or more (usurpation candidates). */
  veterans: Map<number, Set<number>>;
  /** What struck a character down this year, until they are buried and followed. */
  fates: Map<number, Fate>;
  /** Who laid down a crown: never chosen again, and out of the life of the house. */
  left: Set<number>;
  /** Per realm whose ruler is held by another, that captivity (`captivity.ts`). */
  captives: Map<number, Captivity>;
}

/** Whether `id` sits in another realm's prison: such a one leads, weds and inherits nothing. */
export function isHeld(fam: Family, id: number): boolean {
  if (fam.captives.size === 0) return false;
  for (const { ruler } of fam.captives.values()) if (ruler === id) return true;
  return false;
}

const families = new WeakMap<SimState, Family>();

/** The run's family store, indexing the characters already recorded the first time. */
export function familyOf(ctx: SimContext): Family {
  let fam = families.get(ctx.state);
  if (fam !== undefined) return fam;
  fam = {
    deaths: new Map(),
    spouse: [],
    marriageOf: [],
    children: [],
    pools: new Map(),
    reignOf: [],
    lateRuler: [],
    regencyEvent: [],
    rules: new Map(),
    exRulers: [],
    members: new Map(),
    armsTaken: new Set(),
    veterans: new Map(),
    fates: new Map(),
    left: new Set(),
    captives: new Map(),
  };
  const history = ctx.society.history;
  for (let i = 0; i < history.characters.length; i++) {
    fam.spouse.push(-1);
    fam.marriageOf.push(-1);
    fam.children.push([]);
  }
  for (const m of history.marriages) {
    fam.marriageOf[m.husband] = m.id;
    fam.marriageOf[m.wife] = m.id;
    if (m.ended < 0) {
      fam.spouse[m.husband] = m.wife;
      fam.spouse[m.wife] = m.husband;
    }
  }
  for (const d of history.dynasties) fam.armsTaken.add(armsKey(d.arms));
  for (const r of history.reigns) if (r.out === "abdication") fam.left.add(r.ruler);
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

/** Whether a regent can go on governing for somebody: alive, and with no throne of their own. */
export const canGovern = (fam: Family, c: Character): boolean => alive(c) && !fam.rules.has(c.id);

/** Whether two people are too close to marry: one is the other's child, or they share a parent. */
export const closeKin = (a: Character, b: Character): boolean =>
  [a.father, a.mother].includes(b.id) ||
  [b.father, b.mother].includes(a.id) ||
  (a.father >= 0 && a.father === b.father) ||
  (a.mother >= 0 && a.mother === b.mother);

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

/** Room in the family store for a character just added to the records. */
export function addToFamily(fam: Family, c: Character): void {
  fam.spouse.push(-1);
  fam.marriageOf.push(-1);
  fam.children.push([]);
  for (const parent of [c.father, c.mother]) if (parent >= 0) fam.children[parent]!.push(c.id);
}

/** Marries `a` and `b` in `year`, recording the `Marriage`; returns its id. */
export function marry(ctx: SimContext, fam: Family, a: number, b: number, year: number): number {
  const chars = ctx.society.history.characters;
  const marriages = ctx.society.history.marriages;
  const [husband, wife] = chars.get(a)!.sex === "male" ? [a, b] : [b, a];
  const id = marriages.length;
  marriages.push({ id, husband, wife, year, ended: -1, treaty: -1 });
  fam.spouse[a] = b;
  fam.spouse[b] = a;
  fam.marriageOf[a] = id;
  fam.marriageOf[b] = id;
  return id;
}

/** `id` died in `year`: their open marriage ends. */
export function widow(ctx: SimContext, fam: Family, id: number, year: number): void {
  const m = ctx.society.history.marriages[fam.marriageOf[id] ?? -1];
  if (m !== undefined && m.ended < 0) m.ended = year;
}

/** Whether `id` has been married and is no longer (the spouse died). */
export const widowed = (ctx: SimContext, fam: Family, id: number): boolean =>
  (fam.marriageOf[id] ?? -1) >= 0 && spouseOf(ctx, fam, id) < 0;

/** The living spouse of `id`, -1 for none. */
export function spouseOf(ctx: SimContext, fam: Family, id: number): number {
  const s = fam.spouse[id] ?? -1;
  return s >= 0 && alive(ctx.society.history.characters.get(s)!) ? s : -1;
}

/** The children of `id`, eldest first. */
export function childrenOf(ctx: SimContext, fam: Family, id: number): number[] {
  const chars = ctx.society.history.characters;
  return [...(fam.children[id] ?? [])].sort(
    (a, b) => chars.get(a)!.born - chars.get(b)!.born || a - b,
  );
}

/** The children of `id`'s father and mother other than `id`, ascending. */
export function siblingsOf(ctx: SimContext, fam: Family, id: number): number[] {
  const c = ctx.society.history.characters.get(id)!;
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

/**
 * The simulated circle, the only characters who marry and have children: each living ruler with
 * the consort, the children, the grandchildren and the siblings, every ex-ruler with the spouse,
 * and the founder of each cadet branch that lasts, while alive. The chosen head of a league or a
 * temple state, who has no house, is not among them. Each comes with the province the
 * household lives in. Everyone else keeps only life dates, and so does whoever laid down a crown.
 */
export function circleOf(ctx: SimContext, fam: Family): { id: number; home: number }[] {
  const chars = ctx.society.history.characters;
  const out: { id: number; home: number }[] = [];
  const seen = new Set<number>();
  const add = (id: number, home: number): void => {
    if (id < 0 || seen.has(id) || fam.left.has(id) || !alive(chars.get(id)!)) return;
    seen.add(id);
    out.push({ id, home });
  };
  const state = ctx.state;
  for (let realm = 0; realm < state.realmAlive.length; realm++) {
    if (state.realmAlive[realm] !== 1) continue;
    const ruler = state.realmRuler[realm]!;
    // The head of a league or a temple state has no house to carry on.
    if (ruler < 0 || chars.get(ruler)!.dynasty < 0) continue;
    const home = seatOf(ctx, realm).province;
    // A prisoner lives where the captor does, and dies of the plagues there.
    const held = fam.captives.get(realm);
    add(ruler, held === undefined ? home : seatOf(ctx, held.captor).province);
    add(spouseOf(ctx, fam, ruler), home);
    for (const child of fam.children[ruler]!) {
      add(child, home);
      for (const grandchild of fam.children[child]!) add(grandchild, home);
    }
    for (const sibling of siblingsOf(ctx, fam, ruler)) add(sibling, home);
  }
  fam.exRulers = fam.exRulers.filter((id) => alive(chars.get(id)!));
  for (const ex of fam.exRulers) {
    add(ex, chars.get(ex)!.birthProvince);
    add(spouseOf(ctx, fam, ex), chars.get(ex)!.birthProvince);
  }
  for (const d of ctx.society.history.dynasties) {
    if (d.parent < 0 || d.extinct >= 0) continue;
    const head = chars.get(d.founder)!;
    add(head.id, head.birthProvince);
    add(spouseOf(ctx, fam, head.id), head.birthProvince);
  }
  return out;
}
