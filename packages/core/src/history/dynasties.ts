import { conceptsOf } from "../language/concepts";
import { coinName } from "../language/names";
import type { List } from "../list/list";
import type { Prng } from "../rng/prng";
import { alive, familyOf, joinDynasty, leaveDynasty, membersOf, realmEvent } from "./family";
import type { Family } from "./family";
import { armsKey, cadetArms, drawArms } from "./heraldry";
import type { SimContext } from "./simulate";
import { traitFactor } from "./traits";
import {
  ADULT_AGE,
  GOVERNMENT,
  ageAt,
  type Cause,
  type Character,
  type Culture,
  type GovernmentForm,
  type SuccessionLaw,
} from "./types";

/**
 * The law of succession of a realm of `government` whose people has `culture` and which has
 * `vassalCount` vassals, first match: a city-state elects; an empire elects with 3 vassals or
 * more, else follows agnatic primogeniture; a chiefdom follows agnatic seniority when its people
 * is at least 0.5 martial, else elects; a kingdom of a people at least 0.55 martial that herds
 * or rules from horse country (`horseCountry`, see `horseLand`) divides (partible), one at least
 * 0.55 mercantile or of farmers under 0.35 martial follows male-preference primogeniture, and
 * any other agnatic primogeniture.
 */
export function lawFor(
  culture: Culture,
  government: GovernmentForm,
  vassalCount: number,
  horseCountry = false,
): SuccessionLaw {
  switch (government) {
    case GOVERNMENT.cityState:
    case GOVERNMENT.league:
    case GOVERNMENT.temple:
    case GOVERNMENT.haven:
      return "elective";
    case GOVERNMENT.empire:
      return vassalCount >= 3 ? "elective" : "agnatic-primogeniture";
    case GOVERNMENT.chiefdom:
      return culture.martial >= 0.5 ? "agnatic-seniority" : "elective";
    case GOVERNMENT.horde:
      return "partible";
    default:
      if ((culture.subsistence === "herding" || horseCountry) && culture.martial >= 0.55) {
        return "partible";
      }
      if (culture.mercantile >= 0.55) return "male-preference";
      if (culture.subsistence === "farming" && culture.martial < 0.35) return "male-preference";
      return "agnatic-primogeniture";
  }
}

/** Whether a law lets a woman rule, so that a founding ruler may be one (chance 0.5). */
export const womenMayRule = (law: SuccessionLaw): boolean =>
  law === "male-preference" || law === "elective";

/** What the succession rules need to know of the family, as the simulation or a test holds it. */
export interface Kin {
  readonly chars: List<Character>;
  /** The children of `id`, eldest first. */
  children(id: number): readonly number[];
  /** The living members of `dynasty`, ascending. */
  members(dynasty: number): readonly number[];
  /** Who laid down a crown, and is never chosen again. */
  readonly left?: Pick<ReadonlySet<number>, "has">;
}

/** The weights of an election score. */
export const ELECTION = {
  perYear: 0.03,
  maxAge: 55,
  diligent: 0.5,
  just: 0.5,
  brave: 0.3,
  idle: -0.5,
  draw: 0.5,
} as const;

/**
 * A candidate's score in an election: 0.03 per year of age up to 55, 0.5 for diligent, 0.5 for
 * just, 0.3 for brave, -0.5 for idle, and `draw` (from [0, 1)) times 0.5.
 */
export function electionScore(c: Character, year: number, draw: number): number {
  const has = (t: Character["traits"][number]): number => (c.traits.includes(t) ? 1 : 0);
  return (
    ELECTION.perYear * Math.min(ageAt(c, year), ELECTION.maxAge) +
    ELECTION.diligent * has("diligent") +
    ELECTION.just * has("just") +
    ELECTION.brave * has("brave") +
    ELECTION.idle * has("idle") +
    ELECTION.draw * draw
  );
}

/**
 * Whether `heir` could succeed `late` under `law` without the fallback: a member of the dynasty
 * `late` ruled for (`dynasty`), a man under the agnatic and partible laws, an adult under the
 * elective one; under male-preference also a child of `late` of another house (`childOfLate`:
 * a queen's son is of his father's house, which then takes the throne).
 */
export function eligible(
  law: SuccessionLaw,
  heir: Pick<Character, "sex" | "born">,
  heirDynasty: number,
  dynasty: number,
  year: number,
  childOfLate = false,
): boolean {
  if (law === "male-preference" && childOfLate) return true;
  if (dynasty < 0 || heirDynasty !== dynasty) return false;
  switch (law) {
    case "male-preference":
      return true;
    case "elective":
      return ageAt(heir, year) >= ADULT_AGE;
    default:
      return heir.sex === "male";
  }
}

