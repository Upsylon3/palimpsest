import { conceptsOf } from "../language/concepts";
import { coinName } from "../language/names";
import type { Prng } from "../rng/prng";
import type { HistorySystem, SimContext, SimState } from "./simulate";
import { drawTraits } from "./traits";
import {
  ADULT_AGE,
  ageAt,
  type Cause,
  type Character,
  type CharacterRole,
  type Effect,
  type Reign,
  type Subject,
} from "./types";

type Sex = Character["sex"];

/** Annual death chance by age: each band is [last age, chance], the last one open-ended. */
export const MORTALITY: readonly (readonly [number, number])[] = [
  [0, 0.15],
  [4, 0.03],
  [15, 0.008],
  [39, 0.012],
  [54, 0.025],
  [64, 0.05],
  [74, 0.1],
  [Number.MAX_SAFE_INTEGER, 0.22],
];
/** What men aged 16 to 39 add to the band's chance (war, feud, the road). */
export const MALE_RISK = { extra: 0.004, from: 16, to: 39 } as const;
/** Nobody lives past this age. */
export const MAX_AGE = 100;

/** The chance that someone of `age` and `sex` dies within the year. */
export function deathChance(age: number, sex: Sex): number {
  let p = MORTALITY[MORTALITY.length - 1]![1];
  for (const [last, chance] of MORTALITY) {
    if (age <= last) {
      p = chance;
      break;
    }
  }
  return sex === "male" && age >= MALE_RISK.from && age <= MALE_RISK.to ? p + MALE_RISK.extra : p;
}

/** The age at which someone alive at `fromAge` dies, drawing `deathChance` once a year. */
export function ageAtDeath(rng: Prng, sex: Sex, fromAge: number): number {
  for (let age = Math.max(0, fromAge); age < MAX_AGE; age++) {
    if (rng.chance(deathChance(age, sex))) return age;
  }
  return MAX_AGE;
}

/** A married couple's yearly chance of a child, by the mother's age. */
export const BIRTH = {
  minAge: 16,
  youngUntil: 35,
  youngChance: 0.25,
  maxAge: 45,
  olderChance: 0.12,
  maxChildren: 10,
  sonChance: 0.5,
} as const;

/**
 * Who marries, until the marriage market of royal houses: each year an unmarried adult of the
 * simulated circle under `maxAge` marries with `chance` a new spouse of their people, aged
 * within `ageGap` years (and at least 16).
 */
export const MARRIAGE = { chance: 0.3, maxAge: 55, ageGap: 10 } as const;

/** A founding ruler's age, the consort's age against it, and the children they already have. */
export const FOUNDER = {
  minAge: 20,
  maxAge: 45,
  consortOlder: 2,
  consortYounger: 10,
  maxChildren: 3,
} as const;

/** The age of a regent who is no kin of the ruler. */
export const REGENT_AGE: readonly [number, number] = [25, 55];

/** Each people's given names: `poolSize` for each sex, and the chance a child takes a kin's name. */
export const GIVEN = { poolSize: 24, kinChance: 0.4, singleChance: 0.5 } as const;

const GIVEN_NOUNS = conceptsOf("noun", ["animal", "plant"]);
const GIVEN_ADJECTIVES = conceptsOf("adjective", ["quality", "colour"]);
const GIVEN_SINGLES = [...GIVEN_ADJECTIVES, ...GIVEN_NOUNS];

/** What the characters system keeps between years, beside the records. */
interface Work {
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
}

const works = new WeakMap<SimState, Work>();

function workOf(ctx: SimContext): Work {
  let work = works.get(ctx.state);
  if (work === undefined) {
    work = {
      deaths: new Map(),
      spouse: [],
      children: [],
      pools: new Map(),
      reignOf: [],
      lateRuler: [],
      regencyEvent: [],
      rules: new Map(),
      exRulers: [],
    };
    works.set(ctx.state, work);
  }
  return work;
}

const rngOf = (ctx: SimContext): Prng => ctx.rng("characters");

const alive = (c: Character): boolean => c.died < 0;

function addRole(c: Character, role: CharacterRole): void {
  if (!c.roles.includes(role)) c.roles.push(role);
}

