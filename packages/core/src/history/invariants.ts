import { ASK_RULES, asksAt, differenceOf, quarrelOf, sameThing } from "./asks";
import { CULTURE } from "./culture";
import { GOODS } from "./goods";
import { legsIn } from "./roads";
import { INNOVATIONS, eraYear, requirementsMet } from "./innovations";
import {
  NAME_UNIQUENESS,
  foldName,
  isPlaced,
  localNamesAt,
  namesApart,
  type NameRecord,
} from "../language/names";
import { PRISON } from "./captivity";
import { captivities } from "./held";
import { BIRTH } from "./characters";
import { eligible } from "./dynasties";
import { closeKin } from "./family";
import { HORDE_RULES } from "./hordes";
import { armsKey } from "./heraldry";
import type { InvariantViolation, World } from "../world/types";
import { effectiveCapacity } from "./demography";
import type { Reckoning } from "./economy";
import { checkMeetings } from "./meetings";
import { SNAPSHOT_INTERVAL } from "./simulate";
import { PLAGUE } from "./plague";
import { landGives } from "./prizes";
import { applyEffects, stateAt, type YearState } from "./state";
import {
  ADULT_AGE,
  ASKS,
  GOVERNMENT,
  SUCCESSION_LAWS,
  WALL_KINDS,
  ageAt,
  aliveAt,
  warSides,
  type HistoryEvent,
  type Reign,
  type Snapshot,
  type WallKind,
} from "./types";
import { WAR_RULES } from "./war";

/** Most violations listed per code, so a broken world does not produce thousands. */
const MAX_PER_CODE = 20;
/** A province may hold this many times what it feeds before it counts as overfed. */
const OVERFED_FACTOR = 1.05;

/**
 * Checks the properties every simulated history must have, on top of the geography's. An empty
 * result means the history is consistent. The codes:
 *
 * - `event-order`: event ids are dense and ascend with the index, years never go back and stay
 *   within [0, years].
 * - `cause-forward`: a cause on an event that is not an earlier one.
 * - `cause-missing`: an event with no cause, or a condition naming a province, realm or people
 *   that does not exist.
 * - `capital-outside`: at a snapshot, a living realm whose capital is not a living settlement in
 *   a province the realm owns (a capital may be -1 only inside a year, never at a snapshot).
 * - `owner-dead-realm`: at a snapshot, a province owned by a realm that is not alive; or an event
 *   that involves a realm after the event that ended it (but for the overlord, second, of a
 *   `vassal-freed` event that its fall caused).
 * - `actor-out-of-life`: an event that names a realm, settlement or war outside its lifetime
 *   (inclusive of its first and last year), or a people before it was founded.
 * - `province-overfed`: at a snapshot, a province holding more than 1.05 times what it feeds.
 * - `settlement-outside`: a settlement whose cell is not a land cell of its province.
 * - `replay-mismatch`: a snapshot that replaying the effects from the year-0 snapshot does not
 *   reproduce (or snapshot arrays of the wrong length).
 * - `name-unique`: two names with the same text (case and diacritics folded) where one must be
 *   unique in the world (`NAME_UNIQUENESS`), two places with the same text less than 1 000 km
 *   apart, more than three places with one text, or name ids that are not dense.
 * - `name-language`: a settlement or province name whose language does not belong to the people
 *   holding the province when it was coined (`Settlement.people` is the founding people; the
 *   people of a province now is `provincePeople`), or any feature name whose language is not its
 *   coining people's.
 * - `war-shape`: a war that does not match its log (one declaration, one peace, battles and
 *   conquests between its two realms, years in order).
 * - `snapshot-years`: snapshots not at 0, every 50 years and at `historyYears`.
 * - `actor-minor`, `actor-dead`: an event decided by a character who was under 16, or not alive,
 *   in its year.
 * - `ruler-dead`: a ruler effect naming a character not alive in the event's year, or a living
 *   realm whose ruler is not alive at the end of a year.
 * - `realm-without-ruler`: a living realm with no ruler at the end of a year.
 * - `regent-needed`: at the end of a year, a living realm whose ruler is under 16 without a living
 *   adult regent.
 * - `reign-overlap`: two reigns of one realm that overlap (one starts before the other ends), or
 *   more than one reign still open.
 * - `reign-end`: a reign that is over without a word of how it ended, one still open that has one,
 *   or one that ended with its ruler's death though the ruler lived on.
 * - `crown-laid-down`: a ruler who laid down a crown and reigns again, or marries.
 * - `captivity-endless`: a ruler held for more than `PRISON.years`.
 * - `captive-acts`: a prisoner who decides an event, leads a battle, marries, begets or bears a
 *   child, begins a landmark or takes another throne.
 * - `captive-ungoverned`: the realm of a prisoner without a living regent of age.
 * - `birth-mother-age`, `birth-after-mother-death`: a child born to a mother under 16 or over 45,
 *   or after she died.
 * - `succession-ineligible`: a succession whose heir the realm's law (its `law` cause) does not
 *   allow (`eligible`: of the late ruler's dynasty, a man under the agnatic and partible laws, an
 *   adult under the elective one), when the event does not cite `no-heir`; or one that cites
 *   neither.
 * - `dynasty-extinct-early`: a dynasty marked extinct while one of its members still lived.
 * - `arms-duplicate`: two dynasties with the same arms.
 * - `marriage-minor`, `marriage-of-dead`: a marriage with a partner under 16, or not alive, in its
 *   year.
 * - `marriage-kin`: a marriage of two people of whom one is the other's child, or who share a
 *   parent.
 * - `bigamy`: a marriage that begins before an earlier one of the same partner has ended.
 * - `union-cycle`: a realm inheriting, in a year, a realm that has already inherited it that year.
 * - `route-endpoint-dead`: a route open in a year after one of its markets was abandoned.
 * - `wealth-negative`: a snapshot holding a realm's wealth below 0 (or not a number).
 * - `goal-too-large`: a war aiming at more than `WAR_RULES.goalProvinces` provinces, or
 *   `HORDE_RULES.goal` for a realm that is or was a horde.
 * - `overlord-dead`: at the end of a year, a realm with an overlord where either is not alive.
 * - `vassal-cycle`: at the end of a year, a realm above itself in its chain of overlords.
 * - `ally-at-war-with-ally`: at the end of a year, two realms allied by a treaty in force on
 *   opposite sides of a war on.
 * - `name-history-order`: a settlement whose names do not start with its founding name in its
 *   founding year and then ascend by year, a later name not coined that year, or a snapshot
 *   whose `settlementName` is not the name it went by then.
 * - `assimilated-early`: a province assimilated before its realm had held it `CULTURE.heldYears`.
 * - `innovation-before-era`: an innovation taken up before its era, or a first appearance that
 *   does not match the first event of it.
 * - `innovation-missing-requirement`: a realm taking up an innovation without what it requires.
 * - `landmark-transition`: a landmark changing state other than building → standing ⇄ damaged →
 *   ruined, or whose years or final state disagree with its events.
 * - `landmark-before-builder`: a landmark begun outside its builder's life or reign.
 * - `landmark-course`: a canal that does not run from cell to cell out of its province, or another
 *   landmark that has a course.
 * - `place-event`: a siege or a sack that is not by one side of its war against the other, holding
 *   the place; a raid on the raiders' own land, or on a place outside the province it names; damage to none or more than all of a settlement's houses, or that left more people
 *   than there were; walls weaker than the last, or not of the same ring or the next; a market in
 *   a province that has one; or any of these, or a quarter, in a settlement not standing.
 * - `not-met`: something that passed on a planet between two lands before it could
 *   (`checkMeetings`).
 *
 * The state checks run at every snapshot, so the last one is the final state.
 */