/** The eldest of `ids` (earliest born, then lowest id), -1 for none. */
function eldestOf(chars: List<Character>, ids: readonly number[]): number {
  let best = -1;
  for (const id of ids) {
    const c = chars.get(id)!;
    if (
      best < 0 ||
      c.born < chars.get(best)!.born ||
      (c.born === chars.get(best)!.born && id < best)
    ) {
      best = id;
    }
  }
  return best;
}

/**
 * The heir by primogeniture of `late` (of `dynasty`): the first one free to rule in the line of
 * the eldest son, depth first, then of the next son, and so on; with `daughters`, each one's
 * daughters follow her sons. When `late`'s own line holds nobody, the search climbs the male
 * line: the father (when free and of the dynasty), then his other children's lines.
 */
function primogeniture(
  kin: Kin,
  late: number,
  dynasty: number,
  daughters: boolean,
  free: (id: number) => boolean,
): number {
  const chars = kin.chars;
  const order = (id: number): number[] => {
    const kids = kin.children(id);
    const sons = kids.filter((k) => chars.get(k)!.sex === "male");
    return daughters ? [...sons, ...kids.filter((k) => chars.get(k)!.sex === "female")] : sons;
  };
  const search = (from: number, skip: number, depth: number): number => {
    if (depth > 12) return -1;
    for (const child of order(from)) {
      if (child === skip) continue;
      if (free(child)) return child;
      const deeper = search(child, -1, depth + 1);
      if (deeper >= 0) return deeper;
    }
    return -1;
  };
  let from = late;
  let skip = -1;
  for (let up = 0; up < 8; up++) {
    const found = search(from, skip, 0);
    if (found >= 0) return found;
    const father = chars.get(from)!.father;
    if (father < 0 || chars.get(father)!.dynasty !== dynasty) return -1;
    if (free(father)) return father;
    skip = from;
    from = father;
  }
  return -1;
}

/**
 * Who succeeds `late` under `law`, -1 when the law finds nobody; `draw` gives the election's
 * draws, one per candidate in id order. Only a living member of `late`'s dynasty can be chosen
 * (or, under male-preference, a child of `late`), and only a man under the agnatic and partible
 * laws; one who rules another realm already joins the two (a union):
 *   - agnatic seniority: the eldest adult man of the dynasty in the male line, else the eldest
 *     such man;
 *   - agnatic primogeniture and partible: the eldest son's line, depth first, sons only;
 *   - male-preference: the same with daughters after their brothers;
 *   - elective: the best `electionScore` among the dynasty's adults.
 */
export function heirUnder(
  law: SuccessionLaw,
  late: number,
  kin: Kin,
  year: number,
  draw: () => number,
): number {
  const chars = kin.chars;
  const dynasty = chars.get(late)!.dynasty;
  if (dynasty < 0) return -1;
  const free = (id: number): boolean => {
    const c = chars.get(id)!;
    const child = c.father === late || c.mother === late;
    if (kin.left?.has(id) === true) return false;
    return alive(c) && eligible(law, c, c.dynasty, dynasty, year, child);
  };
  switch (law) {
    case "agnatic-seniority": {
      const maleLine = kin.members(dynasty).filter((id) => {
        const c = chars.get(id)!;
        return free(id) && (c.father < 0 || chars.get(c.father)!.dynasty === dynasty);
      });
      const adults = maleLine.filter((id) => ageAt(chars.get(id)!, year) >= ADULT_AGE);
      return eldestOf(chars, adults.length > 0 ? adults : maleLine);
    }
    case "agnatic-primogeniture":
    case "partible":
      return primogeniture(kin, late, dynasty, false, free);
    case "male-preference":
      return primogeniture(kin, late, dynasty, true, free);
    case "elective": {
      let best = -1;
      let bestScore = -Infinity;
      for (const id of kin.members(dynasty)) {
        if (!free(id)) continue;
        const score = electionScore(chars.get(id)!, year, draw());
        if (score > bestScore) {
          best = id;
          bestScore = score;
        }
      }
      return best;
    }
  }
}

/**
 * Whether `who` is a forebear of `of`. Only those born after `who` can lead to them, so that the
 * search stays short however far back the line is known.
 */