/** Three alternative concept tuples for a given name, none of them used by the pool yet. */
function givenTuples(rng: Prng, used: ReadonlySet<string>): string[][] {
  const out: string[][] = [];
  for (let guard = 0; out.length < 3 && guard < 200; guard++) {
    const tuple = rng.chance(GIVEN.singleChance)
      ? [rng.pick(GIVEN_SINGLES).id]
      : [rng.pick(GIVEN_ADJECTIVES).id, rng.pick(GIVEN_NOUNS).id];
    const key = tuple.join(" ");
    if (!used.has(key) && !out.some((t) => t.join(" ") === key)) out.push(tuple);
  }
  return out;
}

/**
 * The given names of `people`, coined in its language the first time they are needed: 24 for men
 * and 24 for women, each from a quality, colour, animal or plant concept (or an adjective and a
 * noun), no two from the same concepts.
 */
function poolOf(ctx: SimContext, work: Work, people: number, year: number) {
  let pool = work.pools.get(people);
  if (pool !== undefined) return pool;
  const rng = rngOf(ctx);
  const p = ctx.society.peoples[people]!;
  const lang = ctx.society.languages[p.languageId]!;
  const used = new Set<string>();
  const coin = (): number => {
    const record = coinName(ctx.book, lang, "given", givenTuples(rng, used), year, people, rng);
    used.add(record.concepts.join(" "));
    return record.id;
  };
  const male = Array.from({ length: GIVEN.poolSize }, coin);
  const female = Array.from({ length: GIVEN.poolSize }, coin);
  pool = { male, female };
  work.pools.set(people, pool);
  return pool;
}

/** The given names of a child's same-sex parent and grandparents, as far as they are known. */
function kinNames(ctx: SimContext, sex: Sex, father: number, mother: number): number[] {
  const chars = ctx.society.history.characters;
  const out: number[] = [];
  const add = (id: number): void => {
    const c = chars[id];
    if (c !== undefined && c.sex === sex) out.push(c.nameId);
  };
  for (const parent of [father, mother]) {
    add(parent);
    const c = chars[parent];
    if (c !== undefined) {
      add(c.father);
      add(c.mother);
    }
  }
  return out;
}

/** A given name for someone of `people`: with chance 0.4 a kin's, else one of the pool's. */
function nameFor(
  ctx: SimContext,
  work: Work,
  sex: Sex,
  people: number,
  father: number,
  mother: number,
  year: number,
): number {
  const rng = rngOf(ctx);
  if (rng.chance(GIVEN.kinChance)) {
    const kin = kinNames(ctx, sex, father, mother);
    if (kin.length > 0) return rng.pick(kin);
  }
  const pool = poolOf(ctx, work, people, year);
  return rng.pick(sex === "male" ? pool.male : pool.female);
}

/**
 * Creates a character in `year` and draws when they die: a child born this year from age 0 (one
 * who dies in the first year is dead at once), anyone older from the next year on, since they
 * are alive now.
 */
function addCharacter(
  ctx: SimContext,
  work: Work,
  year: number,
  fields: Omit<Character, "id" | "died" | "nameId" | "traits">,
): Character {
  const rng = rngOf(ctx);
  const chars = ctx.society.history.characters;
  const parents = [fields.father, fields.mother]
    .map((id) => chars[id]?.traits)
    .filter((t) => t !== undefined);
  const c: Character = {
    id: chars.length,
    nameId: nameFor(ctx, work, fields.sex, fields.people, fields.father, fields.mother, year),
    sex: fields.sex,
    born: fields.born,
    died: -1,
    father: fields.father,
    mother: fields.mother,
    dynasty: fields.dynasty,
    people: fields.people,
    birthProvince: fields.birthProvince,
    traits: drawTraits(rng, parents),
    roles: fields.roles,
  };
  chars.push(c);
  work.spouse.push(-1);
  work.children.push([]);
  for (const parent of [c.father, c.mother]) if (parent >= 0) work.children[parent]!.push(c.id);

  const age = ageAt(c, year);
  const dies = c.born + ageAtDeath(rng, c.sex, age === 0 ? 0 : age + 1);
  if (dies <= year) c.died = year;
  else if (dies <= ctx.world.settings.historyYears) {
    const list = work.deaths.get(dies);
    if (list === undefined) work.deaths.set(dies, [c.id]);
    else list.push(c.id);
  }
  return c;
}