export function checkHistoryInvariants(world: World): InvariantViolation[] {
  const out: InvariantViolation[] = [];
  const counts = new Map<string, number>();
  const add = (code: string, message: string): void => {
    const seen = counts.get(code) ?? 0;
    counts.set(code, seen + 1);
    if (seen >= MAX_PER_CODE) return;
    out.push({ code, message });
  };

  const society = world.society;
  const h = society.history;
  const { events, snapshots, settlements, realms, wars } = h;
  const peoples = society.peoples;
  const provinces = world.provinces.provinces;
  const P = provinces.length;
  const R = realms.length;
  const S = settlements.length;
  const W = wars.length;
  const N = peoples.length;
  const T = h.routes.length;
  const D = h.treaties.length;
  const E = h.epidemics.length;

  // snapshot-years
  const wanted: number[] = [];
  for (let y = 0; y < h.years; y += SNAPSHOT_INTERVAL) wanted.push(y);
  wanted.push(h.years);
  const have = snapshots.map((s) => s.year);
  if (have.length !== wanted.length || have.some((y, i) => y !== wanted[i])) {
    add(
      "snapshot-years",
      `snapshots are at years ${have.join(", ")}, wanted every ${SNAPSHOT_INTERVAL} from 0 and ${h.years}`,
    );
  }

  // event-order and the causes
  for (let i = 0; i < events.length; i++) {
    const e = events.get(i)!;
    if (e.id !== i) add("event-order", `event at index ${i} has id ${e.id}`);
    if (!Number.isInteger(e.year) || e.year < 0 || e.year > h.years) {
      add("event-order", `event ${i} is in year ${e.year}, outside 0 to ${h.years}`);
    }
    if (i > 0 && e.year < events.year(i - 1)) {
      add("event-order", `event ${i} (year ${e.year}) comes before event ${i - 1}`);
    }
    if (e.causes.length === 0) add("cause-missing", `${e.type} event ${i} has no cause`);
    for (const c of e.causes) {
      if (c.kind === "event") {
        if (!(Number.isInteger(c.event) && c.event >= 0 && c.event < i)) {
          add("cause-forward", `${e.type} event ${i} has a cause on event ${c.event}`);
        }
      } else if (
        !(c.province >= -1 && c.province < P) ||
        !(c.realm >= -1 && c.realm < R) ||
        !(c.people >= -1 && c.people < N)
      ) {
        add("cause-missing", `${e.type} event ${i}: condition ${c.code} names a missing entity`);
      }
    }
  }

  // Who may take part, and when.
  const fell = new Map<number, number>();
  for (const e of events) {
    if (e.type === "realm-fell" && e.realms[0] !== undefined && !fell.has(e.realms[0])) {
      fell.set(e.realms[0], e.id);
    }
  }
  const outOfLife = (e: HistoryEvent, what: string, id: number, why: string): void =>
    add("actor-out-of-life", `${e.type} event ${e.id} (year ${e.year}) names ${what} ${id} ${why}`);
  for (const e of events) {
    e.realms.forEach((r, i) => {
      const realm = realms[r];
      if (realm === undefined) outOfLife(e, "realm", r, "which does not exist");
      else if (e.year < realm.founded) outOfLife(e, "realm", r, `before it was founded`);
      else if (realm.ended >= 0 && e.year > realm.ended) outOfLife(e, "realm", r, "after it fell");
      const end = fell.get(r);
      const freedBy = (event: number): boolean =>
        e.type === "vassal-freed" &&
        i === 1 &&
        e.causes.some((c) => c.kind === "event" && c.event === event);
      if (end !== undefined && e.id > end && !freedBy(end)) {
        add(
          "owner-dead-realm",
          `${e.type} event ${e.id} involves realm ${r}, which fell in event ${end}`,
        );
      }
    });
    for (const f of e.effects) {
      if (f.kind === "owner" && f.realm >= 0) {
        const end = fell.get(f.realm);
        if (end !== undefined && e.id > end) {
          add(
            "owner-dead-realm",
            `${e.type} event ${e.id} gives a province to dead realm ${f.realm}`,
          );
        }
      }
    }
    for (const id of e.settlements) {
      const s = settlements[id];
      if (s === undefined) outOfLife(e, "settlement", id, "which does not exist");
      else if (e.year < s.founded) outOfLife(e, "settlement", id, "before it was founded");
      else if (s.abandoned >= 0 && e.year > s.abandoned) {
        outOfLife(e, "settlement", id, "after it was abandoned");
      }
    }
    for (const id of e.wars) {
      const w = wars[id];
      if (w === undefined) outOfLife(e, "war", id, "which does not exist");
      else if (e.year < w.started) outOfLife(e, "war", id, "before it began");
      else if (w.ended >= 0 && e.year > w.ended) outOfLife(e, "war", id, "after it ended");
    }
    for (const id of e.peoples) {
      const p = peoples[id];
      if (p === undefined) outOfLife(e, "people", id, "which does not exist");
      else if (e.year < p.founded) outOfLife(e, "people", id, "before it was founded");
    }
  }

  // settlement-outside
  const provinceOf = world.provinces.provinceOf;
  const isLand = world.geography.isLand;
  settlements.forEach((s, i) => {
    if (s.id !== i) add("settlement-outside", `settlement at index ${i} has id ${s.id}`);
    if (!(s.province >= 0 && s.province < P)) {
      add(
        "settlement-outside",
        `settlement ${i} is in province ${s.province}, which does not exist`,
      );
    } else if (!(s.cell >= 0 && s.cell < provinceOf.length) || provinceOf[s.cell] !== s.province) {
      add(
        "settlement-outside",
        `settlement ${i} stands on cell ${s.cell}, outside province ${s.province}`,
      );
    } else if (isLand[s.cell] !== 1) {
      add("settlement-outside", `settlement ${i} stands on cell ${s.cell}, which is not dry land`);
    }
    if (s.abandoned >= 0 && s.abandoned < s.founded) {
      add("settlement-outside", `settlement ${i} was abandoned before it was founded`);
    }
  });

  // name-unique
  const byText = new Map<string, number[]>();
  const local = (n: NameRecord): boolean => NAME_UNIQUENESS[n.kind] === "local" && isPlaced(n);
  society.names.forEach((n, i) => {
    if (n.id !== i) add("name-unique", `name at index ${i} has id ${n.id}`);
    if (NAME_UNIQUENESS[n.kind] === "none") return;
    const key = foldName(n.text);
    const twins = byText.get(key) ?? [];
    const { repeat, most } = localNamesAt(n);
    for (const j of twins) {
      const o = society.names[j]!;
      const apart = local(n) && local(o) && namesApart(n, o) >= repeat;
      if (!apart) add("name-unique", `names ${j} and ${i} are both "${n.text}"`);
    }
    if (twins.length >= most) {
      add("name-unique", `${twins.length + 1} names are "${n.text}"`);
    }
    byText.set(key, [...twins, i]);
  });

  // The snapshots must have the shape the replay needs before it can be compared.
  const L = h.landmarks.length;
  const shapeOk =
    snapshots.length > 0 && snapshots.every((s) => sized(s, P, S, R, W, N, T, D, E, L));
  if (!shapeOk) {
    add("replay-mismatch", "a snapshot has arrays of the wrong length, or there is no snapshot");
  }

  if (shapeOk) {
    // `effectiveCapacity` needs only the world and its society, which a finished world has.
    const ctx = { world, society };
    for (const s of snapshots) checkSnapshot(world, ctx, s, add);
    replay(world, add);
    checkRulers(world, add);
    checkDiplomacy(world, add);
    checkReligions(world, add);
    checkAsks(world, add);
  }

  checkWars(world, add);
  checkCharacters(world, add);
  checkCaptives(world, add);
  checkDynasties(world, add);
  checkMarriages(world, add);
  checkRoutes(world, add);
  checkEpidemics(world, add);
  checkCulture(world, add);
  checkInnovations(world, add);
  checkLandmarks(world, add);
  checkBooks(world, add);
  checkTreasures(world, add);
  checkMeetings(world, add);
  return out;
}

/**
 * `book-copies`: a book whose author was not alive when it was written, whose first copy is not the
 * author's own, with two copies in one place at once or a copy in a place that did not stand, or
 * that is lost while a copy is left (or the other way round).
 */