function isForebear(chars: List<Character>, who: number, of: number): boolean {
  const { born } = chars.get(who)!;
  const line = new Set([of]);
  for (const id of line) {
    const { father, mother } = chars.get(id)!;
    for (const parent of [father, mother]) {
      if (parent === who) return true;
      if (parent >= 0 && chars.get(parent)!.born > born) line.add(parent);
    }
  }
  return false;
}

/**
 * When the law finds nobody: the nearest living blood relative of `late` (by steps through
 * parents and children, then the eldest), members of `late`'s dynasty first (the male line),
 * then anyone else (the female line); never a forebear of `late`. -1 for none within 8 steps.
 */
export function nearestRelative(kin: Kin, late: number): number {
  const chars = kin.chars;
  const dynasty = chars.get(late)!.dynasty;
  const mayFollow = (id: number): boolean =>
    alive(chars.get(id)!) && kin.left?.has(id) !== true && !isForebear(chars, id, late);
  // Without any of the dynasty left to look for, the first other relative will do.
  const isLast = dynasty < 0 || !kin.members(dynasty).some((id) => id !== late && mayFollow(id));
  const seen = new Set<number>([late]);
  let ring = [late];
  let fallback = -1;
  for (let step = 0; step < 8 && ring.length > 0; step++) {
    const next: number[] = [];
    for (const id of ring) {
      const c = chars.get(id)!;
      for (const k of [c.father, c.mother, ...kin.children(id)]) {
        if (k < 0 || seen.has(k)) continue;
        seen.add(k);
        next.push(k);
      }
    }
    const free = next.filter(mayFollow);
    const own = eldestOf(
      chars,
      free.filter((id) => dynasty >= 0 && chars.get(id)!.dynasty === dynasty),
    );
    if (own >= 0) return own;
    if (fallback < 0) fallback = eldestOf(chars, free);
    if (isLast && fallback >= 0) return fallback;
    ring = next;
  }
  return fallback;
}

/**
 * Whether `who` is a blood relative of `of` whom the heir search could reach (`nearestRelative`)
 * within `steps` steps through parents and children (8, the search's own reach, by default), and
 * no forebear of theirs.
 */
export function isBloodRelative(kin: Kin, of: number, who: number, steps = 8): boolean {
  const chars = kin.chars;
  if (who === of || who < 0 || of < 0 || isForebear(chars, who, of)) return false;
  // From both of them, the smaller circle first, until the two meet.
  const circles = [of, who].map((id) => ({ seen: new Set([id]), ring: [id] }));
  for (let step = 0; step < steps; step++) {
    circles.sort((a, b) => a.ring.length - b.ring.length);
    const [mine, theirs] = [circles[0]!, circles[1]!];
    const next: number[] = [];
    for (const id of mine.ring) {
      const c = chars.get(id)!;
      for (const k of [c.father, c.mother, ...kin.children(id)]) {
        if (k < 0 || mine.seen.has(k)) continue;
        if (theirs.seen.has(k)) return true;
        mine.seen.add(k);
        next.push(k);
      }
    }
    mine.ring = next;
  }
  return false;
}

/** A partible realm divides only with at least this many provinces per adult son. */
export const PARTITION_PROVINCES_PER_SON = 4;

/**
 * The shares of a realm of `provinces` (with the capital in `capital`) for `sons` - 1 younger
 * sons, in order: each grown by breadth-first search over the province borders (`start`,
 * `adjacency`: CSR, ascending) from the free province farthest from the capital (most border
 * steps, one cut off from it first, ties the lower id), through free provinces of the realm, to
 * `floor(provinces / sons)` provinces, or as many as it reaches. The capital's province is never
 * in a share; the eldest keeps it and every province left. Empty when the realm has fewer than
 * `PARTITION_PROVINCES_PER_SON` x `sons` provinces or there is one son.
 */
export function partitionShares(
  start: ArrayLike<number>,
  adjacency: ArrayLike<number>,
  provinces: readonly number[],
  capital: number,
  sons: number,
): number[][] {
  if (sons < 2 || provinces.length < PARTITION_PROVINCES_PER_SON * sons) return [];
  const inRealm = new Set(provinces);
  const steps = new Map<number, number>([[capital, 0]]);
  for (let ring = [capital]; ring.length > 0;) {
    const next: number[] = [];
    for (const p of ring) {
      for (let i = start[p]!; i < start[p + 1]!; i++) {
        const q = adjacency[i]!;
        if (inRealm.has(q) && !steps.has(q)) {
          steps.set(q, steps.get(p)! + 1);
          next.push(q);
        }
      }
    }
    ring = next;
  }
  const size = Math.floor(provinces.length / sons);
  const ordered = [...provinces].sort((a, b) => a - b);
  const taken = new Set<number>([capital]);
  const shares: number[][] = [];
  for (let s = 1; s < sons; s++) {
    let seed = -1;
    for (const p of ordered) {
      if (taken.has(p)) continue;
      if (seed < 0 || (steps.get(p) ?? Infinity) > (steps.get(seed) ?? Infinity)) seed = p;
    }
    if (seed < 0) break;
    const share: number[] = [seed];
    taken.add(seed);
    for (let head = 0; head < share.length && share.length < size; head++) {
      const p = share[head]!;
      for (let i = start[p]!; i < start[p + 1]! && share.length < size; i++) {
        const q = adjacency[i]!;
        if (inRealm.has(q) && !taken.has(q)) {
          taken.add(q);
          share.push(q);
        }
      }
    }
    shares.push(share.sort((a, b) => a - b));
  }
  return shares;
}