function marry(work: Work, a: number, b: number): void {
  work.spouse[a] = b;
  work.spouse[b] = a;
}

/** The living spouse of `id`, -1 for none. */
function spouseOf(ctx: SimContext, work: Work, id: number): number {
  const s = work.spouse[id] ?? -1;
  return s >= 0 && alive(ctx.society.history.characters[s]!) ? s : -1;
}

/** The children of `id`'s father and mother other than `id`, by birth. */
function siblingsOf(ctx: SimContext, work: Work, id: number): number[] {
  const c = ctx.society.history.characters[id]!;
  const out = new Set<number>();
  for (const parent of [c.father, c.mother]) {
    if (parent >= 0) for (const s of work.children[parent]!) if (s !== id) out.add(s);
  }
  return [...out].sort((a, b) => a - b);
}

/** The eldest of `ids` alive and ruling no realm, -1 for none; `adult` keeps only adults. */
function eldest(
  ctx: SimContext,
  work: Work,
  ids: readonly number[],
  year: number,
  adult = false,
): number {
  const chars = ctx.society.history.characters;
  let best = -1;
  for (const id of ids) {
    const c = chars[id]!;
    if (!alive(c) || work.rules.has(id)) continue;
    if (adult && ageAt(c, year) < ADULT_AGE) continue;
    if (best < 0 || c.born < chars[best]!.born) best = id;
  }
  return best;
}

/** The province and settlement of `realm`'s capital. */
function seatOf(ctx: SimContext, realm: number): { province: number; cell: number; id: number } {
  const s = ctx.society.history.settlements[ctx.state.realmCapital[realm] ?? -1];
  return s === undefined
    ? { province: -1, cell: -1, id: -1 }
    : { province: s.province, cell: s.cell, id: s.id };
}

/**
 * A ruler new to the history for `realm`: a man aged 20 to 45 of the realm's people, born in its
 * capital's province, with a consort and up to three children born before `year`.
 */
function newRuler(ctx: SimContext, work: Work, realm: number, year: number): number {
  const rng = rngOf(ctx);
  const people = ctx.society.history.realms[realm]!.people;
  const province = seatOf(ctx, realm).province;
  const base = { dynasty: -1, people, birthProvince: province, father: -1, mother: -1 };
  const age = rng.int(FOUNDER.minAge, FOUNDER.maxAge);
  const ruler = addCharacter(ctx, work, year, {
    ...base,
    sex: "male",
    born: year - age,
    roles: ["ruler"],
  });
  const consortAge = Math.max(
    ADULT_AGE,
    age + rng.int(-FOUNDER.consortYounger, FOUNDER.consortOlder),
  );
  const consort = addCharacter(ctx, work, year, {
    ...base,
    sex: "female",
    born: year - consortAge,
    roles: ["consort"],
  });
  marry(work, ruler.id, consort.id);

  const first = Math.max(ruler.born, consort.born) + BIRTH.minAge;
  const last = Math.min(year, consort.born + BIRTH.maxAge);
  const count = rng.int(0, FOUNDER.maxChildren);
  if (first <= last) {
    const years = new Set<number>();
    for (let i = 0; i < count; i++) years.add(rng.int(first, last));
    for (const born of [...years].sort((a, b) => a - b)) {
      addCharacter(ctx, work, year, {
        ...base,
        sex: rng.chance(BIRTH.sonChance) ? "male" : "female",
        born,
        father: ruler.id,
        mother: consort.id,
        roles: ["kin"],
      });
    }
  }
  return ruler.id;
}