function checkBooks(world: World, add: Add): void {
  const h = world.society.history;
  for (const b of h.books) {
    const wrong = (what: string): void => add("book-copies", `book ${b.id} ${what}`);
    const by = h.characters.get(b.author);
    if (by === undefined || by.born > b.year || (by.died >= 0 && by.died < b.year))
      wrong(`was written in ${b.year} by someone who was not alive`);
    const own = b.copies[0];
    if (own?.settlement !== b.settlement || own.from !== b.year) wrong("has no copy of its author");
    for (const [i, c] of b.copies.entries()) {
      const place = h.settlements[c.settlement]!;
      const end = c.until < 0 ? h.years : c.until;
      if (c.from < place.founded || (place.abandoned >= 0 && place.abandoned < end))
        wrong(`has a copy in a place that does not stand (${c.settlement})`);
      if (b.copies.some((o, j) => j > i && o.settlement === c.settlement && o.from < end))
        wrong(`has two copies in one place (${c.settlement})`);
    }
    if (b.lost >= 0 !== b.copies.every((c) => c.until >= 0)) wrong("is lost or not, but not both");
  }
}

/**
 * `treasure-way`: a treasure that lies in two places at once or in one that does not stand, that
 * came there by an event of another year, or that is gone for good and lies somewhere all the same.
 */
function checkTreasures(world: World, add: Add): void {
  const h = world.society.history;
  for (const t of h.treasures) {
    const wrong = (what: string): void => add("treasure-way", `treasure ${t.id} ${what}`);
    if (t.stays[0]?.how !== "made" || t.stays[0].from !== t.made) wrong("was not made");
    for (const [i, s] of t.stays.entries()) {
      const place = h.settlements[s.settlement]!;
      const end = s.until < 0 ? h.years : s.until;
      const next = t.stays[i + 1];
      if (s.from < place.founded || (place.abandoned >= 0 && place.abandoned < end))
        wrong(`lies in a place that does not stand (${s.settlement})`);
      if (end < s.from || (next !== undefined && (s.until < 0 || next.from < s.until)))
        wrong(`is in two places in ${s.from}`);
      if (h.events.get(s.event)?.year !== s.from) wrong(`moves in ${s.from} by event ${s.event}`);
    }
    if (t.ended >= 0 && t.stays.at(-1)!.until !== h.events.get(t.ended)?.year)
      wrong("is gone for good and lies somewhere");
  }
}

/** The states a landmark may move to from each state (0 none, 1 building, 2 standing, 3 damaged, 4 ruined). */
const LANDMARK_MOVES: readonly (readonly number[])[] = [[1], [2, 4], [3, 4], [2, 4], []];

/**
 * `landmark-transition`: a landmark that moves other than none → building → standing ⇄ damaged
 * → ruined (a work abandoned while building, or one standing in an abandoned town, may go
 * straight to ruin; a ruin is final), whose `built` or `ruined` year is not that of its event, or
 * whose final state is not that of the last snapshot. `landmark-before-builder`: a landmark begun
 * outside its builder realm's life, or by a character who did not rule it that year.
 */
function checkLandmarks(world: World, add: Add): void {
  const h = world.society.history;
  const state = h.landmarks.map(() => 0);
  const built = h.landmarks.map(() => -1);
  const ruined = h.landmarks.map(() => -1);
  for (const e of h.events) {
    for (const f of e.effects) {
      if (f.kind !== "landmark") continue;
      const from = state[f.landmark];
      if (from === undefined) {
        add("landmark-transition", `event ${e.id}: landmark ${f.landmark} does not exist`);
        continue;
      }
      if (!LANDMARK_MOVES[from]!.includes(f.state)) {
        add(
          "landmark-transition",
          `event ${e.id}: landmark ${f.landmark} went from state ${from} to ${f.state}`,
        );
      }
      if (f.state === 2 && from === 1) built[f.landmark] = e.year;
      if (f.state === 4) ruined[f.landmark] = e.year;
      state[f.landmark] = f.state;
    }
  }
  const last = h.snapshots.at(-1);
  h.landmarks.forEach((l, i) => {
    if (l.built !== built[i] || l.ruined !== ruined[i]) {
      add(
        "landmark-transition",
        `landmark ${i}: built ${l.built} and ruined ${l.ruined}, but its events say ${built[i]} and ${ruined[i]}`,
      );
    }
    if (last !== undefined && last.landmarkState[i] !== state[i]) {
      add(
        "landmark-transition",
        `landmark ${i}: state ${last.landmarkState[i]} at the present, but its events end at ${state[i]}`,
      );
    }
    const { neighborStart, neighborList } = world.geography.mesh;
    const isJoined = l.course.every((c, k) => {
      const next = l.course[k + 1];
      return (
        next === undefined ||
        neighborList.subarray(neighborStart[c]!, neighborStart[c + 1]!).includes(next)
      );
    });
    const isCourse = isJoined && world.provinces.provinceOf[l.course[0] ?? -1] === l.province;
    if (l.kind === "canal" ? !isCourse || l.course.length < 2 : l.course.length > 0)
      add("landmark-course", `landmark ${i}: a ${l.kind} that runs through ${l.course.join()}`);
    const realm = h.realms[l.builder];
    if (
      realm === undefined ||
      l.begun < realm.founded ||
      (realm.ended >= 0 && l.begun > realm.ended)
    ) {
      add(
        "landmark-before-builder",
        `landmark ${i} was begun in ${l.begun}, outside the life of realm ${l.builder}`,
      );
    }
    const ruled = h.reigns.some(
      (r) =>
        r.realm === l.builder &&
        r.ruler === l.builderCharacter &&
        r.start <= l.begun &&
        (r.end < 0 || r.end >= l.begun),
    );
    if (!ruled) {
      add(
        "landmark-before-builder",
        `landmark ${i} was begun in ${l.begun} by character ${l.builderCharacter}, who did not rule realm ${l.builder} then`,
      );
    }
  });
}

/**
 * `innovation-before-era`: a realm taking up an innovation before its era (`eraYear`), or its
 * first appearance not recorded as the first event of it. `innovation-missing-requirement`: a
 * realm taking up an innovation without knowing what it requires, replaying the effects in order.
 */
function checkInnovations(world: World, add: Add): void {
  const h = world.society.history;
  const years = world.settings.historyYears;
  const bits = new Map<number, number>();
  const first = new Map<number, number>();
  for (const e of h.events) {
    for (const f of e.effects) {
      if (f.kind !== "innovation") continue;
      const def = INNOVATIONS[f.innovation];
      if (def === undefined) {
        add("innovation-before-era", `event ${e.id}: innovation ${f.innovation} is unknown`);
        continue;
      }
      if (eraYear(e.year, years) < def.era) {
        add(
          "innovation-before-era",
          `event ${e.id}: realm ${f.realm} took up ${def.id} in year ${e.year}, before era ${def.era}`,
        );
      }
      const known = bits.get(f.realm) ?? 0;
      if (!requirementsMet(known, f.innovation)) {
        add(
          "innovation-missing-requirement",
          `event ${e.id}: realm ${f.realm} took up ${def.id} without ${def.requires.join(", ")}`,
        );
      }
      bits.set(f.realm, known | (1 << f.innovation));
      if (!first.has(f.innovation)) first.set(f.innovation, e.year);
    }
  }
  h.innovations.forEach((r, i) => {
    const kept = INNOVATIONS[i]?.secret === true && r.year >= 0;
    if (r.out >= 0 && (!kept || r.out < r.year)) {
      add("innovation-before-era", `innovation ${i} was a secret until ${r.out}`);
    }
    if ((first.get(i) ?? -1) !== r.year) {
      add(
        "innovation-before-era",
        `innovation ${i} first appeared in ${r.year}, but its first event is in ${first.get(i) ?? -1}`,
      );
    }
  });
}