/** The weights of the yearly usurpation chance. */
export const USURP = {
  base: 0.004,
  regency: 3,
  badRuler: 2,
  unrest: 2,
  defeat: 1,
  defeatYears: 10,
} as const;

/** What raises the chance of a usurpation in a realm this year. */
export interface UsurpFactors {
  regency: boolean;
  /** The ruler is idle or harsh. */
  badRuler: boolean;
  /** The mean unrest of the realm's provinces as a share of the revolt threshold, 0 to 1. */
  unrestShare: number;
  /** The realm lost a war in the last 10 years. */
  defeat: boolean;
}

/** Whether `c` could seize a throne in `year`: alive, adult, ambitious, and never a ruler. */
export function canUsurp(c: Character, year: number): boolean {
  return (
    alive(c) &&
    ageAt(c, year) >= ADULT_AGE &&
    c.traits.includes("ambitious") &&
    !c.roles.includes("ruler")
  );
}

/**
 * The yearly chance that `c` seizes the throne: 0.004 x `traitFactor(c, "usurp")` x (1 +
 * 3 regency + 2 bad ruler + 2 unrest share + 1 recent defeat).
 */
export function usurpChance(c: Character, f: UsurpFactors): number {
  const weight =
    1 +
    USURP.regency * (f.regency ? 1 : 0) +
    USURP.badRuler * (f.badRuler ? 1 : 0) +
    USURP.unrest * f.unrestShare +
    USURP.defeat * (f.defeat ? 1 : 0);
  return USURP.base * traitFactor(c.traits, "usurp") * weight;
}

/** The chance a dynasty takes the name of its seat ("the House of <seat>") rather than a coined one. */
export const SEAT_NAME_CHANCE = 0.5;

const HOUSE_NOUNS = conceptsOf("noun", ["animal", "plant"]);
const HOUSE_ADJECTIVES = conceptsOf("adjective", ["quality", "colour"]);
const HOUSE_SINGLES = [...HOUSE_NOUNS, ...HOUSE_ADJECTIVES];

/** Three concept tuples for a coined house name: one concept, or an adjective and a noun. */
function houseTuples(rng: Prng): string[][] {
  return Array.from({ length: 3 }, () =>
    rng.chance(0.5)
      ? [rng.pick(HOUSE_SINGLES).id]
      : [rng.pick(HOUSE_ADJECTIVES).id, rng.pick(HOUSE_NOUNS).id],
  );
}

export const rngOfDynasties = (ctx: SimContext): Prng => ctx.rng("dynasties");

/** The simulation's view of the family, for the pure rules above. */
export function kinOf(ctx: SimContext, fam: Family): Kin {
  const chars = ctx.society.history.characters;
  const held = new Set([...fam.captives.values()].map((c) => c.ruler));
  return {
    chars,
    children: (id) =>
      [...(fam.children[id] ?? [])].sort(
        (a, b) => chars.get(a)!.born - chars.get(b)!.born || a - b,
      ),
    members: (d) => membersOf(fam, d),
    left: { has: (id) => fam.left.has(id) || held.has(id) },
  };
}

/** `heirUnder` for `realm`'s ruler, under the realm's law, with the election's draws. */
export function heirOf(ctx: SimContext, realm: number, year: number): number {
  const fam = familyOf(ctx);
  const late = ctx.state.realmRuler[realm]!;
  const law = ctx.society.history.realms[realm]!.law;
  const rng = rngOfDynasties(ctx);
  return heirUnder(law, late, kinOf(ctx, fam), year, () => rng.next());
}

/**
 * Moves `id` and every living descendant of theirs who is of the same dynasty into `dynasty`
 * (the branch they found).
 */
