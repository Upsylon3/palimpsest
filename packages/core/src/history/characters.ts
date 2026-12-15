import type { Prng } from "../rng/prng";
import { currentReign, insertSorted, removeSorted, type Court, type Reign } from "./court";
import type { SimContext } from "./simulate";
import { TRAIT, type Cause, type Character, type Culture } from "./types";

/** Nobody marries, commands or rules in their own name before this age. */
export const ADULT_AGE = 16;

/** The epithets a ruler can earn, by index (`Character.epithet`). */
export const EPITHETS = [
  "the Usurper",
  "the Conqueror",
  "the Cruel",
  "the Just",
  "the Old",
  "the Young",
] as const;

/** The four pairs of opposite traits. */
const PAIRS = [
  [TRAIT.ambitious, TRAIT.content],
  [TRAIT.capable, TRAIT.inept],
  [TRAIT.brave, TRAIT.craven],
  [TRAIT.just, TRAIT.cruel],
] as const;
/** The chance a parent's trait passes to a child whose pair is still free. */
export const TRAIT_INHERITANCE = 0.3;
/** How far a people's martial (bravery) or mercantile (contentment) bends the side of a pair. */
export const CULTURE_TILT = 0.3;
/** The chance a child is named after a same-sex ancestor of its dynasty. */
export const ANCESTOR_NAME = 0.4;
/** Conquests in one reign that make a conqueror. */
const CONQUEROR_CONQUESTS = 3;

export function ageOf(c: Character, year: number): number {
  return year - c.born;
}

export function isAdult(c: Character, year: number): boolean {
  return ageOf(c, year) >= ADULT_AGE;
}

export function hasTrait(c: Character, bit: number): boolean {
  return (c.traits & bit) !== 0;
}

const pairOf = (bit: number): number => PAIRS.findIndex(([a, b]) => a === bit || b === bit);

/**
 * Two traits from two different pairs. First each trait of the parents (father's, then
 * mother's, bits ascending) passes with 0.3 while its pair is free; then free pairs are drawn
 * uniformly until there are two. The side within a drawn pair is even, except that a martial
 * people leans brave (`0.5 + 0.3 x (martial - 0.5)`) and a mercantile one content.
 */
export function drawTraits(rng: Prng, culture: Culture, parents: readonly Character[]): number {
  let traits = 0;
  const taken = [false, false, false, false];
  let count = 0;
  for (const parent of parents) {
    for (const [a, b] of PAIRS) {
      for (const bit of [a, b]) {
        if (count >= 2 || (parent.traits & bit) === 0) continue;
        const pair = pairOf(bit);
        if (taken[pair]) continue;
        if (!rng.chance(TRAIT_INHERITANCE)) continue;
        traits |= bit;
        taken[pair] = true;
        count++;
      }
    }
  }
  while (count < 2) {
    const free = [0, 1, 2, 3].filter((p) => !taken[p]);
    const pair = rng.pick(free);
    const [first, second] = PAIRS[pair]!;
    let firstChance = 0.5;
    if (first === TRAIT.brave) firstChance += CULTURE_TILT * (culture.martial - 0.5);
    if (first === TRAIT.ambitious) firstChance -= CULTURE_TILT * (culture.mercantile - 0.5);
    traits |= rng.chance(firstChance) ? first : second;
    taken[pair] = true;
    count++;
  }
  return traits;
}

/** The fields a new character is created with. */
export interface NewCharacter {
  female: boolean;
  /** Its dynasty, -1 when `foundDynasty` will give it one. */
  dynasty: number;
  father: number;
  mother: number;
  people: number;
  born: number;
  /** A given name chosen by the caller; drawn when absent. */
  nameId?: number;
}

/**
 * A given name: with 0.4 that of the nearest same-sex ancestor in the child's dynasty (the
 * parent, then the grandparents through the father, then through the mother), else a uniform
 * pick from the stock of the child's people.
 */
export function chooseGivenName(ctx: SimContext, c: NewCharacter, rng: Prng): number {
  const all = ctx.society.history.characters;
  const people = ctx.society.peoples[c.people]!;
  const stock = c.female ? people.givenNames.female : people.givenNames.male;
  if (rng.chance(ANCESTOR_NAME) && c.dynasty >= 0) {
    const parents = [c.father, c.mother].filter((p) => p >= 0).map((p) => all[p]!);
    const grandparents = parents.flatMap((p) =>
      [p.father, p.mother].filter((g) => g >= 0).map((g) => all[g]!),
    );
    for (const a of [...parents, ...grandparents]) {
      if (a.female === c.female && a.dynasty === c.dynasty) return a.nameId;
    }
  }
  return rng.pick(stock);
}

/**
 * Creates a character, drawing only from the `characters` stream (its traits, then its name
 * unless given), adds it to the living and to its dynasty's count, and returns its id. It
 * records no event: a birth is told by the life system, an adult entrant by the event that
 * brings them in.
 */
export function createCharacter(ctx: SimContext, court: Court, c: NewCharacter): number {
  const rng = ctx.rng("characters");
  const h = ctx.society.history;
  const parents = [c.father, c.mother].filter((p) => p >= 0).map((p) => h.characters[p]!);
  const traits = drawTraits(rng, ctx.society.peoples[c.people]!.culture, parents);
  const nameId = c.nameId ?? chooseGivenName(ctx, c, rng);
  const id = h.characters.length;
  h.characters.push({
    id,
    nameId,
    female: c.female,
    regnal: 0,
    epithet: -1,
    dynasty: c.dynasty,
    father: c.father,
    mother: c.mother,
    people: c.people,
    born: c.born,
    died: -1,
    deathEvent: -1,
    traits,
  });
  insertSorted(court.living, id);
  if (c.dynasty >= 0)
    court.livingMembers.set(c.dynasty, (court.livingMembers.get(c.dynasty) ?? 0) + 1);
  return id;
}