/** Starts a reign of `ruler` over `realm` and seats them in the state. */
function openReign(
  ctx: SimContext,
  work: Work,
  realm: number,
  ruler: number,
  year: number,
  how: Reign["how"],
  regent: number,
): void {
  const reigns = ctx.society.history.reigns;
  const chars = ctx.society.history.characters;
  reigns.push({
    id: reigns.length,
    realm,
    ruler,
    start: year,
    end: -1,
    how,
    regent,
    regencyEnd: -1,
  });
  work.reignOf[realm] = reigns.length - 1;
  work.rules.set(ruler, realm);
  ctx.state.realmRuler[realm] = ruler;
  ctx.state.realmRegent[realm] = regent;
  addRole(chars[ruler]!, "ruler");
  const consort = spouseOf(ctx, work, ruler);
  if (consort >= 0) addRole(chars[consort]!, "consort");
  if (regent >= 0) addRole(chars[regent]!, "regent");
}

/** Ends `realm`'s open reign (and its regency) in `year`. */
function closeReign(ctx: SimContext, work: Work, realm: number, year: number): void {
  const reign = ctx.society.history.reigns[work.reignOf[realm] ?? -1];
  if (reign === undefined) return;
  reign.end = year;
  if (reign.regent >= 0 && reign.regencyEnd < 0) reign.regencyEnd = year;
  work.rules.delete(reign.ruler);
  work.reignOf[realm] = -1;
}

/**
 * Who governs for the minor `ruler` of `realm`: the mother when she is alive and adult, else the
 * eldest adult sibling of the ruler before (`late`), else a new regent of the realm's people.
 */
function chooseRegent(
  ctx: SimContext,
  work: Work,
  realm: number,
  ruler: number,
  late: number,
  year: number,
): number {
  const chars = ctx.society.history.characters;
  const mother = chars[chars[ruler]!.mother];
  if (
    mother !== undefined &&
    alive(mother) &&
    ageAt(mother, year) >= ADULT_AGE &&
    !work.rules.has(mother.id)
  ) {
    return mother.id;
  }
  if (late >= 0) {
    const sibling = eldest(
      ctx,
      work,
      siblingsOf(ctx, work, late).filter((s) => s !== ruler),
      year,
      true,
    );
    if (sibling >= 0) return sibling;
  }
  const rng = rngOf(ctx);
  const age = rng.int(REGENT_AGE[0], REGENT_AGE[1]);
  return addCharacter(ctx, work, year, {
    sex: rng.chance(BIRTH.sonChance) ? "male" : "female",
    born: year - age,
    father: -1,
    mother: -1,
    dynasty: -1,
    people: ctx.society.history.realms[realm]!.people,
    birthProvince: seatOf(ctx, realm).province,
    roles: ["regent"],
  }).id;
}

/**
 * Gives a newly founded `realm` its first ruler in `year` (`foundRealm` calls it before it logs
 * the founding): a founding ruler with a consort and children. Returns the effect and subject the
 * founding event carries.
 */
export function crownFounder(
  ctx: SimContext,
  realm: number,
  year: number,
): { effects: Effect[]; subjects: Subject[] } {
  const work = workOf(ctx);
  const ruler = newRuler(ctx, work, realm, year);
  work.lateRuler[realm] = -1;
  openReign(ctx, work, realm, ruler, year, "founding", -1);
  return {
    effects: [{ kind: "ruler", realm, character: ruler }],
    subjects: [{ kind: "character", id: ruler }],
  };
}

/**
 * Closes the reign of a realm that falls in `year` (`endRealm` calls it): its ruler, if alive,
 * becomes an ex-ruler. Returns the effects that clear its ruler and regent.
 */
export function endReign(ctx: SimContext, realm: number, year: number): Effect[] {
  const work = workOf(ctx);
  const ruler = ctx.state.realmRuler[realm] ?? -1;
  closeReign(ctx, work, realm, year);
  if (ruler >= 0 && alive(ctx.society.history.characters[ruler]!)) work.exRulers.push(ruler);
  ctx.state.realmRuler[realm] = -1;
  ctx.state.realmRegent[realm] = -1;
  return [
    { kind: "ruler", realm, character: -1 },
    { kind: "regent", realm, character: -1 },
  ];
}

/** Who decides for `realm` now: the regent during a regency, else the ruler (-1 for none). */
export function actorOf(state: SimState, realm: number): number {
  const regent = state.realmRegent[realm] ?? -1;
  return regent >= 0 ? regent : (state.realmRuler[realm] ?? -1);
}