/** `name-history-order` and `assimilated-early` (see `checkHistoryInvariants`). */
function checkCulture(world: World, add: Add): void {
  const h = world.society.history;
  const names = world.society.names;
  for (const s of h.settlements) {
    const first = s.names[0];
    if (first === undefined || first.nameId !== s.nameId || first.year !== s.founded) {
      add("name-history-order", `settlement ${s.id} does not start with its founding name`);
      continue;
    }
    s.names.forEach((n, i) => {
      if (i === 0) return;
      if (n.year < s.names[i - 1]!.year || names[n.nameId]?.coinedYear !== n.year) {
        add(
          "name-history-order",
          `settlement ${s.id}: name ${i} (${n.nameId}) taken in ${n.year} is out of order`,
        );
      }
    });
  }
  for (const snap of h.snapshots) {
    for (const s of h.settlements) {
      if (s.founded > snap.year) continue;
      let then = s.nameId;
      for (const n of s.names) if (n.year <= snap.year) then = n.nameId;
      if (snap.settlementName[s.id] !== then) {
        add(
          "name-history-order",
          `snapshot ${snap.year}: settlement ${s.id} goes by ${snap.settlementName[s.id]}, not its name then`,
        );
        break;
      }
    }
  }
  // The year each province last changed owner, replaying the owner effects in order.
  const since = new Map<number, number>();
  for (const e of h.events) {
    if (e.type === "province-assimilated") {
      const held = since.get(e.province);
      if (held === undefined || e.year - held < CULTURE.heldYears) {
        add(
          "assimilated-early",
          `event ${e.id}: province ${e.province} assimilated in ${e.year}, held since ${held ?? "never"}`,
        );
      }
    }
    for (const f of e.effects) if (f.kind === "owner") since.set(f.province, e.year);
  }
}

/**
 * `epidemic-overlap-province`: a province sick with two epidemics in the same year, or one whose
 * infections do not fit its epidemic (lists of different lengths, a year outside its run).
 */
function checkEpidemics(world: World, add: Add): void {
  const h = world.society.history;
  const sick = new Map<number, [number, number, number][]>();
  for (const e of h.epidemics) {
    const last = e.ended >= 0 ? e.ended : h.years;
    if (e.provinces.length !== e.infected.length) {
      add(
        "epidemic-overlap-province",
        `epidemic ${e.id} lists ${e.provinces.length} provinces and ${e.infected.length} years`,
      );
      continue;
    }
    e.provinces.forEach((p, i) => {
      const from = e.infected[i]!;
      if (from < e.began || from > last) {
        add(
          "epidemic-overlap-province",
          `epidemic ${e.id} infected province ${p} in ${from}, outside ${e.began} to ${last}`,
        );
      }
      const to = from + PLAGUE.sickYears[e.kind] - 1;
      const list = sick.get(p) ?? [];
      for (const [other, a, b] of list) {
        if (from <= b && a <= to) {
          add(
            "epidemic-overlap-province",
            `province ${p} was sick with epidemics ${other} and ${e.id} at once (${Math.max(a, from)})`,
          );
        }
      }
      list.push([e.id, from, to]);
      sick.set(p, list);
    });
  }
}

/** Whether every array of the snapshot has the length the world's entity counts call for. */
function sized(
  s: Snapshot,
  P: number,
  S: number,
  R: number,
  W: number,
  N: number,
  T: number,
  D: number,
  E: number,
  L: number,
): boolean {
  return (
    s.provincePopulation.length === P &&
    s.provincePeople.length === P &&
    s.provinceOwner.length === P &&
    s.settlementPopulation.length === S &&
    s.settlementAlive.length === S &&
    s.settlementRole.length === S &&
    s.realmAlive.length === R &&
    s.realmCapital.length === R &&
    s.realmGovernment.length === R &&
    s.warActive.length === W &&
    s.peopleAlive.length === N &&
    s.realmRuler.length === R &&
    s.realmRegent.length === R &&
    s.realmLaw.length === R &&
    s.realmWealth.length === R &&
    s.routeActive.length === T &&
    s.realmOverlord.length === R &&
    s.treatyActive.length === D &&
    s.provinceReligion.length === P &&
    s.realmReligion.length === R &&
    s.epidemicActive.length === E &&
    s.peopleCulture.length === 3 * N &&
    s.settlementName.length === S &&
    s.realmInnovations.length === R &&
    s.landmarkState.length === L
  );
}

type Add = (code: string, message: string) => void;

/** The state checks of one snapshot: owners, capitals and populations. */
function checkSnapshot(
  world: World,
  ctx: Pick<Reckoning, "world" | "society">,
  s: Snapshot,
  add: Add,
): void {
  const { settlements } = world.society.history;
  const R = s.realmAlive.length;
  for (let p = 0; p < s.provinceOwner.length; p++) {
    const owner = s.provinceOwner[p]!;
    if (owner < 0) continue;
    if (owner >= R || s.realmAlive[owner] !== 1) {
      add(
        "owner-dead-realm",
        `year ${s.year}: province ${p} belongs to realm ${owner}, which is not alive`,
      );
    }
  }
  for (let r = 0; r < R; r++) {
    if (s.realmAlive[r] !== 1) continue;
    const cap = s.realmCapital[r]!;
    const settlement = cap >= 0 ? settlements[cap] : undefined;
    if (settlement === undefined) {
      add("capital-outside", `year ${s.year}: realm ${r} has no capital (${cap})`);
    } else if (s.settlementAlive[cap] !== 1) {
      add("capital-outside", `year ${s.year}: the capital ${cap} of realm ${r} is not standing`);
    } else if (s.provinceOwner[settlement.province] !== r) {
      add(
        "capital-outside",
        `year ${s.year}: the capital ${cap} of realm ${r} is in province ${settlement.province}, owned by realm ${s.provinceOwner[settlement.province]}`,
      );
    }
  }
  const negative = (what: string, values: Float32Array): void => {
    const i = values.findIndex((v) => !(v >= 0));
    if (i >= 0)
      add("population-negative", `year ${s.year}: ${what} ${i} holds ${values[i]} people`);
  };
  negative("province", s.provincePopulation);
  negative("settlement", s.settlementPopulation);
  for (let p = 0; p < s.provincePeople.length; p++) {
    const people = s.provincePeople[p]!;
    if (people < 0) continue;
    // What it feeds under the owners and innovations of the snapshot.
    const capacity = effectiveCapacity(p, people, { ...ctx, state: s });
    if (s.provincePopulation[p]! > OVERFED_FACTOR * capacity + 1e-3) {
      add(
        "province-overfed",
        `year ${s.year}: province ${p} holds ${Math.round(s.provincePopulation[p]!)} people but feeds ${Math.round(capacity)}`,
      );
    }
  }
}

const DISCRETE = [
  "provincePeople",
  "provinceOwner",
  "settlementAlive",
  "settlementRole",
  "realmAlive",
  "realmCapital",
  "realmGovernment",
  "warActive",
  "peopleAlive",
  "realmRuler",
  "realmRegent",
  "realmLaw",
  "routeActive",
  "realmOverlord",
  "treatyActive",
  "provinceReligion",
  "realmReligion",
  "epidemicActive",
  "settlementName",
  "realmInnovations",
  "landmarkState",
] as const;

/**
 * Replays the effects from the year-0 snapshot (what `stateAt` does) and compares the discrete
 * fields with every later snapshot. The same pass checks that the name of each settlement and
 * province was coined in the language of the people holding the province at that moment.
 */