/** True if a cause is the condition `code`. */
const cites = (causes: readonly Cause[], code: string): boolean =>
  causes.some((c) => c.kind === "condition" && c.code === code);

/** What one reign did, read from the realm's events after the one that began it. */
function reignRecord(
  ctx: SimContext,
  r: Reign,
  end: number,
): { conquests: number; revolts: number; cruelRevolts: number } {
  const events = ctx.log.events;
  const out = { conquests: 0, revolts: 0, cruelRevolts: 0 };
  for (let i = r.startEvent + 1; i < events.length; i++) {
    const e = events[i]!;
    if (e.year > end) break;
    if (!e.realms.includes(r.realm)) continue;
    if (e.type === "province-conquered" && e.realms[0] === r.realm) out.conquests++;
    if (e.type === "revolt") {
      out.revolts++;
      if (cites(e.causes, "cruel-rule")) out.cruelRevolts++;
    }
  }
  return out;
}

/** The epithet a ruler earns at death from the record, as an index into EPITHETS, or -1. */
function epithetOf(ctx: SimContext, court: Court, c: Character, year: number): number {
  const reigns: readonly Reign[] = court.reigns.get(c.id) ?? [];
  if (reigns.length === 0) return -1;
  const endOf = (r: Reign): number => (r.end < 0 ? year : r.end);
  if (reigns.some((r) => ctx.log.events[r.startEvent]?.type === "usurpation")) return 0;
  const records = reigns.map((r) => reignRecord(ctx, r, endOf(r)));
  if (records.some((x) => x.conquests >= CONQUEROR_CONQUESTS)) return 1;
  if (hasTrait(c, TRAIT.cruel) && records.some((x) => x.cruelRevolts > 0)) return 2;
  if (
    hasTrait(c, TRAIT.just) &&
    reigns.some((r, i) => endOf(r) - r.start >= 10 && records[i]!.revolts === 0)
  ) {
    return 3;
  }
  if (reigns.some((r) => endOf(r) - r.start >= 40) || ageOf(c, year) >= 70) return 4;
  if (currentReign(court, c.id) !== undefined && ageOf(c, year) < 25) return 5;
  return -1;
}

/**
 * Records the death of a living character in `year`: their `died` and `deathEvent`, their
 * epithet (rulers only, the first that holds: the Usurper, the Conqueror, the Cruel, the Just,
 * the Old, the Young), the end of their reign and of their marriage, and a `character-died`
 * event at `place` with `causes` (notable for a reigning ruler of a living realm, or a death in
 * battle). When the last living member of a dynasty dies, a `dynasty-extinct` event follows,
 * caused by the death (notable if the dynasty ever ruled), and the dynasty's `extinct` is set.
 * Returns the death event's id.
 */
export function recordDeath(
  ctx: SimContext,
  court: Court,
  character: number,
  year: number,
  causes: Cause[],
  place: { province: number; cell: number },
): number {
  const h = ctx.society.history;
  const c = h.characters[character]!;
  if (c.died >= 0) throw new Error(`recordDeath: character ${character} is already dead`);
  const reign = currentReign(court, character);
  const realmAlive = reign !== undefined && ctx.state.realmAlive[reign.realm] === 1;
  const inBattle = causes.some(
    (k) => k.kind === "event" && ctx.log.events[k.event]?.type === "battle",
  );
  c.epithet = epithetOf(ctx, court, c, year);
  if (reign !== undefined) reign.end = year;

  const event = ctx.log.add({
    year,
    type: "character-died",
    province: place.province,
    cell: place.cell,
    realms: reign !== undefined ? [reign.realm] : [],
    peoples: [],
    settlements: [],
    wars: [],
    provinces: place.province >= 0 ? [place.province] : [],
    characters: [character],
    dynasties: c.dynasty >= 0 ? [c.dynasty] : [],
    causes,
    effects: [],
    notable: realmAlive || inBattle,
  });
  c.died = year;
  c.deathEvent = event;
  removeSorted(court.living, character);

  const marriage = court.marriageOf.get(character) ?? -1;
  if (marriage >= 0) {
    const m = h.marriages[marriage]!;
    m.ended = year;
    court.marriageOf.set(m.husband, -1);
    court.marriageOf.set(m.wife, -1);
  }

  if (c.dynasty >= 0) {
    const left = (court.livingMembers.get(c.dynasty) ?? 0) - 1;
    court.livingMembers.set(c.dynasty, left);
    if (left === 0) {
      ctx.log.add({
        year,
        type: "dynasty-extinct",
        province: place.province,
        cell: place.cell,
        realms: [],
        peoples: [],
        settlements: [],
        wars: [],
        provinces: place.province >= 0 ? [place.province] : [],
        characters: [character],
        dynasties: [c.dynasty],
        causes: [{ kind: "event", event }],
        effects: [],
        notable: court.ruled.has(c.dynasty),
      });
      h.dynasties[c.dynasty]!.extinct = year;
    }
  }
  return event;
}
