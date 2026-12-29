import { Biome } from "../biomes/biomes";
import { conceptsOf } from "../language/concepts";
import { coinName } from "../language/names";
import type { Prng } from "../rng/prng";
import {
  PARTITION_PROVINCES_PER_SON,
  USURP,
  announceDynasty,
  canUsurp,
  createDynasty,
  endDynasty,
  heirOf,
  kinOf,
  nearestRelative,
  partitionShares,
  rngOfDynasties,
  usurpChance,
  womenMayRule,
  type UsurpFactors,
} from "./dynasties";
import {
  addRole,
  addToFamily,
  alive,
  canGovern,
  circleOf,
  familyOf,
  isHeld,
  joinDynasty,
  leaveDynasty,
  marry,
  realmEvent,
  seatOf,
  siblingsOf,
  spouseOf,
  widow,
  type Family,
  type Fate,
} from "./family";
import { freeRuler, yearInPrison } from "./captivity";
import { habitsOf } from "./habits";
import { HORDE_RULES, leaderTrait } from "./hordes";
import { riverOfCell } from "./landmarks";
import { setOwner } from "./owned";
import {
  changeGovernment,
  endRealm,
  foundRealm,
  largestLiving,
  ownedProvinces,
  realmWork,
} from "./realms";
import { freeVassal, logSworn, swear, vassalsOf } from "./treaties";
import type { HistorySystem, SimContext, SimState } from "./simulate";
import { TRAITS, drawTraits } from "./traits";
import {
  ADULT_AGE,
  GOVERNMENT,
  SUCCESSION_LAWS,
  ageAt,
  headChosen,
  type Cause,
  type ConditionCode,
  type Effect,
  type Reign,
  type ReignEnd,
  type Subject,
  type Trait,
} from "./types";
import type { Character } from "./types";
import { UNREST } from "./unrest";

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

/** A spouse new to the history (when the marriage market finds nobody) is within this many years of age. */
export const NEW_SPOUSE_AGE_GAP = 10;

/**
 * A founding ruler's age, the consort's age against it, the children they already have, and the
 * chance the ruler is a woman where the law lets women rule.
 */