function replay(world: World, add: Add): void {
  const society = world.society;
  const h = society.history;
  const { events, snapshots, settlements } = h;
  const peoples = society.peoples;
  const names = society.names;
  const state: YearState = stateAt(h, 0);

  const languageOf = (people: number): number => peoples[people]?.languageId ?? -2;
  const checkName = (what: string, nameId: number, holder: number, year: number): void => {
    const name = names[nameId];
    if (name === undefined) {
      add("name-language", `${what}: name ${nameId} does not exist`);
    } else if (holder < 0) {
      add("name-language", `${what} was named in year ${year} with nobody holding its province`);
    } else if (name.languageId !== languageOf(holder)) {
      add(
        "name-language",
        `${what}: "${name.text}" is in language ${name.languageId}, but the people holding the province in year ${year} (${holder}) speak ${languageOf(holder)}`,
      );
    }
  };

  // The name a province carries at the end is the one coined at its last settling.
  const lastSettling = new Map<number, { holder: number; year: number }>();
  const note = (e: HistoryEvent): void => {
    if (e.type === "settlement-founded") {
      const s = settlements[e.settlements[0] ?? -1];
      if (s !== undefined) {
        checkName(`settlement ${s.id}`, s.nameId, state.provincePeople[s.province] ?? -1, e.year);
      }
    } else if (e.type === "people-founded" || e.type === "province-settled") {
      lastSettling.set(e.province, {
        holder: state.provincePeople[e.province] ?? -1,
        year: e.year,
      });
    }
  };

  const built: Built = { walls: new Map(), market: new Map() };
  let next = 0;
  // Year 0 is already in the first snapshot: its events are checked against it, not re-applied.
  while (next < events.length && events.year(next) <= snapshots[0]!.year) note(events.get(next++)!);
  for (let k = 1; k < snapshots.length; k++) {
    const snap = snapshots[k]!;
    while (next < events.length && events.year(next) <= snap.year) {
      const e = events.get(next++)!;
      checkPlaces(world, e, state, built, add);
      applyEffects(state, e.effects);
      note(e);
    }
    for (const field of DISCRETE) {
      const a = snap[field];
      const b = state[field];
      for (let i = 0; i < a.length; i++) {
        if (a[i] !== b[i]) {
          add(
            "replay-mismatch",
            `year ${snap.year}: ${field}[${i}] is ${a[i]} in the snapshot but ${b[i]} after replaying the events`,
          );
          break;
        }
      }
    }
  }

  const features = society.features.province;
  for (let p = 0; p < features.length; p++) {
    const id = features[p]!;
    if (id < 0) continue;
    const s = lastSettling.get(p);
    if (s === undefined) add("name-language", `province ${p} has a name but was never settled`);
    else checkName(`province ${p}`, id, s.holder, s.year);
  }
  for (const n of names) {
    if (n.coinedBy < 0 || n.kind === "people" || n.kind === "language" || n.kind === "realm")
      continue;
    if (n.languageId !== languageOf(n.coinedBy)) {
      add(
        "name-language",
        `name ${n.id} "${n.text}" is in language ${n.languageId}, not that of its coiner ${n.coinedBy}`,
      );
    }
  }
}

/** What settlements have so far, as `checkPlaces` reads the log: their walls, and per province its market. */
interface Built {
  walls: Map<number, { wall: WallKind; ring: number }>;
  market: Map<number, number>;
}

/** Checks what an event did to single settlements, `state` being the world just before it. */
function checkPlaces(
  world: World,
  e: HistoryEvent,
  state: YearState,
  built: Built,
  add: Add,
): void {
  const bad = (why: string): void => add("place-event", `${e.type} event ${e.id} ${why}`);
  if (e.type === "raid") {
    const [raider, holder] = e.realms;
    const owner = state.provinceOwner[e.province]!;
    if (owner === raider) bad(`strikes province ${e.province} of the raiders' own realm`);
    if (owner !== (holder ?? -1)) bad(`names realm ${holder} as the holder of ${e.province}`);
    for (const f of e.effects) {
      if (f.kind !== "damage") continue;
      const s = world.society.history.settlements[f.settlement];
      if (s?.province !== e.province) bad(`strikes settlement ${f.settlement} elsewhere`);
    }
  }
  if (e.type === "siege" || e.type === "settlement-sacked") {
    const w = world.society.history.wars[e.wars[0] ?? -1];
    const [army, holder] = e.realms;
    const sides = w === undefined ? [] : [w.attacker, w.defender];
    if (army === holder || !sides.includes(army!) || !sides.includes(holder!))
      bad(`is not between the two realms of war ${w?.id}`);
    else if (state.warActive[w!.id] !== 1) bad(`belongs to war ${w!.id}, which is not on`);
    if (state.provinceOwner[e.province] !== holder)
      bad(`names realm ${holder} as the holder of province ${e.province}`);
  }
  const alive = state.settlementAlive;
  for (const f of e.effects) {
    if (
      f.kind !== "damage" &&
      f.kind !== "siege" &&
      f.kind !== "quarter" &&
      f.kind !== "market" &&
      f.kind !== "walls"
    )
      continue;
    const s = f.settlement;
    if (alive[s] !== 1) bad(`is about settlement ${s}, which did not stand`);
    if (f.kind === "damage") {
      if (!(f.share > 0 && f.share <= 1 && f.after >= 0 && f.after <= f.before))
        bad(`destroyed ${f.share} of settlement ${s}: ${f.before} to ${f.after} people`);
    } else if (f.kind === "market") {
      const holder = built.market.get(e.province);
      if (holder !== undefined && alive[holder] === 1)
        bad(`grants province ${e.province} a second market, beside that of settlement ${holder}`);
      built.market.set(e.province, s);
    } else if (f.kind === "walls") {
      const was = built.walls.get(s);
      const rank = WALL_KINDS.indexOf(f.wall);
      const worse = was !== undefined && rank < WALL_KINDS.indexOf(was.wall);
      const ring = was?.ring ?? 0;
      if (worse || f.ring < Math.max(1, ring) || f.replaces !== (f.ring === ring))
        bad(
          `gives settlement ${s} ring ${f.ring} of ${f.wall}, after ring ${ring} of ${was?.wall}`,
        );
      built.walls.set(s, { wall: f.wall, ring: f.ring });
    }
  }
}

/**
 * Replays the log a year at a time and checks every living realm at each year's end: a ruler
 * (`realm-without-ruler`) who is alive (`ruler-dead`), and a living adult regent for a minor
 * (`regent-needed`).
 */
function checkRulers(world: World, add: Add): void {
  const h = world.society.history;
  const chars = h.characters;
  const state = stateAt(h, 0);
  const events = h.events;
  let next = 0;
  while (next < events.length && events.year(next) <= h.snapshots[0]!.year) next++;
  for (let year = 0; year <= h.years; year++) {
    while (next < events.length && events.year(next) <= year) {
      applyEffects(state, events.get(next++)!.effects);
    }
    for (let r = 0; r < state.realmAlive.length; r++) {
      if (state.realmAlive[r] !== 1) continue;
      const ruler = chars.get(state.realmRuler[r]!);
      if (ruler === undefined) {
        add("realm-without-ruler", `year ${year}: realm ${r} has no ruler`);
        continue;
      }
      if (!aliveAt(ruler, year)) {
        add("ruler-dead", `year ${year}: the ruler ${ruler.id} of realm ${r} is not alive`);
      }
      if (ageAt(ruler, year) >= ADULT_AGE) continue;
      const regent = chars.get(state.realmRegent[r]!);
      if (regent === undefined || !aliveAt(regent, year) || ageAt(regent, year) < ADULT_AGE) {
        add(
          "regent-needed",
          `year ${year}: the ruler ${ruler.id} of realm ${r} is ${ageAt(ruler, year)} with no living adult regent`,
        );
      }
    }
  }
}

/** The ends of a reign that are its ruler's death. */
const DEADLY: ReadonlySet<Reign["out"]> = new Set([
  "died",
  "plague",
  "accident",
  "murder",
  "battle",
  "sea",
  "captivity",
]);