function moveLine(ctx: SimContext, fam: Family, id: number, dynasty: number): void {
  const chars = ctx.society.history.characters;
  const from = chars.get(id)!.dynasty;
  const move = (who: number): void => {
    const c = chars.get(who)!;
    if (from >= 0) leaveDynasty(fam, who, from);
    c.dynasty = dynasty;
    if (alive(c)) joinDynasty(fam, who, dynasty);
    for (const k of fam.children[who] ?? []) {
      const child = chars.get(k)!;
      if (alive(child) && child.dynasty === from) move(k);
    }
  };
  move(id);
}

/**
 * Founds a dynasty with `founder` at the capital of `realm` (`parent` >= 0 for a cadet branch of
 * that dynasty) and moves the founder's line into it. The name is the seat's with chance 0.5
 * (`nameId` -1), else coined with kind `"dynasty"` from animal, plant, colour and quality concepts
 * in the founder's people's language. The arms are new (`drawArms`, canting on the name's
 * concepts) or, for a cadet branch, the senior arms differenced (`cadetArms`). Returns its id.
 */
export function createDynasty(
  ctx: SimContext,
  founder: number,
  realm: number,
  year: number,
  parent: number,
): number {
  const fam = familyOf(ctx);
  const rng = rngOfDynasties(ctx);
  const history = ctx.society.history;
  const c = history.characters.get(founder)!;
  const seat = ctx.state.realmCapital[realm] ?? -1;
  let nameId = -1;
  let concepts: readonly string[] =
    ctx.society.names[history.settlements[seat]?.nameId ?? -1]?.concepts ?? [];
  if (seat < 0 || !rng.chance(SEAT_NAME_CHANCE)) {
    const lang = ctx.society.languages[ctx.society.peoples[c.people]!.languageId]!;
    const record = coinName(ctx.book, lang, "dynasty", houseTuples(rng), year, c.people, rng);
    nameId = record.id;
    concepts = record.concepts;
  }
  const senior = history.dynasties[parent];
  const arms =
    senior === undefined
      ? drawArms(rng, concepts, fam.armsTaken)
      : cadetArms(senior.arms, rng, fam.armsTaken);
  fam.armsTaken.add(armsKey(arms));
  const id = history.dynasties.length;
  history.dynasties.push({
    id,
    nameId,
    seat,
    founder,
    founded: year,
    parent: senior === undefined ? -1 : parent,
    extinct: -1,
    arms,
  });
  moveLine(ctx, fam, founder, id);
  return id;
}

/**
 * Logs the founding of `dynasty` in `realm`: `cadet-branch-founded` for a branch, else
 * `dynasty-founded`, caused by `cause`. Subjects: the founder, the dynasty, then the senior
 * dynasty of a branch.
 */
export function announceDynasty(
  ctx: SimContext,
  dynasty: number,
  realm: number,
  year: number,
  cause: Cause,
): void {
  const d = ctx.society.history.dynasties[dynasty]!;
  ctx.log.add({
    ...realmEvent(ctx, realm, year),
    type: d.parent >= 0 ? "cadet-branch-founded" : "dynasty-founded",
    causes: [cause],
    effects: [],
    subjects: [
      { kind: "character", id: d.founder },
      { kind: "dynasty", id: dynasty },
      ...(d.parent >= 0 ? [{ kind: "dynasty" as const, id: d.parent }] : []),
    ],
  });
}

/**
 * The death of `last` in `year` left `dynasty` with no living member: it is extinct, a
 * `dynasty-extinct` event in its seat's province caused by that death (`last-of-line`), with no
 * participant (the house's name already says its seat). Subjects: the dynasty, then `last`.
 */
export function endDynasty(ctx: SimContext, dynasty: number, last: number, year: number): void {
  const history = ctx.society.history;
  const d = history.dynasties[dynasty]!;
  d.extinct = year;
  const seat = history.settlements[d.seat];
  const c = history.characters.get(last)!;
  ctx.log.add({
    year,
    type: "dynasty-extinct",
    province: seat?.province ?? c.birthProvince,
    cell: seat?.cell ?? -1,
    realms: [],
    peoples: [],
    settlements: [],
    wars: [],
    provinces: [],
    causes: [
      {
        kind: "condition",
        code: "last-of-line",
        province: seat?.province ?? c.birthProvince,
        realm: -1,
        people: c.people,
        value: last,
      },
    ],
    effects: [],
    notable: false,
    subjects: [
      { kind: "dynasty", id: dynasty },
      { kind: "character", id: last },
    ],
  });
}