/**
 * The event fields every succession and regency event of `realm` shares: it happens at the
 * capital, and its only participant is the realm (the characters are its subjects).
 */
function realmEvent(ctx: SimContext, realm: number, year: number) {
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

/**
 * The ruler of `realm` died in `year`: the eldest living child succeeds, then the eldest living
 * sibling, else a new ruler (cause `no-heir`). A minor gets a regent (cause `minor-ruler`).
 */
function succeed(ctx: SimContext, work: Work, realm: number, year: number): void {
  const chars = ctx.society.history.characters;
  const late = ctx.state.realmRuler[realm]!;
  const r = ctx.society.history.realms[realm]!;
  const seat = seatOf(ctx, realm);
  const condition = (code: "ruler-died" | "no-heir" | "minor-ruler", value: number): Cause => ({
    kind: "condition",
    code,
    province: seat.province,
    realm,
    people: r.people,
    value,
  });
  const causes: Cause[] = [condition("ruler-died", late)];
  closeReign(ctx, work, realm, year);

  let heir = eldest(ctx, work, work.children[late] ?? [], year);
  if (heir < 0) heir = eldest(ctx, work, siblingsOf(ctx, work, late), year);
  let how: Reign["how"] = "inheritance";
  if (heir < 0) {
    causes.push(condition("no-heir", late));
    heir = newRuler(ctx, work, realm, year);
    how = "election";
  }
  let regent = -1;
  const age = ageAt(chars[heir]!, year);
  if (age < ADULT_AGE) {
    regent = chooseRegent(ctx, work, realm, heir, late, year);
    causes.push(condition("minor-ruler", age));
  }
  work.lateRuler[realm] = late;
  openReign(ctx, work, realm, heir, year, how, regent);

  const subjects: Subject[] = [heir, late, ...(regent >= 0 ? [regent] : [])].map((id) => ({
    kind: "character",
    id,
  }));
  const event = ctx.log.add({
    ...realmEvent(ctx, realm, year),
    type: "succession",
    causes,
    effects: [
      { kind: "ruler", realm, character: heir },
      { kind: "regent", realm, character: regent },
    ],
    subjects,
  });
  if (regent >= 0) work.regencyEvent[realm] = event;
}

/** A regency of `realm` ends when the ruler comes of age, and passes on when the regent dies. */
function keepRegency(ctx: SimContext, work: Work, realm: number, year: number): void {
  const chars = ctx.society.history.characters;
  const ruler = ctx.state.realmRuler[realm]!;
  const regent = ctx.state.realmRegent[realm]!;
  const began = work.regencyEvent[realm]!;
  let next: number;
  if (ageAt(chars[ruler]!, year) >= ADULT_AGE) {
    next = -1;
    const reign = ctx.society.history.reigns[work.reignOf[realm]!]!;
    reign.regencyEnd = year;
  } else if (!alive(chars[regent]!)) {
    next = chooseRegent(ctx, work, realm, ruler, work.lateRuler[realm] ?? -1, year);
    addRole(chars[next]!, "regent");
  } else {
    return;
  }
  ctx.state.realmRegent[realm] = next;
  ctx.log.add({
    ...realmEvent(ctx, realm, year),
    type: "regency",
    causes: [{ kind: "event", event: began }],
    effects: [{ kind: "regent", realm, character: next }],
    subjects: [ruler, regent, ...(next >= 0 ? [next] : [])].map((id) => ({
      kind: "character",
      id,
    })),
  });
}

/**
 * The simulated circle, the only characters who marry and have children: each living ruler with
 * the consort, the children, the grandchildren and the siblings, and every ex-ruler with the
 * spouse. Each comes with the province the household lives in. Everyone else keeps only life
 * dates.
 */
function circleOf(ctx: SimContext, work: Work): { id: number; home: number }[] {
  const chars = ctx.society.history.characters;
  const out: { id: number; home: number }[] = [];
  const seen = new Set<number>();
  const add = (id: number, home: number): void => {
    if (id < 0 || seen.has(id) || !alive(chars[id]!)) return;
    seen.add(id);
    out.push({ id, home });
  };
  const state = ctx.state;
  for (let realm = 0; realm < state.realmAlive.length; realm++) {
    if (state.realmAlive[realm] !== 1) continue;
    const ruler = state.realmRuler[realm]!;
    if (ruler < 0) continue;
    const home = seatOf(ctx, realm).province;
    add(ruler, home);
    add(spouseOf(ctx, work, ruler), home);
    for (const child of work.children[ruler]!) {
      add(child, home);
      for (const grandchild of work.children[child]!) add(grandchild, home);
    }
    for (const sibling of siblingsOf(ctx, work, ruler)) add(sibling, home);
  }
  work.exRulers = work.exRulers.filter((id) => alive(chars[id]!));
  for (const ex of work.exRulers) {
    add(ex, chars[ex]!.birthProvince);
    add(spouseOf(ctx, work, ex), chars[ex]!.birthProvince);
  }
  return out;
}

/** Marriages and births in the circle for `year`. */
function households(ctx: SimContext, work: Work, year: number): void {
  const rng = rngOf(ctx);
  const chars = ctx.society.history.characters;
  const circle = circleOf(ctx, work);
  for (const { id, home } of circle) {
    const c = chars[id]!;
    const age = ageAt(c, year);
    if (age < ADULT_AGE || age >= MARRIAGE.maxAge || spouseOf(ctx, work, id) >= 0) continue;
    if (!rng.chance(MARRIAGE.chance)) continue;
    const spouseAge = Math.max(ADULT_AGE, age + rng.int(-MARRIAGE.ageGap, MARRIAGE.ageGap));
    const spouse = addCharacter(ctx, work, year, {
      sex: c.sex === "male" ? "female" : "male",
      born: year - spouseAge,
      father: -1,
      mother: -1,
      dynasty: -1,
      people: c.people,
      birthProvince: home,
      roles: [work.rules.has(id) ? "consort" : "kin"],
    });
    marry(work, id, spouse.id);
  }

  const mothers = new Set<number>();
  for (const { id, home } of circle) {
    const spouse = spouseOf(ctx, work, id);
    if (spouse < 0) continue;
    const wife = chars[id]!.sex === "female" ? id : spouse;
    const husband = wife === id ? spouse : id;
    if (mothers.has(wife)) continue;
    mothers.add(wife);
    const age = ageAt(chars[wife]!, year);
    if (age < BIRTH.minAge || age > BIRTH.maxAge) continue;
    const together = work.children[wife]!.filter((k) => chars[k]!.father === husband).length;
    if (together >= BIRTH.maxChildren) continue;
    if (!rng.chance(age <= BIRTH.youngUntil ? BIRTH.youngChance : BIRTH.olderChance)) continue;
    addCharacter(ctx, work, year, {
      sex: rng.chance(BIRTH.sonChance) ? "male" : "female",
      born: year,
      father: husband,
      mother: wife,
      dynasty: -1,
      people: chars[husband]!.people,
      birthProvince: home,
      roles: ["kin"],
    });
  }
}

/**
 * The characters system, every year after the realms: the year's deaths; then, realm by realm,
 * the succession of a ruler who died (`succession`) or the end or hand-over of a regency
 * (`regency`); then the marriages and births of the simulated circle. Founding rulers come with
 * their realm (`crownFounder`). Draws from the "characters" stream.
 */
export function createCharacterSystem(): HistorySystem {
  return {
    name: "characters",
    every: 1,
    step(ctx, year) {
      const work = workOf(ctx);
      const chars = ctx.society.history.characters;
      for (const id of work.deaths.get(year) ?? []) chars[id]!.died = year;
      work.deaths.delete(year);

      const state = ctx.state;
      for (let realm = 0; realm < state.realmAlive.length; realm++) {
        if (state.realmAlive[realm] !== 1) continue;
        const ruler = state.realmRuler[realm]!;
        if (ruler < 0) throw new Error(`characters: realm ${realm} has no ruler in year ${year}`);
        if (!alive(chars[ruler]!)) succeed(ctx, work, realm, year);
        else if (state.realmRegent[realm]! >= 0) keepRegency(ctx, work, realm, year);
      }
      households(ctx, work, year);
    },
  };
}