/** Every captivity: how long it lasts, who governs meanwhile, and that the prisoner does nothing. */
function checkCaptives(world: World, add: Add): void {
  const h = world.society.history;
  const chars = h.characters;
  const held = captivities(h);
  /** When each prisoner married, had a child or began a landmark. */
  const deedsOf = new Map<number, number[]>(held.map((x) => [x.ruler, []]));
  const did = (who: number, year: number): void => void deedsOf.get(who)?.push(year);
  for (const m of h.marriages) for (const id of [m.husband, m.wife]) did(id, m.year);
  for (const c of chars) for (const id of [c.father, c.mother]) did(id, c.born);
  for (const l of h.landmarks) did(l.builderCharacter, l.begun);
  for (const x of held) {
    const who = `${x.ruler}, held by ${x.captor} from ${x.from} to ${x.to}`;
    if ((x.to < 0 ? h.years : x.to) - x.from > PRISON.years) add("captivity-endless", who);
    const inside = (year: number): boolean => year > x.from && (x.to < 0 || year < x.to);
    const { events } = h;
    const over = (id: number): boolean =>
      x.freed >= 0 ? id >= x.freed : x.to >= 0 && events.year(id) >= x.to;
    for (let id = x.taken + 1; id < events.length && !over(id); id++) {
      const e = events.get(id)!;
      const leads =
        e.type === "battle" && e.subjects.some((s) => s.kind === "character" && s.id === x.ruler);
      if (leads || e.actor === x.ruler)
        add("captive-acts", `event ${e.id} (${e.type}, year ${e.year}) by ${who}`);
    }
    const deeds = [
      ...deedsOf.get(x.ruler)!,
      ...h.reigns.filter((r) => r.ruler === x.ruler && r.realm !== x.realm).map((r) => r.start),
    ];
    for (const year of deeds.filter(inside))
      add("captive-acts", `a marriage, birth, landmark or reign in ${year} of ${who}`);
    for (const r of x.regents) {
      const c = chars.get(r.id)!;
      const gone = c.died >= 0 && (r.to < 0 || c.died < r.to);
      if (gone || ageAt(c, r.from) < ADULT_AGE)
        add("captive-ungoverned", `${r.id} (born ${c.born}, died ${c.died}) governs for ${who}`);
    }
  }
}

/** The actors and rulers of the log, the reigns, and every character's birth. */
function checkCharacters(world: World, add: Add): void {
  const h = world.society.history;
  const chars = h.characters;
  for (const e of h.events) {
    if (e.actor >= 0) {
      const actor = chars.get(e.actor);
      if (actor === undefined || !aliveAt(actor, e.year)) {
        add("actor-dead", `event ${e.id} (year ${e.year}) was decided by ${e.actor}, not alive`);
      } else if (ageAt(actor, e.year) < ADULT_AGE) {
        add(
          "actor-minor",
          `event ${e.id} (year ${e.year}) was decided by ${e.actor}, aged ${ageAt(actor, e.year)}`,
        );
      }
    }
    for (const effect of e.effects) {
      if (effect.kind !== "ruler" || effect.character < 0) continue;
      const ruler = chars.get(effect.character);
      if (ruler === undefined || !aliveAt(ruler, e.year)) {
        add("ruler-dead", `event ${e.id} (year ${e.year}) seats ${effect.character}, not alive`);
      }
    }
  }

  const byRealm = new Map<number, typeof h.reigns>();
  for (const r of h.reigns) {
    const list = byRealm.get(r.realm);
    if (list === undefined) byRealm.set(r.realm, [r]);
    else list.push(r);
  }
  for (const [realm, list] of byRealm) {
    const sorted = [...list].sort((a, b) => a.start - b.start || a.id - b.id);
    for (let i = 1; i < sorted.length; i++) {
      const before = sorted[i - 1]!;
      const after = sorted[i]!;
      if (before.end < 0 || after.start < before.end) {
        add(
          "reign-overlap",
          `realm ${realm}: reign ${after.id} starts in ${after.start}, before reign ${before.id} ends (${before.end})`,
        );
      }
    }
  }

  const laidDown = new Map<number, number>();
  for (const r of h.reigns) {
    if (r.end >= 0 === (r.out === ""))
      add("reign-end", `reign ${r.id} ends in ${r.end}, and how is "${r.out}"`);
    else if (DEADLY.has(r.out) && chars.get(r.ruler)!.died !== r.end)
      add(
        "reign-end",
        `reign ${r.id} ended in ${r.end} (${r.out}), but its ruler ${r.ruler} died in ${chars.get(r.ruler)!.died}`,
      );
    if (r.out === "abdication") laidDown.set(r.ruler, r.end);
  }
  for (const r of h.reigns) {
    const since = laidDown.get(r.ruler);
    if (since !== undefined && r.end !== since && (r.end < 0 || r.end > since))
      add("crown-laid-down", `${r.ruler} laid down a crown in ${since} and reigns in ${r.realm}`);
  }
  for (const m of h.marriages) {
    for (const id of [m.husband, m.wife]) {
      if (m.year > (laidDown.get(id) ?? Infinity))
        add("crown-laid-down", `${id} laid down a crown and married in ${m.year}`);
    }
  }

  for (const c of chars) {
    const mother = chars.get(c.mother);
    if (mother === undefined) continue;
    const age = ageAt(mother, c.born);
    if (age < BIRTH.minAge || age > BIRTH.maxAge) {
      add("birth-mother-age", `character ${c.id} was born to ${mother.id}, aged ${age}`);
    }
    if (mother.died >= 0 && c.born > mother.died) {
      add(
        "birth-after-mother-death",
        `character ${c.id} was born in ${c.born}, after ${mother.id} died in ${mother.died}`,
      );
    }
  }
}

/** Each succession against the law it cites, each extinct dynasty against its members, and the arms. */
function checkDynasties(world: World, add: Add): void {
  const h = world.society.history;
  const chars = h.characters;
  const reignAt = new Map<string, Reign>();
  for (const r of h.reigns) {
    reignAt.set(`${r.realm} ${r.ruler} start ${r.start}`, r);
    if (r.end >= 0) reignAt.set(`${r.realm} ${r.ruler} end ${r.end}`, r);
  }
  for (const e of h.events) {
    if (e.type !== "succession") continue;
    const conditions = e.causes.filter((c) => c.kind === "condition");
    if (conditions.some((c) => c.code === "no-heir")) continue;
    const law = SUCCESSION_LAWS[conditions.find((c) => c.code === "law")?.value ?? -1];
    const realm = e.realms[0] ?? -1;
    const heir = e.subjects[0]?.id ?? -1;
    const late = e.subjects[1]?.id ?? -1;
    const heirNow = chars.get(heir);
    const next = reignAt.get(`${realm} ${heir} start ${e.year}`);
    const before = reignAt.get(`${realm} ${late} end ${e.year}`);
    // The late ruler's own house, not his reign's: a parent who founds a branch takes the whole
    // line along, a reigning child too. The heir's reign began only now, so it has the right one.
    if (
      law === undefined ||
      heirNow === undefined ||
      next === undefined ||
      before === undefined ||
      !eligible(
        law,
        heirNow,
        next.dynasty,
        chars.get(late)!.dynasty,
        e.year,
        heirNow.father === late || heirNow.mother === late,
      )
    ) {
      add(
        "succession-ineligible",
        `succession ${e.id} (year ${e.year}) seats ${heir}, whom ${law ?? "no law"} does not allow`,
      );
    }
  }

  const lastAlive = new Map<number, number>();
  for (const c of chars) {
    if (c.dynasty < 0) continue;
    const until = c.died < 0 ? Infinity : c.died;
    lastAlive.set(c.dynasty, Math.max(lastAlive.get(c.dynasty) ?? -Infinity, until));
  }
  const arms = new Map<string, number>();
  for (const d of h.dynasties) {
    const last = lastAlive.get(d.id) ?? -Infinity;
    if (d.extinct >= 0 && last > d.extinct) {
      add("dynasty-extinct-early", `dynasty ${d.id} ended in ${d.extinct}, a member lived on`);
    }
    const key = armsKey(d.arms);
    const other = arms.get(key);
    if (other !== undefined) add("arms-duplicate", `dynasties ${other} and ${d.id} bear ${key}`);
    else arms.set(key, d.id);
  }
}