export const FOUNDER = {
  womanChance: 0.5,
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

const rngOf = (ctx: SimContext): Prng => ctx.rng("characters");

/** Three alternative concept tuples for a given name, none of them used by the pool yet. */
export function givenTuples(rng: Prng, used: ReadonlySet<string>): string[][] {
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
function poolOf(ctx: SimContext, fam: Family, people: number, year: number) {
  let pool = fam.pools.get(people);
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
  fam.pools.set(people, pool);
  return pool;
}

/** The given names of a child's same-sex parent and grandparents, as far as they are known. */
function kinNames(ctx: SimContext, sex: Sex, father: number, mother: number): number[] {
  const chars = ctx.society.history.characters;
  const out: number[] = [];
  const add = (id: number): void => {
    const c = chars.get(id);
    if (c !== undefined && c.sex === sex) out.push(c.nameId);
  };
  for (const parent of [father, mother]) {
    add(parent);
    const c = chars.get(parent);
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
  fam: Family,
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
  const pool = poolOf(ctx, fam, people, year);
  return rng.pick(sex === "male" ? pool.male : pool.female);
}

/**
 * Creates a character in `year` and draws when they die: a child born this year from age 0 (one
 * who dies in the first year is dead at once), anyone older from the next year on, since they
 * are alive now. A living member joins their dynasty.
 */
function addCharacter(
  ctx: SimContext,
  fam: Family,
  year: number,
  fields: Omit<Character, "id" | "died" | "nameId" | "traits">,
): Character {
  const rng = rngOf(ctx);
  const chars = ctx.society.history.characters;
  const parents = [fields.father, fields.mother]
    .map((id) => chars.get(id)?.traits)
    .filter((t) => t !== undefined);
  const c: Character = {
    id: chars.length,
    nameId: nameFor(ctx, fam, fields.sex, fields.people, fields.father, fields.mother, year),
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
  addToFamily(fam, c);

  const age = ageAt(c, year);
  const dies = c.born + ageAtDeath(rng, c.sex, age === 0 ? 0 : age + 1);
  if (dies <= year) c.died = year;
  else if (dies <= ctx.world.settings.historyYears) {
    const list = fam.deaths.get(dies);
    if (list === undefined) fam.deaths.set(dies, [c.id]);
    else list.push(c.id);
  }
  if (alive(c) && c.dynasty >= 0) joinDynasty(fam, c.id, c.dynasty);
  return c;
}

/**
 * Plague deaths, before the characters system runs this year: each member of the simulated circle
 * whose household lives in a province with `risk[province] > 0` dies this year with that chance,
 * drawn from `rng` in circle order. Their death moves to `year`, so the characters system buries
 * them (and settles any succession) later this year; `why` says of what, by the province. Returns
 * the ids struck.
 */
export function plagueDeaths(
  ctx: SimContext,
  year: number,
  risk: Float64Array,
  rng: Prng,
  why: (province: number) => Cause,
): number[] {
  const fam = familyOf(ctx);
  const struck: number[] = [];
  for (const { id, home } of circleOf(ctx, fam)) {
    const chance = home >= 0 ? risk[home]! : 0;
    if (!(chance > 0) || !rng.chance(chance)) continue;
    const now = fam.deaths.get(year);
    if (now?.includes(id) === true) continue;
    diesSooner(fam, id, year);
    if (now === undefined) fam.deaths.set(year, [id]);
    else now.push(id);
    fam.fates.set(id, { out: "plague", cause: why(home) });
    struck.push(id);
  }
  return struck;
}

/** Takes the death that `id` would have died after `year` out of those to come. */
function diesSooner(fam: Family, id: number, year: number): void {
  for (const [later, list] of fam.deaths) {
    const i = later > year ? list.indexOf(id) : -1;
    if (i < 0) continue;
    list.splice(i, 1);
    if (list.length === 0) fam.deaths.delete(later);
    return;
  }
}

/** `id` is dead from `year` on: their marriage ends, and their house when they were its last. */
function bury(ctx: SimContext, fam: Family, id: number, year: number): void {
  const c = ctx.society.history.characters.get(id)!;
  c.died = year;
  widow(ctx, fam, id, year);
  if (c.dynasty >= 0 && leaveDynasty(fam, id, c.dynasty)) endDynasty(ctx, c.dynasty, id, year);
}

/** Somebody killed before their time: buried in `year`, and not once more when that time comes. */
export function strikeDown(ctx: SimContext, id: number, year: number): void {
  const fam = familyOf(ctx);
  diesSooner(fam, id, year);
  bury(ctx, fam, id, year);
}

/**
 * Marries `id` in `year` to a spouse new to the history, of the same people, born in `home`, of
 * no dynasty, aged within 10 years of them (and adult): a consort when `id` rules, else kin.
 */
export function marryNewcomer(ctx: SimContext, id: number, home: number, year: number): number {
  const fam = familyOf(ctx);
  const rng = rngOf(ctx);
  const c = ctx.society.history.characters.get(id)!;
  const age = ageAt(c, year);
  const spouseAge = Math.max(ADULT_AGE, age + rng.int(-NEW_SPOUSE_AGE_GAP, NEW_SPOUSE_AGE_GAP));
  const spouse = addCharacter(ctx, fam, year, {
    sex: c.sex === "male" ? "female" : "male",
    born: year - spouseAge,
    father: -1,
    mother: -1,
    dynasty: -1,
    people: c.people,
    birthProvince: home,
    roles: [fam.rules.has(id) ? "consort" : "kin"],
  });
  marry(ctx, fam, id, spouse.id, year);
  return spouse.id;
}

/** The eldest of `ids` alive and ruling no realm, -1 for none; `adult` keeps only adults. */
function eldest(
  ctx: SimContext,
  fam: Family,
  ids: readonly number[],
  year: number,
  adult = false,
): number {
  const chars = ctx.society.history.characters;
  let best = -1;
  for (const id of ids) {
    const c = chars.get(id)!;
    if (!alive(c) || fam.rules.has(id) || fam.left.has(id)) continue;
    if (adult && ageAt(c, year) < ADULT_AGE) continue;
    if (best < 0 || c.born < chars.get(best)!.born) best = id;
  }
  return best;
}

/**
 * A ruler new to the history for `realm`, of no dynasty yet: an adult aged 20 to 45 of the
 * realm's people, born in its capital's province (a woman with chance 0.5 where the realm's law
 * lets women rule, else a man), with a consort and up to three children born before `year`.
 */
function newRuler(ctx: SimContext, fam: Family, realm: number, year: number): number {
  const rng = rngOf(ctx);
  const r = ctx.society.history.realms[realm]!;
  const province = seatOf(ctx, realm).province;
  const base = { dynasty: -1, people: r.people, birthProvince: province, father: -1, mother: -1 };
  const sex: Sex = womenMayRule(r.law) && rng.chance(FOUNDER.womanChance) ? "female" : "male";
  const age = rng.int(FOUNDER.minAge, FOUNDER.maxAge);
  const ruler = addCharacter(ctx, fam, year, { ...base, sex, born: year - age, roles: ["ruler"] });
  const consortAge = Math.max(
    ADULT_AGE,
    age + rng.int(-FOUNDER.consortYounger, FOUNDER.consortOlder),
  );
  const consort = addCharacter(ctx, fam, year, {
    ...base,
    sex: sex === "male" ? "female" : "male",
    born: year - consortAge,
    roles: ["consort"],
  });
  marry(
    ctx,
    fam,
    ruler.id,
    consort.id,
    Math.min(year, Math.max(ruler.born, consort.born) + ADULT_AGE),
  );
  const [father, mother] = sex === "male" ? [ruler, consort] : [consort, ruler];

  const first = Math.max(ruler.born, consort.born) + BIRTH.minAge;
  const last = Math.min(year, mother.born + BIRTH.maxAge);
  const count = rng.int(0, FOUNDER.maxChildren);
  if (first <= last) {
    const years = new Set<number>();
    for (let i = 0; i < count; i++) years.add(rng.int(first, last));
    for (const born of [...years].sort((a, b) => a - b)) {
      addCharacter(ctx, fam, year, {
        ...base,
        sex: rng.chance(BIRTH.sonChance) ? "male" : "female",
        born,
        father: father.id,
        mother: mother.id,
        roles: ["kin"],
      });
    }
  }
  return ruler.id;
}

/** Whom cities and priests choose to head them, and for how many years; -1 for life. */
export const HEADS = {
  league: { minAge: 35, maxAge: 60, womanChance: 0.25, years: 9 },
  temple: { minAge: 45, maxAge: 68, womanChance: 0.4, years: -1 },
} as const;

const headRules = (ctx: SimContext, realm: number): (typeof HEADS)[keyof typeof HEADS] =>
  ctx.state.realmGovernment[realm] === GOVERNMENT.temple ? HEADS.temple : HEADS.league;

/**
 * Someone new to the history to head `realm`, a league or a temple state: of no house, and from any
 * of its provinces.
 */
function newHead(ctx: SimContext, fam: Family, realm: number, year: number): number {
  const rng = rngOf(ctx);
  const R = headRules(ctx, realm);
  const homes = ownedProvinces(ctx, realm).filter((p) => ctx.state.provincePeople[p]! >= 0);
  const home = homes.length > 0 ? rng.pick(homes) : seatOf(ctx, realm).province;
  const people = homes.length > 0 ? ctx.state.provincePeople[home]! : -1;
  const sex: Sex = rng.chance(R.womanChance) ? "female" : "male";
  return addCharacter(ctx, fam, year, {
    sex,
    born: year - rng.int(R.minAge, R.maxAge),
    father: -1,
    mother: -1,
    dynasty: -1,
    people: people >= 0 ? people : ctx.society.history.realms[realm]!.people,
    birthProvince: home,
    roles: ["ruler"],
  }).id;
}

/**
 * A new head for `realm`, a league or a temple state, in `year` (`head-chosen`, subjects the new one
 * and the one before). A ruler of a house who has to make way lives on as an ex-ruler.
 */
export function chooseHead(
  ctx: SimContext,
  realm: number,
  year: number,
  causes: Cause[],
  out: ReignEnd = "office",
): void {
  const fam = familyOf(ctx);
  const chars = ctx.society.history.characters;
  const late = ctx.state.realmRuler[realm]!;
  closeReign(ctx, fam, realm, year, out);
  if (alive(chars.get(late)!) && chars.get(late)!.dynasty >= 0) fam.exRulers.push(late);
  const head = newHead(ctx, fam, realm, year);
  fam.lateRuler[realm] = late;
  openReign(ctx, fam, realm, head, year, "election", -1);
  const event = ctx.log.add({
    ...realmEvent(ctx, realm, year),
    type: "head-chosen",
    causes,
    effects: [
      { kind: "ruler", realm, character: head },
      { kind: "regent", realm, character: -1 },
    ],
    subjects: [head, late].map((id) => ({ kind: "character", id })),
  });
  freeRuler(ctx, realm, year, [{ kind: "event", event }]);
}

/** The head of a league or a temple state dies, or his years are over: the next one is chosen. */
function keepHead(ctx: SimContext, fam: Family, realm: number, year: number): void {
  const { characters, reigns } = ctx.society.history;
  const head = ctx.state.realmRuler[realm]!;
  const { years } = headRules(ctx, realm);
  const over = years >= 0 && year - reigns[fam.reignOf[realm]!]!.start >= years;
  const died = !alive(characters.get(head)!);
  if (!died && !over) return;
  const why = realmCondition(ctx, realm, died ? "ruler-died" : "term-over", head);
  chooseHead(ctx, realm, year, [why], died ? "died" : "term");
}

/** The head of `realm`, whose rule became a ruler's by `event`, founds a house to follow. */
export function headFoundsHouse(ctx: SimContext, realm: number, year: number, event: number): void {
  const { characters, reigns } = ctx.society.history;
  const ruler = ctx.state.realmRuler[realm]!;
  if (characters.get(ruler)!.dynasty >= 0) return;
  const dynasty = createDynasty(ctx, ruler, realm, year, -1);
  reigns[familyOf(ctx).reignOf[realm]!]!.dynasty = dynasty;
  announceDynasty(ctx, dynasty, realm, year, { kind: "event", event });
}

/** Starts a reign of `ruler` over `realm`, for the ruler's dynasty, and seats them in the state. */
function openReign(
  ctx: SimContext,
  fam: Family,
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
    out: "",
    regent,
    regencyEnd: -1,
    dynasty: chars.get(ruler)!.dynasty,
  });
  fam.reignOf[realm] = reigns.length - 1;
  fam.rules.set(ruler, realm);
  ctx.state.realmRuler[realm] = ruler;
  ctx.state.realmRegent[realm] = regent;
  addRole(chars.get(ruler)!, "ruler");
  const consort = spouseOf(ctx, fam, ruler);
  if (consort >= 0) addRole(chars.get(consort)!, "consort");
  if (regent >= 0) addRole(chars.get(regent)!, "regent");
}

/** Ends `realm`'s open reign (and its regency) in `year`, by `out`. */
function closeReign(
  ctx: SimContext,
  fam: Family,
  realm: number,
  year: number,
  out: ReignEnd,
): void {
  const reign = ctx.society.history.reigns[fam.reignOf[realm] ?? -1];
  if (reign === undefined) return;
  reign.end = year;
  reign.out = out;
  if (reign.regent >= 0 && reign.regencyEnd < 0) reign.regencyEnd = year;
  fam.rules.delete(reign.ruler);
  fam.reignOf[realm] = -1;
}

/**
 * Who governs for the minor `ruler` of `realm`: the mother when she is alive and adult, else the
 * eldest adult sibling of the ruler before (`late`), else a new regent of the realm's people.
 */
export function chooseRegent(
  ctx: SimContext,
  fam: Family,
  realm: number,
  ruler: number,
  late: number,
  year: number,
): number {
  const chars = ctx.society.history.characters;
  const mother = chars.get(chars.get(ruler)!.mother);
  if (
    mother !== undefined &&
    alive(mother) &&
    ageAt(mother, year) >= ADULT_AGE &&
    !fam.rules.has(mother.id) &&
    !fam.left.has(mother.id)
  ) {
    return mother.id;
  }
  if (late >= 0) {
    const sibling = eldest(
      ctx,
      fam,
      siblingsOf(ctx, fam, late).filter((s) => s !== ruler),
      year,
      true,
    );
    if (sibling >= 0) return sibling;
  }
  const rng = rngOf(ctx);
  const age = rng.int(REGENT_AGE[0], REGENT_AGE[1]);
  return addCharacter(ctx, fam, year, {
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
 * the founding): `given` when one is named (a younger son taking his share, who founds a cadet
 * branch of his house), else a new founding ruler with a consort and children, who founds a
 * dynasty, or the first head of a league or a temple state. Returns the effect and subject the founding event carries; `houseOfFounder` logs the
 * dynasty's founding once the realm's is logged.
 */
export function crownFounder(
  ctx: SimContext,
  realm: number,
  year: number,
  given = -1,
): { effects: Effect[]; subjects: Subject[] } {
  const fam = familyOf(ctx);
  const chosen = headChosen(ctx.state.realmGovernment[realm]);
  const ruler = given >= 0 ? given : (chosen ? newHead : newRuler)(ctx, fam, realm, year);
  if (!chosen)
    createDynasty(ctx, ruler, realm, year, ctx.society.history.characters.get(ruler)!.dynasty);
  fam.lateRuler[realm] = -1;
  const how = given >= 0 ? "partition" : chosen ? "election" : "founding";
  openReign(ctx, fam, realm, ruler, year, how, -1);
  return {
    effects: [{ kind: "ruler", realm, character: ruler }],
    subjects: [{ kind: "character", id: ruler }],
  };
}

/**
 * A general to lead `realm`'s side in a war: a new man of 25 to 50 of the realm's people, born in
 * its capital's province, of no dynasty (from the characters stream, like every character).
 */
export function makeGeneral(ctx: SimContext, realm: number, year: number): number {
  const fam = familyOf(ctx);
  const age = rngOf(ctx).int(GENERAL_AGE[0], GENERAL_AGE[1]);
  return addCharacter(ctx, fam, year, {
    sex: "male",
    born: year - age,
    father: -1,
    mother: -1,
    dynasty: -1,
    people: ctx.society.history.realms[realm]!.people,
    birthProvince: seatOf(ctx, realm).province,
    roles: ["general"],
  }).id;
}

/** A prophet's age when their religion is founded. */
export const PROPHET_AGE = [25, 50] as const;

/**
 * The prophet of a religion founded in `province` in `year`: a new adult of `people`, born there,
 * of no dynasty, a woman with chance 0.25 (from the characters stream, like every character).
 */
export function makeProphet(
  ctx: SimContext,
  people: number,
  province: number,
  year: number,
): number {
  const fam = familyOf(ctx);
  const rng = rngOf(ctx);
  const age = rng.int(PROPHET_AGE[0], PROPHET_AGE[1]);
  return addCharacter(ctx, fam, year, {
    sex: rng.chance(0.25) ? "female" : "male",
    born: year - age,
    father: -1,
    mother: -1,
    dynasty: -1,
    people,
    birthProvince: province,
    roles: ["prophet"],
  }).id;
}

/** A scholar's age when the first book is written. */
export const SCHOLAR_AGE = [28, 60] as const;

/**
 * Someone who writes books at the school of a place in `province`: a new adult of `people`, of no
 * dynasty, a woman with chance 0.25 (from the characters stream, like every character).
 */
export function makeScholar(
  ctx: SimContext,
  people: number,
  province: number,
  year: number,
): number {
  const rng = rngOf(ctx);
  const age = rng.int(SCHOLAR_AGE[0], SCHOLAR_AGE[1]);
  return addCharacter(ctx, familyOf(ctx), year, {
    sex: rng.chance(0.25) ? "female" : "male",
    born: year - age,
    father: -1,
    mother: -1,
    dynasty: -1,
    people,
    birthProvince: province,
    roles: ["scholar"],
  }).id;
}

/** A general's age when first given a command. */
export const GENERAL_AGE = [25, 50] as const;

/** A general who has led this many battles may seize the throne of the realm he served. */
export const VETERAN_BATTLES = 3;

/** Records that general `id` has led `realm`'s side in `VETERAN_BATTLES` battles. */
export function addVeteran(ctx: SimContext, realm: number, id: number): void {
  const fam = familyOf(ctx);
  const set = fam.veterans.get(realm);
  if (set === undefined) fam.veterans.set(realm, new Set([id]));
  else set.add(id);
}

/**
 * Logs the `dynasty-founded` event of `realm`'s founding ruler, caused by the realm's founding; none
 * where the head is chosen.
 */
export function houseOfFounder(ctx: SimContext, realm: number, year: number): void {
  const ruler = ctx.state.realmRuler[realm]!;
  const r = ctx.society.history.realms[realm]!;
  const dynasty = ctx.society.history.characters.get(ruler)!.dynasty;
  if (dynasty < 0) return;
  announceDynasty(ctx, dynasty, realm, year, { kind: "event", event: r.foundingEvent });
}

/**
 * Closes the reign of a realm that falls in `year` (`endRealm` calls it): its ruler, if alive,
 * becomes an ex-ruler. Returns the effects that clear its ruler and regent.
 */
export function endReign(ctx: SimContext, realm: number, year: number): Effect[] {
  const fam = familyOf(ctx);
  const ruler = ctx.state.realmRuler[realm] ?? -1;
  const c = ctx.society.history.characters.get(ruler);
  closeReign(ctx, fam, realm, year, "fall");
  if (c !== undefined && alive(c) && c.dynasty >= 0) fam.exRulers.push(ruler);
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

/** A condition cause about `realm`, at its capital. */
export function realmCondition(
  ctx: SimContext,
  realm: number,
  code: ConditionCode,
  value: number,
): Cause {
  return {
    kind: "condition",
    code,
    province: seatOf(ctx, realm).province,
    realm,
    people: ctx.society.history.realms[realm]!.people,
    value,
  };
}

/**
 * How the ruler of `realm`, who died in `year`, came by it: what struck them down this year, an
 * accident (a share of the early deaths of grown rulers, told by an event of its own), or nothing
 * but age and illness.
 */
function fateOf(ctx: SimContext, fam: Family, realm: number, year: number): Fate {
  const id = ctx.state.realmRuler[realm]!;
  const struck = fam.fates.get(id);
  if (struck !== undefined) return struck;
  const ruler = ctx.society.history.characters.get(id)!;
  const age = ageAt(ruler, year);
  const share = ACCIDENTS.share * habitsOf(ctx).accident;
  if (age >= ADULT_AGE && age < ACCIDENTS.before && rngOfReigns(ctx).chance(share))
    return accident(ctx, realm, year);
  return { out: "died", cause: realmCondition(ctx, realm, "ruler-died", id) };
}

/**
 * The ruler of `realm` died in `year`, or laid down the crown. The realm's law names the heir (cause `law`); when it
 * names nobody, the nearest relative succeeds, else a new ruler (cause `no-heir`). An heir of no
 * dynasty founds one. A minor gets a regent (cause `minor-ruler`).
 */
function succeed(ctx: SimContext, fam: Family, realm: number, year: number, fate: Fate): void {
  const chars = ctx.society.history.characters;
  const late = ctx.state.realmRuler[realm]!;
  const law = ctx.society.history.realms[realm]!.law;
  const causes: Cause[] = [fate.cause];
  closeReign(ctx, fam, realm, year, fate.out);

  let heir = heirOf(ctx, realm, year);
  let how: Reign["how"] = law === "elective" ? "election" : "inheritance";
  if (heir >= 0) causes.push(realmCondition(ctx, realm, "law", SUCCESSION_LAWS.indexOf(law)));
  else {
    causes.push(realmCondition(ctx, realm, "no-heir", late));
    heir = nearestRelative(kinOf(ctx, fam), late);
    how = "inheritance";
    if (heir < 0) {
      heir = newRuler(ctx, fam, realm, year);
      how = "election";
    }
  }
  const other = fam.rules.get(heir);
  if (other !== undefined && other !== realm) {
    unite(ctx, fam, realm, other, heir, late, causes, year);
    return;
  }
  const founded = chars.get(heir)!.dynasty < 0 ? createDynasty(ctx, heir, realm, year, -1) : -1;
  let regent = -1;
  const age = ageAt(chars.get(heir)!, year);
  if (age < ADULT_AGE) {
    regent = chooseRegent(ctx, fam, realm, heir, late, year);
    causes.push(realmCondition(ctx, realm, "minor-ruler", age));
  }
  fam.lateRuler[realm] = late;
  openReign(ctx, fam, realm, heir, year, how, regent);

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
  if (regent >= 0) fam.regencyEvent[realm] = event;
  if (founded >= 0) announceDynasty(ctx, founded, realm, year, { kind: "event", event });
  if (ctx.state.realmGovernment[realm] === GOVERNMENT.horde) {
    divideHorde(ctx, fam, realm, heir, late, year, event);
  } else if (law === "partible" && chars.get(heir)!.father === late) {
    const sons = youngerSons(ctx, fam, heir, late, year);
    partition(ctx, realm, sons, year, event, APPANAGE_CHANCE, () =>
      realmCondition(ctx, realm, "partible-law", sons.length + 1),
    );
  }
}

/**
 * The heir of `realm`'s late ruler already rules `other`: the two crowns join
 * (`realm-inherited`, cause `inheritance`). The realm with fewer provinces passes whole to the
 * other and falls (`realm-fell`, caused by the inheritance); the larger keeps its capital. When
 * `realm` is the larger, the heir leaves `other`'s throne for it (`how` union, with a regent for
 * a minor).
 */
function unite(
  ctx: SimContext,
  fam: Family,
  realm: number,
  other: number,
  heir: number,
  late: number,
  causes: Cause[],
  year: number,
): void {
  const chars = ctx.society.history.characters;
  const mine = ownedProvinces(ctx, realm);
  const theirs = ownedProvinces(ctx, other);
  const keep = mine.length > theirs.length ? realm : other;
  const lost = keep === realm ? other : realm;
  const moved = keep === realm ? theirs : mine;
  causes.push(realmCondition(ctx, other, "inheritance", heir));
  for (const p of moved) setOwner(ctx.state, p, keep);
  ctx.state.realmWealth[keep]! += ctx.state.realmWealth[lost]!;
  ctx.state.realmWealth[lost] = 0;
  const effects: Effect[] = moved.map((province) => ({ kind: "owner", province, realm: keep }));
  let regent = -1;
  if (keep === realm) {
    closeReign(ctx, fam, other, year, "union");
    const age = ageAt(chars.get(heir)!, year);
    if (age < ADULT_AGE) {
      regent = chooseRegent(ctx, fam, realm, heir, late, year);
      causes.push(realmCondition(ctx, realm, "minor-ruler", age));
    }
    fam.lateRuler[realm] = late;
    openReign(ctx, fam, realm, heir, year, "union", regent);
    effects.push(
      { kind: "ruler", realm, character: heir },
      { kind: "regent", realm, character: regent },
    );
  }
  const event = ctx.log.add({
    ...realmEvent(ctx, realm, year),
    type: "realm-inherited",
    realms: [keep, lost],
    provinces: moved.slice(),
    causes,
    effects,
    subjects: [heir, late, ...(regent >= 0 ? [regent] : [])].map((id) => ({
      kind: "character" as const,
      id,
    })),
    notable: true,
  });
  if (regent >= 0) fam.regencyEvent[realm] = event;
  endRealm(ctx, lost, year, event);
  fam.exRulers = fam.exRulers.filter((id) => id !== heir);
}

/** The living adult sons of `late`, other than `heir`, who rule nothing, the eldest first. */
function youngerSons(
  ctx: SimContext,
  fam: Family,
  heir: number,
  late: number,
  year: number,
): number[] {
  const chars = ctx.society.history.characters;
  return (fam.children[late] ?? [])
    .filter((k) => {
      const c = chars.get(k)!;
      return k !== heir && c.sex === "male" && alive(c) && ageAt(c, year) >= ADULT_AGE;
    })
    .filter((k) => !fam.rules.has(k) && !fam.left.has(k))
    .sort((a, b) => chars.get(a)!.born - chars.get(b)!.born || a - b);
}

/**
 * What becomes of a horde when its ruler `late` dies and `heir` follows. The grown younger sons
 * take their shares by its law. The clans hold together under an heir of age who is ambitious or
 * brave with chance 0.75, under any other with 0.35; else the horde falls apart: up to three parts
 * go to other men of the house, the nearest first, and to captains of no house (causes `clans-part`
 * and the succession), and what is left to an heir nobody follows is a chiefdom again. Clans that
 * had sworn leave with chance 0.6, all of them when it falls apart.
 */
function divideHorde(
  ctx: SimContext,
  fam: Family,
  realm: number,
  heir: number,
  late: number,
  year: number,
  succession: number,
): void {
  const { state } = ctx;
  const R = HORDE_RULES;
  const rng = rngOf(ctx);
  const chars = ctx.society.history.characters;
  const clans = vassalsOf(state, realm);
  const takers = youngerSons(ctx, fam, heir, late, year).slice(0, R.shares);
  const sons = takers.length;
  const strong = leaderTrait(ctx, realm, year) !== undefined;
  const holds = rng.chance(strong ? R.holds.strong : R.holds.weak);
  if (!holds) {
    const { father, dynasty } = chars.get(late)!;
    const brother = (k: number): number => Number(father >= 0 && chars.get(k)!.father === father);
    const taken = new Set([heir, state.realmRegent[realm]!, ...takers]);
    const kin = [...(fam.members.get(dynasty) ?? [])]
      .filter((k) => {
        const c = chars.get(k)!;
        return c.sex === "male" && alive(c) && ageAt(c, year) >= ADULT_AGE;
      })
      .filter((k) => !taken.has(k) && !fam.rules.has(k) && !fam.left.has(k))
      .sort((a, b) => brother(b) - brother(a) || a - b);
    // As many as the horde has room for, the heir included.
    const room = Math.floor(ownedProvinces(ctx, realm).length / PARTITION_PROVINCES_PER_SON) - 1;
    const parts = Math.min(room, rng.int(Math.max(1, sons), R.shares));
    while (takers.length < parts) takers.push(kin.shift() ?? -1);
  }
  partition(ctx, realm, takers, year, succession, R.appanage, (i) =>
    i < sons
      ? realmCondition(ctx, realm, "partible-law", sons + 1)
      : realmCondition(ctx, realm, "clans-part", heir),
  );
  const why: Cause[] = [{ kind: "event", event: succession }];
  for (const clan of clans) {
    if (state.realmOverlord[clan] !== realm || (holds && !rng.chance(R.leaves))) continue;
    freeVassal(ctx, clan, year, why);
  }
  if (!holds && !strong) {
    changeGovernment(ctx, realm, GOVERNMENT.chiefdom, year, [
      realmCondition(ctx, realm, "clans-part", heir),
      ...why,
    ]);
  }
}

/**
 * Divides `realm` after its ruler's death, whose heir keeps the capital: each of `takers` takes a
 * connected share (`partitionShares`) as a new realm, a `realm-partitioned` event (causes `why`
 * and the succession). One of the ruling house founds a cadet branch there; -1 stands for a new
 * man, who founds a house. Nobody takes anything when there are too few provinces for all. A share with no living settlement stays with the heir. With chance `appanage` a share is held of
 * the heir: its ruler swears to his realm at once (`vassal-sworn`, caused by the partition).
 */
function partition(
  ctx: SimContext,
  realm: number,
  takers: readonly number[],
  year: number,
  succession: number,
  appanage: number,
  why: (taker: number) => Cause,
): void {
  const pm = ctx.world.provinces;
  const owned = ownedProvinces(ctx, realm);
  const shares = partitionShares(
    pm.adjacencyStart,
    pm.adjacency,
    owned,
    seatOf(ctx, realm).province,
    takers.length + 1,
  );
  const work = realmWork(ctx);
  const people = ctx.society.history.realms[realm]!.people;
  shares.forEach((share, i) => {
    const capital = largestLiving(ctx, work, share);
    if (capital < 0) return;
    const causes: Cause[] = [why(i), { kind: "event", event: succession }];
    const younger = foundRealm(ctx, year, share, capital, people, causes, {
      type: "realm-partitioned",
      ruler: takers[i]!,
      from: realm,
    });
    if (rngOf(ctx).chance(appanage)) {
      const founded = ctx.society.history.realms[younger]!.foundingEvent;
      logSworn(ctx, swear(ctx, younger, realm, year), year, [{ kind: "event", event: founded }]);
    }
  });
}

/** The chance that a younger son's share of a kingdom is an appanage, held of his brother. */
export const APPANAGE_CHANCE = 0.5;

/**
 * A regency of `realm` ends when the ruler comes of age, and passes on when the regent dies or
 * gets a throne of their own.
 */
export function keepRegency(ctx: SimContext, fam: Family, realm: number, year: number): void {
  const chars = ctx.society.history.characters;
  const ruler = ctx.state.realmRuler[realm]!;
  const regent = ctx.state.realmRegent[realm]!;
  const began = fam.regencyEvent[realm]!;
  let next: number;
  if (ageAt(chars.get(ruler)!, year) >= ADULT_AGE) {
    next = -1;
    const reign = ctx.society.history.reigns[fam.reignOf[realm]!]!;
    reign.regencyEnd = year;
  } else if (!canGovern(fam, chars.get(regent)!)) {
    next = chooseRegent(ctx, fam, realm, ruler, fam.lateRuler[realm] ?? -1, year);
    addRole(chars.get(next)!, "regent");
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
 * Who could seize `realm`'s throne this year: the regent, the generals who have led its side in
 * 3 battles or more, and the adult men of the ruling dynasty in the male line, other than the
 * ruler and the ruler's children, who are ambitious, have never ruled and rule nothing now
 * (`canUsurp`); ascending.
 */
function usurpers(ctx: SimContext, fam: Family, realm: number, year: number): number[] {
  const chars = ctx.society.history.characters;
  const ruler = chars.get(ctx.state.realmRuler[realm]!)!;
  const regent = ctx.state.realmRegent[realm]!;
  const out = new Set<number>();
  if (regent >= 0) out.add(regent);
  for (const g of fam.veterans.get(realm) ?? []) out.add(g);
  const d = ruler.dynasty;
  for (const id of d >= 0 ? (fam.members.get(d) ?? []) : []) {
    const c = chars.get(id)!;
    if (id === ruler.id || c.father === ruler.id || c.mother === ruler.id) continue;
    if (c.sex !== "male" || (c.father >= 0 && chars.get(c.father)!.dynasty !== d)) continue;
    out.add(id);
  }
  return [...out]
    .filter((id) => !fam.rules.has(id) && canUsurp(chars.get(id)!, year))
    .sort((a, b) => a - b);
}

/** Per realm, the mean unrest of its provinces as a share of the revolt level (at most 1 each). */
function unrestShares(ctx: SimContext): number[] {
  const { state } = ctx;
  const sum: number[] = [];
  const count: number[] = [];
  for (let p = 0; p < state.provinceOwner.length; p++) {
    const realm = state.provinceOwner[p]!;
    if (realm < 0) continue;
    sum[realm] = (sum[realm] ?? 0) + Math.min(1, state.provinceUnrest[p]! / UNREST.revolt);
    count[realm] = (count[realm] ?? 0) + 1;
  }
  return sum.map((s, realm) => s / count[realm]!);
}

/** Per run, how many of its first wars are over for too long to be a recent defeat. */
const longOver = new WeakMap<SimContext["state"], number>();

/** The latest war `realm` lost that ended within the last 10 years, -1 for none. */
function recentDefeat(ctx: SimContext, realm: number, year: number): number {
  const { wars } = ctx.society.history;
  const since = year - USURP.defeatYears;
  let from = longOver.get(ctx.state) ?? 0;
  while (from < wars.length && wars[from]!.ended >= 0 && wars[from]!.ended < since) from++;
  longOver.set(ctx.state, from);
  let found = -1;
  for (let i = from; i < wars.length; i++) {
    const w = wars[i]!;
    if (w.ended < 0 || w.ended < since) continue;
    const lost =
      (w.attacker === realm && w.outcome === "defender") ||
      (w.defender === realm && w.outcome === "attacker");
    if (lost) found = w.id;
  }
  return found;
}

/** The unrest share from which a usurpation names the realm's unrest among its causes. */
export const UNREST_CITED = 0.25;

/**
 * Each candidate (`usurpers`, in id order) seizes `realm`'s throne with `usurpChance`; the first
 * who does ends the reign: the ruler is deposed (and lives on as an ex-ruler), the usurper takes
 * the throne with no regent, founding a cadet branch when of the ruling dynasty and a dynasty
 * when of none. Some have the ruler killed (`KILLS`), and a `murder` event comes first. The `usurpation` event cites the usurper's ambition and each factor that applied
 * (a regency, an idle or harsh ruler, unrest of at least 0.25, a defeat in the last 10 years).
 */
function tryUsurpation(
  ctx: SimContext,
  fam: Family,
  realm: number,
  year: number,
  shares: () => number[],
): void {
  const candidates = usurpers(ctx, fam, realm, year);
  if (candidates.length === 0) return;
  const chars = ctx.society.history.characters;
  const deposed = ctx.state.realmRuler[realm]!;
  const oldRegent = ctx.state.realmRegent[realm]!;
  const ruler = chars.get(deposed)!;
  const bad = ruler.traits.find((t) => t === "idle" || t === "harsh");
  const defeat = recentDefeat(ctx, realm, year);
  const f: UsurpFactors = {
    regency: oldRegent >= 0,
    badRuler: bad !== undefined,
    unrestShare: shares()[realm] ?? 0,
    defeat: defeat >= 0,
  };
  const rng = rngOfDynasties(ctx);
  const usurper = candidates.find((id) => rng.chance(usurpChance(chars.get(id)!, f)));
  if (usurper === undefined) return;

  const reign = ctx.society.history.reigns[fam.reignOf[realm]!]!;
  const causes: Cause[] = [realmCondition(ctx, realm, "ambition", usurper)];
  const held = fam.captives.get(realm);
  if (held !== undefined) causes.push({ kind: "event", event: held.event });
  else if (f.regency) causes.push(realmCondition(ctx, realm, "minor-ruler", ageAt(ruler, year)));
  causes.push(...troubles(ctx, realm, year, bad, f.unrestShare, defeat));

  const own = chars.get(usurper)!.dynasty;
  // Nobody's murderer reaches a ruler who sits in another realm's prison.
  const kills =
    held === undefined &&
    killsRuler(ctx, chars.get(usurper)!, oldRegent === usurper, own === reign.dynasty);
  if (kills) {
    const event = murder(ctx, realm, year, usurper, causes);
    causes.splice(0, causes.length, { kind: "event", event });
    diesSooner(fam, deposed, year);
    ruler.died = year;
    widow(ctx, fam, deposed, year);
    if (ruler.dynasty >= 0) leaveDynasty(fam, deposed, ruler.dynasty);
  } else fam.exRulers.push(deposed);
  closeReign(ctx, fam, realm, year, kills ? "murder" : "deposed");
  fam.lateRuler[realm] = deposed;
  let founded = -1;
  if (own < 0) founded = createDynasty(ctx, usurper, realm, year, -1);
  else if (own === reign.dynasty) founded = createDynasty(ctx, usurper, realm, year, own);
  // Nobody is left of a house whose last ruler was killed, once a usurper of it has his own.
  if (kills && fam.members.get(ruler.dynasty)?.size === 0)
    endDynasty(ctx, ruler.dynasty, deposed, year);
  openReign(ctx, fam, realm, usurper, year, "usurpation", -1);

  const subjects: Subject[] = [
    usurper,
    deposed,
    ...(oldRegent >= 0 && oldRegent !== usurper ? [oldRegent] : []),
  ].map((id) => ({ kind: "character", id }));
  const event = ctx.log.add({
    ...realmEvent(ctx, realm, year),
    type: "usurpation",
    causes,
    effects: [
      { kind: "ruler", realm, character: usurper },
      { kind: "regent", realm, character: -1 },
    ],
    subjects,
    actor: usurper,
  });
  if (founded >= 0) announceDynasty(ctx, founded, realm, year, { kind: "event", event });
  freeRuler(ctx, realm, year, [{ kind: "event", event }]);
}

/**
 * The ruler of `realm` died in `year` after the characters system had run, in a battle or on the
 * way to one: whoever follows does so at once, and nobody decides in the name of the dead.
 */
export function follow(ctx: SimContext, realm: number, year: number, fate: Fate): void {
  if (headChosen(ctx.state.realmGovernment[realm]))
    chooseHead(ctx, realm, year, [fate.cause], fate.out);
  else succeed(ctx, familyOf(ctx), realm, year, fate);
}

/** What the ends of reigns that are no natural death and no usurpation draw from. */
export const rngOfReigns = (ctx: SimContext): Prng => ctx.rng("reigns");

/**
 * The share of the natural deaths of grown rulers before an age that were an accident. The table of
 * deaths counts "war, feud, the road" among them, so reigns are as long as without.
 */
export const ACCIDENTS = { before: 55, share: 0.16 } as const;

/** How likely each accident is where it can happen, before the ruler's own ways. */
const MISHAPS = {
  hunting: 2,
  riding: 1.5,
  ford: 1.5,
  "thin-ice": 2,
  "steep-paths": 1.5,
  feasting: 0.5,
  "palace-stairs": 0.5,
} satisfies Partial<Record<ConditionCode, number>>;
/** Water freezes over at this mean temperature of the year, degrees C, and hills begin at this height, m. */
const ICE_BELOW = 4;
const HILLS_ABOVE = 700;
/** A river that can drown a rider, m3/s. */
const FORD = 60;

/**
 * The ruler of `realm` dies by an accident in `year`: an `accident` event at the capital, whose
 * cause says what kind, by what the land there is like and how the ruler lived.
 */
function accident(ctx: SimContext, realm: number, year: number): Fate {
  const { world, society } = ctx;
  const g = world.geography;
  const id = ctx.state.realmRuler[realm]!;
  const ruler = society.history.characters.get(id)!;
  const cell = seatOf(ctx, realm).cell;
  const has = (...traits: Trait[]): boolean => traits.some((t) => ruler.traits.includes(t));
  const biome = g.biome[cell]!;
  const game = biome !== Biome.Desert && biome !== Biome.Ice;
  const herders = society.peoples[ruler.people]?.culture.subsistence === "herding";
  const river = riverOfCell(world)[cell]!;
  const weights: [keyof typeof MISHAPS, number, number][] = [
    ["hunting", game ? (has("brave") ? 2 : 1) : 0, id],
    ["riding", herders ? 3 : has("brave", "ambitious") ? 1.5 : 1, id],
    ["ford", river >= 0 && g.hydrology.discharge[cell]! >= FORD ? 1 : 0, river],
    ["thin-ice", g.temperature[cell]! < ICE_BELOW ? 1 : 0, id],
    ["steep-paths", g.elevation[cell]! > HILLS_ABOVE ? 1 : 0, id],
    ["feasting", has("greedy", "idle", "generous") ? 4 : 1, id],
    ["palace-stairs", ctx.state.settlementRole[seatOf(ctx, realm).id] === 0 ? 0 : 1, id],
  ];
  const total = weights.reduce((sum, [code, n]) => sum + n * MISHAPS[code], 0);
  let left = rngOfReigns(ctx).next() * total;
  const [code, , value] = weights.find(([c, n]) => (left -= n * MISHAPS[c]) < 0) ?? weights[1]!;
  const event = ctx.log.add({
    ...realmEvent(ctx, realm, year),
    type: "accident",
    causes: [realmCondition(ctx, realm, code, value)],
    effects: [],
    subjects: [{ kind: "character", id }],
    notable: isGreat(ctx, realm),
  });
  return { out: "accident", cause: { kind: "event", event } };
}

/** The ruler of `realm` sails to the war that `declared` began, and the ship goes down (`accident`). */
export function drown(ctx: SimContext, realm: number, year: number, declared: number): Fate {
  const id = ctx.state.realmRuler[realm]!;
  const event = ctx.log.add({
    ...realmEvent(ctx, realm, year),
    type: "accident",
    causes: [{ kind: "event", event: declared }, realmCondition(ctx, realm, "storm-at-sea", id)],
    effects: [],
    subjects: [{ kind: "character", id }],
    notable: isGreat(ctx, realm),
  });
  strikeDown(ctx, id, year);
  return { out: "sea", cause: { kind: "event", event } };
}

/** Whether the world hears of what happens to the ruler of `realm`: of a kingdom, an empire or a horde. */
export const isGreat = (ctx: SimContext, realm: number): boolean => {
  const form = ctx.state.realmGovernment[realm];
  return form === GOVERNMENT.kingdom || form === GOVERNMENT.empire || form === GOVERNMENT.horde;
};

/** The chance that whoever takes a throne has the ruler killed, and what their nature makes of it. */
export const KILLS = { regent: 0.5, kin: 0.3, other: 0.2, harsh: 1.7, soft: 0.4 } as const;

function killsRuler(ctx: SimContext, usurper: Character, regent: boolean, kin: boolean): boolean {
  const { traits } = usurper;
  const nature = traits.includes("harsh")
    ? KILLS.harsh
    : traits.includes("just") || traits.includes("pious")
      ? KILLS.soft
      : 1;
  const chance = regent ? KILLS.regent : kin ? KILLS.kin : KILLS.other;
  return rngOfReigns(ctx).chance(chance * nature * habitsOf(ctx).murder);
}

/** The ruler of `realm` is murdered in `year` by `killer`, -1 for nobody ever found. */
function murder(
  ctx: SimContext,
  realm: number,
  year: number,
  killer: number,
  causes: Cause[],
): number {
  const victim = ctx.state.realmRuler[realm]!;
  return ctx.log.add({
    ...realmEvent(ctx, realm, year),
    type: "murder",
    causes: [...causes],
    effects: [],
    subjects: [victim, ...(killer >= 0 ? [killer] : [])].map((id) => ({ kind: "character", id })),
    actor: killer,
    notable: isGreat(ctx, realm),
  });
}

/** The yearly chance that a ruler is murdered and nobody learns by whom, and what raises it. */
export const MURDER = { base: 0.0006, bad: 3, unrest: 2, defeat: 1 } as const;

function secretMurder(
  ctx: SimContext,
  realm: number,
  year: number,
  shares: () => number[],
): Fate | null {
  const id = ctx.state.realmRuler[realm]!;
  const ruler = ctx.society.history.characters.get(id)!;
  const rng = rngOfReigns(ctx);
  // Drawn before what it depends on is looked up: it nearly always fails.
  const roll = rng.next() / (MURDER.base * habitsOf(ctx).murder);
  if (roll >= 1 + MURDER.bad + MURDER.unrest + MURDER.defeat) return null;
  const bad = ruler.traits.find((t) => t === "idle" || t === "harsh" || t === "greedy");
  const unrest = shares()[realm] ?? 0;
  const defeat = recentDefeat(ctx, realm, year);
  const weight =
    1 +
    (bad !== undefined ? MURDER.bad : 0) +
    MURDER.unrest * unrest +
    (defeat >= 0 ? MURDER.defeat : 0);
  if (roll >= weight) return null;
  const causes = [
    realmCondition(ctx, realm, "court-enemies", id),
    ...troubles(ctx, realm, year, bad, unrest, defeat),
  ];
  const event = murder(ctx, realm, year, -1, causes);
  strikeDown(ctx, id, year);
  return { out: "murder", cause: { kind: "event", event } };
}

/** What a ruler is blamed for: a bad trait, restless provinces, a war lost not long ago. */
function troubles(
  ctx: SimContext,
  realm: number,
  year: number,
  bad: Trait | undefined,
  unrest: number,
  defeat: number,
): Cause[] {
  const out: Cause[] = [];
  if (bad !== undefined) out.push(realmCondition(ctx, realm, "ruler-trait", TRAITS.indexOf(bad)));
  if (unrest >= UNREST_CITED)
    out.push(realmCondition(ctx, realm, "unrest", Math.round(unrest * 100)));
  if (defeat >= 0) {
    const ended = ctx.society.history.wars[defeat]!.ended;
    out.push(realmCondition(ctx, realm, "defeat", year - ended));
  }
  return out;
}

/** The yearly chance that a ruler of an age lays down the crown, and what raises or lowers it. */
export const ABDICATION = {
  from: 45,
  base: 0.0028,
  old: 60,
  oldFactor: 2,
  pious: 3,
  tired: 2,
  driven: 0.25,
  mourning: 2,
  /** Years within which the death of a wife, a husband or a grown child is mourned. */
  mourningYears: 3,
  defeat: 1.5,
} as const;

/**
 * The ruler of `realm` may lay down the crown in `year`: one of 45 or more with a grown heir who
 * rules nothing yet, sooner when pious, tired or in mourning (`abdication`, subjects the ruler and
 * the monastery of the realm's faith they go to, if one stands in the realm). Never a horde's.
 */
function abdication(ctx: SimContext, fam: Family, realm: number, year: number): Fate | null {
  const A = ABDICATION;
  const h = ctx.society.history;
  const id = ctx.state.realmRuler[realm]!;
  const ruler = h.characters.get(id)!;
  const age = ageAt(ruler, year);
  if (age < A.from || ctx.state.realmGovernment[realm] === GOVERNMENT.horde) return null;
  const rng = rngOfReigns(ctx);
  const has = (...traits: Trait[]): Trait | undefined =>
    traits.find((t) => ruler.traits.includes(t));
  const pious = has("pious");
  const tired = has("content", "idle");
  // Drawn before what it depends on is looked up: it nearly always fails.
  const roll = rng.next() / (A.base * habitsOf(ctx).abdication);
  const nature =
    (age >= A.old ? A.oldFactor : 1) *
    (pious !== undefined ? A.pious : 1) *
    (tired !== undefined ? A.tired : 1) *
    (has("ambitious", "greedy") !== undefined ? A.driven : 1);
  if (roll >= nature * A.mourning * A.defeat) return null;
  const kin = [fam.spouse[id]!, ...(fam.children[id] ?? [])];
  const lost = kin.find((k) => {
    const c = h.characters.get(k);
    return c !== undefined && c.died >= year - A.mourningYears && ageAt(c, c.died) >= ADULT_AGE;
  });
  const defeat = recentDefeat(ctx, realm, year);
  const events = (lost !== undefined ? A.mourning : 1) * (defeat >= 0 ? A.defeat : 1);
  if (roll >= nature * events) return null;
  fam.left.add(id);
  const heir = heirOf(ctx, realm, year);
  if (heir < 0 || fam.rules.has(heir) || ageAt(h.characters.get(heir)!, year) < ADULT_AGE) {
    fam.left.delete(id);
    return null;
  }
  const causes = [realmCondition(ctx, realm, "old-age", id)];
  const trait = pious ?? tired;
  if (trait !== undefined)
    causes.push(realmCondition(ctx, realm, "ruler-trait", TRAITS.indexOf(trait)));
  if (lost !== undefined) causes.push(realmCondition(ctx, realm, "mourning", lost));
  if (defeat >= 0) causes.push(realmCondition(ctx, realm, "defeat", year - h.wars[defeat]!.ended));
  const event = ctx.log.add({
    ...realmEvent(ctx, realm, year),
    type: "abdication",
    causes,
    effects: [],
    subjects: [
      { kind: "character", id },
      ...monasteryIn(ctx, realm).map((m) => ({ kind: "landmark" as const, id: m })),
    ],
    actor: id,
    notable: isGreat(ctx, realm),
  });
  return { out: "abdication", cause: { kind: "event", event } };
}

/** The monastery of its own faith that stands in `realm` nearest its capital; none when there is none. */
function monasteryIn(ctx: SimContext, realm: number): number[] {
  const { mesh } = ctx.world.geography;
  const seat = seatOf(ctx, realm).cell;
  const far = (cell: number): number =>
    square(mesh.x[cell]! - mesh.x[seat]!) + square(mesh.y[cell]! - mesh.y[seat]!);
  let best: { id: number; cell: number } | undefined;
  for (const l of ctx.society.history.landmarks) {
    if (l.kind !== "monastery" || l.religion !== ctx.state.realmReligion[realm]) continue;
    if (ctx.state.provinceOwner[l.province] !== realm) continue;
    if (ctx.state.landmarkState[l.id] !== LANDMARK_STANDS) continue;
    if (best === undefined || far(l.cell) < far(best.cell)) best = l;
  }
  return best === undefined ? [] : [best.id];
}
const LANDMARK_STANDS = 2;
const square = (d: number): number => d * d;

/** Births in the circle for `year`; a child is of the father's dynasty, else the mother's. */
function births(ctx: SimContext, fam: Family, year: number): void {
  const rng = rngOf(ctx);
  const chars = ctx.society.history.characters;
  const circle = circleOf(ctx, fam);
  const mothers = new Set<number>();
  for (const { id, home } of circle) {
    const spouse = spouseOf(ctx, fam, id);
    if (spouse < 0) continue;
    const wife = chars.get(id)!.sex === "female" ? id : spouse;
    const husband = wife === id ? spouse : id;
    if (mothers.has(wife) || isHeld(fam, wife) || isHeld(fam, husband)) continue;
    mothers.add(wife);
    const age = ageAt(chars.get(wife)!, year);
    if (age < BIRTH.minAge || age > BIRTH.maxAge) continue;
    const together = fam.children[wife]!.filter((k) => chars.get(k)!.father === husband).length;
    if (together >= BIRTH.maxChildren) continue;
    if (!rng.chance(age <= BIRTH.youngUntil ? BIRTH.youngChance : BIRTH.olderChance)) continue;
    const fathers = chars.get(husband)!.dynasty;
    addCharacter(ctx, fam, year, {
      sex: rng.chance(BIRTH.sonChance) ? "male" : "female",
      born: year,
      father: husband,
      mother: wife,
      dynasty: fathers >= 0 ? fathers : chars.get(wife)!.dynasty,
      people: chars.get(husband)!.people,
      birthProvince: home,
      roles: ["kin"],
    });
  }
}

/**
 * The characters system, every year after the realms: the year's deaths (a dynasty whose last
 * member dies ends, `dynasty-extinct`); then, realm by realm, the succession of a ruler who died
 * (`succession`), the end or hand-over of a regency (`regency`), or a usurpation
 * (`usurpation`), or a ruler who lays down the crown (`abdication`) or is murdered (`murder`), or a
 * year in the prison of another realm (`yearInPrison`), and in a league or a temple state the choice of its next head (`head-chosen`), after
 * nine years or when the last one died; then the births of the simulated circle (the marriage system marries). Founding rulers come
 * with their realm (`crownFounder`). Draws from the "characters" stream, and the houses, the
 * elections and the usurpations from the "dynasties" one, and the other ends of reigns from "reigns".
 */
export function createCharacterSystem(): HistorySystem {
  return {
    name: "characters",
    every: 1,
    step(ctx, year) {
      const fam = familyOf(ctx);
      const chars = ctx.society.history.characters;
      for (const id of fam.deaths.get(year) ?? []) bury(ctx, fam, id, year);
      fam.deaths.delete(year);

      const state = ctx.state;
      let shares: number[] | undefined;
      const sharesNow = (): number[] => (shares ??= unrestShares(ctx));
      for (let realm = 0; realm < state.realmAlive.length; realm++) {
        if (state.realmAlive[realm] !== 1) continue;
        const ruler = state.realmRuler[realm]!;
        if (ruler < 0) throw new Error(`characters: realm ${realm} has no ruler in year ${year}`);
        if (headChosen(state.realmGovernment[realm])) keepHead(ctx, fam, realm, year);
        else if (fam.captives.has(realm)) {
          const fate = yearInPrison(ctx, realm, year);
          if (fate !== null) succeed(ctx, fam, realm, year, fate);
          else tryUsurpation(ctx, fam, realm, year, sharesNow);
        } else if (!alive(chars.get(ruler)!))
          succeed(ctx, fam, realm, year, fateOf(ctx, fam, realm, year));
        else {
          if (state.realmRegent[realm]! >= 0) keepRegency(ctx, fam, realm, year);
          const fate =
            abdication(ctx, fam, realm, year) ?? secretMurder(ctx, realm, year, sharesNow);
          if (fate !== null) succeed(ctx, fam, realm, year, fate);
          else tryUsurpation(ctx, fam, realm, year, sharesNow);
        }
      }
      fam.fates.clear();
      births(ctx, fam, year);
    },
  };
}