/** Each route against its markets' lives and its cargo, the sources, and every snapshot's wealth. */
function checkRoutes(world: World, add: Add): void {
  const h = world.society.history;
  const known = new Set<string>(GOODS);
  for (const r of h.routes) {
    const last = r.closed < 0 ? h.years : r.closed;
    r.cargo.forEach((c, i) => {
      const from = i === 0 ? r.opened : r.cargo[i - 1]!.year + 1;
      if (c.year < from || c.year > last || !c.goods.every((g) => known.has(g))) {
        add("route-cargo", `route ${r.id} carries ${c.goods.join(", ")} in ${c.year}`);
      }
    });
    for (const s of [r.from, r.to]) {
      const gone = h.settlements[s]?.abandoned ?? -1;
      if (gone >= 0 && (r.opened > gone || r.closed < 0 || r.closed > gone)) {
        add(
          "route-endpoint-dead",
          `route ${r.id} (${r.opened}-${r.closed}): its market ${s} was abandoned in ${gone}`,
        );
      }
    }
  }
  for (const s of h.sources) {
    if (s.provinces.length === 0 || (s.spent >= 0 && s.spent < s.found)) {
      add("source-years", `source ${s.id} of ${s.good}: found in ${s.found}, spent in ${s.spent}`);
    }
  }
  for (const r of h.roads) {
    const years = r.courses.map((c) => c.year);
    const ordered = years.every((y, i) => (i === 0 ? y === r.begun : y > years[i - 1]!));
    const whole = r.courses.every((c) => legsIn(h, c.stops, c.year).length === c.stops.length - 1);
    if (!ordered || !whole || (r.ended >= 0 && r.ended < years.at(-1)!)) {
      add("road-course", `road ${r.id} of ${r.good}: ${years.join(", ")}, ended ${r.ended}`);
    }
  }
  for (const c of h.crafts) {
    const town = h.settlements[c.settlement]!;
    const twice = h.crafts.some(
      (o) =>
        o.id < c.id &&
        o.settlement === c.settlement &&
        o.good === c.good &&
        (o.until < 0 || o.until > c.since),
    );
    if (twice || c.since < town.founded || (c.until >= 0 && c.until < c.since)) {
      add("craft-years", `craft ${c.id} (${c.good}) of ${town.id}: ${c.since} to ${c.until}`);
    }
  }
  for (const s of h.snapshots) {
    s.realmWealth.forEach((w, realm) => {
      if (!(w >= 0)) add("wealth-negative", `year ${s.year}: realm ${realm} has wealth ${w}`);
    });
  }
}

/**
 * The goals of the wars, and at the end of each year (replaying from the first snapshot the
 * effects on overlords, treaties, wars and realms) the overlords and the alliances.
 */
function checkDiplomacy(world: World, add: Add): void {
  const h = world.society.history;
  const hordes = new Set<number>();
  for (const e of h.events) {
    for (const f of e.effects) {
      if (f.kind === "government" && f.form === GOVERNMENT.horde) hordes.add(f.realm);
    }
  }
  for (const w of h.wars) {
    const most = hordes.has(w.attacker) ? HORDE_RULES.goal : WAR_RULES.goalProvinces;
    if (w.goal.length > most) {
      add("goal-too-large", `war ${w.id} aims at ${w.goal.length} provinces`);
    }
    // A war for goods is about something that the lands of its goal gave when it began, though a
    // craft may have ended later in that year.
    const isPrize =
      w.good >= 0 &&
      w.goal.every((p) =>
        [w.started, w.started - 1].some((year) => landGives(world, w.good, p, year)),
      );
    if ((w.goalKind === "goods") !== isPrize)
      add("prize-amiss", `war ${w.id} for ${w.goalKind} of ${GOODS[w.good] ?? "nothing"}`);
  }
  const first = h.snapshots[0]!;
  const overlord = Int32Array.from(first.realmOverlord);
  const alive = Uint8Array.from(first.realmAlive);
  const alliances = new Set<number>();
  const wars = new Set<number>();
  first.treatyActive.forEach((on, id) => {
    if (on === 1 && h.treaties[id]?.kind === "alliance") alliances.add(id);
  });
  first.warActive.forEach((on, id) => on === 1 && wars.add(id));
  const reported = new Set<string>();
  const once = (code: string, key: string, message: string): void => {
    if (reported.has(`${code}:${key}`)) return;
    reported.add(`${code}:${key}`);
    add(code, message);
  };
  const check = (year: number): void => {
    for (let r = 0; r < overlord.length; r++) {
      const o = overlord[r]!;
      if (o < 0) continue;
      if (alive[r] !== 1 || alive[o] !== 1) {
        once("overlord-dead", `${r}`, `year ${year}: realm ${r} has overlord ${o}, one not alive`);
      }
      let up = o;
      for (let step = 0; up >= 0 && step <= overlord.length; step++, up = overlord[up]!) {
        if (up === r) {
          once("vassal-cycle", `${r}`, `year ${year}: realm ${r} is above itself`);
          break;
        }
      }
    }
    for (const id of alliances) {
      const [a, b] = h.treaties[id]!.parties;
      for (const w of wars) {
        const [x, y] = warSides(h.wars[w]!);
        if ((x.includes(a) && y.includes(b)) || (x.includes(b) && y.includes(a))) {
          once(
            "ally-at-war-with-ally",
            `${id}:${w}`,
            `year ${year}: allies ${a} and ${b} fight war ${w} on opposite sides`,
          );
        }
      }
    }
  };
  let next = 0;
  const events = h.events;
  while (next < events.length && events.year(next) <= first.year) next++;
  for (let year = first.year + 1; year <= h.years; year++) {
    for (; next < events.length && events.year(next) <= year; next++) {
      for (const f of events.get(next)!.effects) {
        if (f.kind === "overlord") overlord[f.realm] = f.overlord;
        else if (f.kind === "realm-alive") alive[f.realm] = f.alive ? 1 : 0;
        else if (f.kind === "war-active") {
          if (f.active) wars.add(f.war);
          else wars.delete(f.war);
        } else if (f.kind === "treaty-active" && h.treaties[f.treaty]?.kind === "alliance") {
          if (f.active) alliances.add(f.treaty);
          else alliances.delete(f.treaty);
        }
      }
    }
    check(year);
  }
}

/**
 * Religions: no province or living realm takes up a religion that has ended, or still holds one
 * in the year it ends (`religion-ended-held`, replaying the effects yearly from the first
 * snapshot), and every prophet is an adult alive when their religion is founded (`prophet-minor`).
 */
/**
 * What faiths ask: nothing twice, one way with the dead, two or three things for the faith of a
 * prophet or a schism, and one thing that a schism or a council changed: the one its event names.
 */
function checkAsks(world: World, add: Add): void {
  const { religions, events } = world.society.history;
  for (const r of religions) {
    for (const year of new Set(r.asks.flatMap((t) => [t.from, t.until]))) {
      if (year < 0 || (r.ended >= 0 && year > r.ended)) continue;
      const asks = asksAt(r, year);
      const many = asks.length < ASK_RULES.least || asks.length > ASK_RULES.most;
      if (
        asks.some((a, i) => asks.some((b, j) => j < i && sameThing(a, b))) ||
        (r.origin !== "folk" && many) ||
        r.asks.some((t) => t.from < r.founded || (t.until >= 0 && t.until <= t.from))
      )
        add("asks-amiss", `religion ${r.id} asks for ${asks.join(", ")} in ${year}`);
    }
  }
  for (const e of events) {
    if (e.type !== "religion-schism" && e.type !== "council-held") continue;
    const r = religions[e.subjects[0]?.id ?? -1];
    if (r === undefined || r.asks.length === 0) continue;
    const change =
      e.type === "religion-schism"
        ? quarrelOf(religions, r.id)
        : differenceOf(asksAt(r, e.year - 1), asksAt(r, e.year));
    const named = e.causes.some(
      (c) =>
        c.kind === "condition" &&
        c.code === (change?.wanted === true ? "rule-wanted" : "rule-refused") &&
        ASKS[c.value] === change?.ask,
    );
    if (!named) add("quarrel-unnamed", `event ${e.id} does not name what faith ${r.id} changed`);
  }
}

function checkReligions(world: World, add: Add): void {
  const h = world.society.history;
  const chars = h.characters;
  for (const r of h.religions) {
    if (r.origin !== "prophet") continue;
    const c = chars.get(r.founder);
    if (c === undefined || !aliveAt(c, r.founded) || ageAt(c, r.founded) < ADULT_AGE) {
      add(
        "prophet-minor",
        `religion ${r.id}: prophet ${r.founder} is not an adult alive in ${r.founded}`,
      );
    }
  }
  const first = h.snapshots[0]!;
  const province = Int32Array.from(first.provinceReligion);
  const realm = Int32Array.from(first.realmReligion);
  const alive = Uint8Array.from(first.realmAlive);
  const holders = new Int32Array(h.religions.length);
  for (const f of province) if (f >= 0) holders[f]!++;
  realm.forEach((f, r) => {
    if (f >= 0 && alive[r] === 1) holders[f]!++;
  });
  const endsIn = new Map<number, number[]>();
  for (const r of h.religions) {
    if (r.ended < 0) continue;
    const list = endsIn.get(r.ended);
    if (list === undefined) endsIn.set(r.ended, [r.id]);
    else list.push(r.id);
  }
  const taken = (f: number, year: number, what: string): void => {
    const r = h.religions[f];
    // Taken up in the year it ends is no fault in itself: the year-end count below catches a holder.
    if (r === undefined || (r.ended >= 0 && r.ended < year)) {
      add(
        "religion-ended-held",
        `year ${year}: ${what} takes up religion ${f}, which has ended or is unknown`,
      );
    }
  };
  let next = 0;
  const events = h.events;
  while (next < events.length && events.year(next) <= first.year) next++;
  for (let year = first.year + 1; year <= h.years; year++) {
    for (; next < events.length && events.year(next) <= year; next++) {
      for (const f of events.get(next)!.effects) {
        if (f.kind === "province-religion") {
          if (province[f.province]! >= 0) holders[province[f.province]!]!--;
          province[f.province] = f.religion;
          if (f.religion >= 0) {
            holders[f.religion]!++;
            taken(f.religion, year, `province ${f.province}`);
          }
        } else if (f.kind === "realm-religion") {
          if (alive[f.realm] === 1 && realm[f.realm]! >= 0) holders[realm[f.realm]!]!--;
          realm[f.realm] = f.religion;
          if (alive[f.realm] === 1) holders[f.religion]!++;
          taken(f.religion, year, `realm ${f.realm}`);
        } else if (f.kind === "realm-alive") {
          const was = alive[f.realm] === 1;
          alive[f.realm] = f.alive ? 1 : 0;
          const faith = realm[f.realm]!;
          if (faith >= 0 && was !== f.alive) holders[faith]! += f.alive ? 1 : -1;
        }
      }
    }
    for (const id of endsIn.get(year) ?? []) {
      if (holders[id]! > 0) {
        add(
          "religion-ended-held",
          `religion ${id} ends in ${year} but ${holders[id]} still hold it`,
        );
      }
    }
  }
}

/** Each marriage against its partners' lives and other marriages, and the year's unions. */
function checkMarriages(world: World, add: Add): void {
  const h = world.society.history;
  const chars = h.characters;
  const byPartner = new Map<number, typeof h.marriages>();
  for (const m of h.marriages) {
    for (const id of [m.husband, m.wife]) {
      const c = chars.get(id);
      if (c === undefined || !aliveAt(c, m.year)) {
        add("marriage-of-dead", `marriage ${m.id} (year ${m.year}): ${id} is not alive`);
      } else if (ageAt(c, m.year) < ADULT_AGE) {
        add("marriage-minor", `marriage ${m.id} (year ${m.year}): ${id} is ${ageAt(c, m.year)}`);
      }
      const list = byPartner.get(id);
      if (list === undefined) byPartner.set(id, [m]);
      else list.push(m);
    }
    const [husband, wife] = [chars.get(m.husband), chars.get(m.wife)];
    if (husband !== undefined && wife !== undefined && closeKin(husband, wife)) {
      add("marriage-kin", `marriage ${m.id} (year ${m.year}): ${husband.id} and ${wife.id}`);
    }
  }
  for (const [id, list] of byPartner) {
    const sorted = [...list].sort((a, b) => a.year - b.year || a.id - b.id);
    for (let i = 1; i < sorted.length; i++) {
      const before = sorted[i - 1]!;
      if (before.ended < 0 || sorted[i]!.year < before.ended) {
        add(
          "bigamy",
          `${id} married again (marriage ${sorted[i]!.id}) before marriage ${before.id} ended`,
        );
      }
    }
  }
  const joined = new Map<number, Set<number>>();
  for (const e of h.events) {
    if (e.type !== "realm-inherited") continue;
    const [keep, lost] = [e.realms[0] ?? -1, e.realms[1] ?? -1];
    const key = (realm: number): number => e.year * 1_000_000 + realm;
    if (joined.get(key(lost))?.has(keep)) {
      add(
        "union-cycle",
        `event ${e.id}: realm ${keep} inherits ${lost}, which inherited it in ${e.year}`,
      );
    }
    const set = joined.get(key(keep)) ?? new Set<number>();
    set.add(lost);
    joined.set(key(keep), set);
  }
}

/** Every war against the log: one declaration, one peace, and only its two realms fighting. */
function checkWars(world: World, add: Add): void {
  const h = world.society.history;
  const { events, wars, realms } = h;
  const P = world.provinces.provinces.length;
  const declared = new Map<number, HistoryEvent[]>();
  const peaces = new Map<number, HistoryEvent[]>();
  const push = (m: Map<number, HistoryEvent[]>, id: number, e: HistoryEvent): void => {
    const list = m.get(id);
    if (list === undefined) m.set(id, [e]);
    else list.push(e);
  };
  for (const e of events) {
    const w = wars[e.wars[0] ?? -1];
    if (e.type === "war-declared") for (const id of e.wars) push(declared, id, e);
    else if (e.type === "peace") for (const id of e.wars) push(peaces, id, e);
    else if (e.type === "battle" || e.type === "province-conquered") {
      if (e.wars.length !== 1 || w === undefined) {
        add("war-shape", `${e.type} event ${e.id} belongs to ${e.wars.length} wars`);
      } else if (e.type === "province-conquered") {
        if (e.realms.length !== 2 || e.realms[0] !== w.attacker || e.realms[1] !== w.defender) {
          add(
            "war-shape",
            `conquest event ${e.id} has realms [${e.realms.join(", ")}], not [attacker ${w.attacker}, defender ${w.defender}] of war ${w.id}`,
          );
        }
      } else if (
        e.realms.length !== 2 ||
        !e.realms.every((r) => r === w.attacker || r === w.defender) ||
        e.realms[0] === e.realms[1]
      ) {
        add("war-shape", `battle event ${e.id} is not between the two realms of war ${w.id}`);
      }
    }
  }

  wars.forEach((w, i) => {
    const bad = (why: string): void => add("war-shape", `war ${i}: ${why}`);
    if (w.id !== i) bad(`has id ${w.id}`);
    if (!(
      w.attacker >= 0 &&
      w.attacker < realms.length &&
      w.defender >= 0 &&
      w.defender < realms.length
    )) {
      bad("has a realm that does not exist");
    }
    if (w.attacker === w.defender) bad("has the same realm on both sides");
    if (w.goal.length === 0 || w.goal.some((p) => !(p >= 0 && p < P)))
      bad("has no goal or a goal province that does not exist");
    if (w.started < 0 || w.started > h.years) bad(`started in year ${w.started}`);
    if (w.ended < 0 ? w.outcome !== "ongoing" : w.outcome === "ongoing" || w.ended < w.started) {
      bad(`ended in year ${w.ended} with outcome ${w.outcome}`);
    }
    const d = declared.get(i) ?? [];
    if (d.length !== 1) bad(`was declared ${d.length} times`);
    else if (
      d[0]!.year !== w.started ||
      d[0]!.realms.length !== 2 ||
      d[0]!.realms[0] !== w.attacker ||
      d[0]!.realms[1] !== w.defender
    ) {
      bad("its declaration does not match the war");
    }
    const p = peaces.get(i) ?? [];
    if (w.ended < 0 ? p.length !== 0 : p.length !== 1 || p[0]!.year !== w.ended) {
      bad(`has ${p.length} peace events for an end in year ${w.ended}`);
    }
  });
}
