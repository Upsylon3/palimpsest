import { hashString128 } from "../hash";
import { bandAt } from "../history/culture";
import { INNOVATIONS } from "../history/innovations";
import type { CultureTrait } from "../history/types";
import {
  SUCCESSION_LAWS,
  type Character,
  type EventType,
  type HistoryEvent,
  type Route,
  type RouteMode,
  type War,
} from "../history/types";
import type { World } from "../world/types";
import { displayName, formPhrase, rulerName, yearPart } from "./entity";
import type { EntityKind, EntityRef, SentencePart } from "./entity";
import { LAW_WORDS, Linker, joinList, parts, plural, roughly } from "./parts";
import type { Piece } from "./parts";
import { capitalise } from "./capitalise";

export type { EntityKind, EntityRef, SentencePart } from "./entity";
export { describeCause } from "./causes";

/** How a route of each mode is named. */
const ROUTE_WORDS: Record<RouteMode, string> = {
  land: "trade road",
  river: "river route",
  sea: "sea lane",
};

/** Everything a pattern needs to write about one event: links to its own place and participants. */
class Writer extends Linker {
  constructor(
    world: World,
    readonly e: HistoryEvent,
  ) {
    super(world, e.year, e.id);
  }

  realm(i: number): SentencePart[] {
    return this.link("realm", this.e.realms[i], "a realm");
  }
  /**
   * The people of the `i`th realm as the record has it (`Realm.people`), "the Y", when that people
   * is among the event's participants; otherwise `fallback`. Never taken from the peoples' order.
   */
  realmPeople(i: number, fallback = "its people"): SentencePart[] {
    const people = this.realmPeopleId(i);
    return people < 0 ? [fallback] : parts("the ", this.link("people", people, "people"));
  }
  /**
   * The appositive of the `i`th realm, as one unit with both its commas: ", a realm of the Y,"
   * (`closing` false drops the last comma, for a sentence that ends on it). Nothing at all when
   * the realm's people is not a participant, so a pattern carries no comma of its own around it.
   */
  ofPeople(i: number, lead: string, closing = true): SentencePart[] {
    return this.realmPeopleId(i) < 0 ? [] : parts(lead, this.realmPeople(i), closing ? "," : "");
  }
  private realmPeopleId(i: number): number {
    const realm = this.world.society.history.realms[this.e.realms[i] ?? -1];
    return realm !== undefined && this.e.peoples.includes(realm.people) ? realm.people : -1;
  }
  /** The given name of the event's `i`th subject, a character (see the event type for the order). */
  subject(i: number, fallback?: string): string {
    const s = this.e.subjects[i];
    return this.person(s?.kind === "character" ? s.id : -1, fallback);
  }
  /**
   * The event's `i`th subject, a ruler of the event's realm, by the name and regnal number of
   * their reign on it at the event: "Aldric II".
   */
  ruler(i: number): string {
    const s = this.e.subjects[i];
    if (s?.kind !== "character" || this.e.realms[0] === undefined) return this.subject(i);
    return rulerName(this.world, s.id, this.e.realms[0], this.e.year);
  }
  /**
   * The heir of a succession (subject 0) with the tie to the late ruler (subject 1) when they are
   * close kin: "his son Nel II", "her nephew Ac"; else just the name.
   */
  heir(): string {
    const chars = this.world.society.history.characters;
    const heir = chars[this.e.subjects[0]?.id ?? -1];
    const late = chars[this.e.subjects[1]?.id ?? -1];
    const name = this.ruler(0);
    if (heir === undefined || late === undefined) return name;
    const tie = kinTie(chars, heir, late);
    return tie === null ? name : `${late.sex === "male" ? "his" : "her"} ${tie} ${name}`;
  }
  /** The dynasty that is the event's `i`th subject, by name (`Linker.house`). */
  subjectHouse(i: number): string {
    const s = this.e.subjects[i];
    return this.house(s?.kind === "dynasty" ? s.id : -1);
  }
  /** "himself" or "herself" for the event's `i`th subject. */
  self(i: number): string {
    const c = this.world.society.history.characters[this.e.subjects[i]?.id ?? -1];
    return c?.sex === "female" ? "herself" : "himself";
  }
  /** How the law the event's `law` effect sets reads: "agnatic seniority". */
  lawWords(): string {
    const effect = this.e.effects.find((x) => x.kind === "law");
    return effect === undefined ? "a new law" : LAW_WORDS[effect.law];
  }
  /** The trade route that is the event's first subject. */
  private route(): Route | undefined {
    const s = this.e.subjects[0];
    return s?.kind === "route" ? this.world.society.history.routes[s.id] : undefined;
  }
  /** What the route is: "trade road", "river route" or "sea lane". */
  routeWord(): string {
    return ROUTE_WORDS[this.route()?.mode ?? "land"];
  }
  /** What the route carried, the most first: "salt, grain and timber" (at most three). */
  routeGoods(): string {
    const goods = this.route()?.goods.slice(0, 3) ?? [];
    if (goods.length === 0) return "goods";
    if (goods.length === 1) return goods[0]!;
    return `${goods.slice(0, -1).join(", ")} and ${goods.at(-1)!}`;
  }
  /**
   * `within` and the realm for a route in one realm, `between` and the two realms for one joining
   * two ("X and Y"), else nothing.
   */
  realmsTail(within = " within ", between = " between "): SentencePart[] {
    if (this.e.realms.length === 0) return [];
    if (this.e.realms.length === 1) return parts(within, this.realm(0));
    return parts(between, this.realm(0), " and ", this.realm(1));
  }
  /** ", with X as regent" when the event's regent effect names one, else nothing. */
  regentClause(): string {
    const regent = this.e.effects.find((x) => x.kind === "regent");
    return regent !== undefined && regent.character >= 0
      ? `, with ${this.person(regent.character)} as regent`
      : "";
  }
  /** "the" and the people's name (a sentence start capitalises it). */
  people(i: number): SentencePart[] {
    return parts("the ", this.link("people", this.e.peoples[i], "people"));
  }
  settlement(i: number): SentencePart[] {
    return this.link("settlement", this.e.settlements[i], "a settlement");
  }
  war(i: number): SentencePart[] {
    return this.link("war", this.e.wars[i], "the war");
  }
  /**
   * A link to the war worded "the war", for where its realms were just named. With `years` the
   * text adds the years it ran ("the war (268-271)"), for a sentence that ends it.
   */
  warShort(i: number, years = false): SentencePart[] {
    const id = this.e.wars[i];
    if (id === undefined || id < 0) return ["the war"];
    const war = this.world.society.history.wars[id];
    const text = war?.goalKind === "holy-war" ? "the holy war" : "the war";
    const link = { ref: { kind: "war" as const, id }, text };
    if (!years || war === undefined || war.ended < 0) return [link];
    // The years stay outside the link, so each can be followed to its year.
    return [
      link,
      " (",
      yearPart(war.started, String(war.started)),
      "-",
      yearPart(war.ended, String(war.ended)),
      ")",
    ];
  }
  /**
   * A link to the war named by what it was fought for (`warGoalName`), for where its realms were
   * just named: "the war for Dweled".
   */
  warFor(i: number): SentencePart[] {
    const id = this.e.wars[i];
    const war = id === undefined || id < 0 ? undefined : this.world.society.history.wars[id];
    if (war === undefined) return ["the war"];
    return [{ ref: { kind: "war", id: war.id }, text: warGoalName(this.world, war, this.e.year) }];
  }
  /**
   * The provinces a war is declared over, its place first: all of them up to three, else "the
   * borderlands of" its place, so a goal never reads as a list of a realm's lands.
   */
  goal(): SentencePart[] {
    const ids = new Set(this.e.provinces.filter((p) => p >= 0));
    return ids.size <= GOAL_NAMES ? this.provinces() : parts("the borderlands of ", this.place());
  }
  /** Where a war was fought: "among the X" for one people, "between the X and the Y" for two. */
  amongPeoples(): SentencePart[] {
    const ids = [...new Set(this.e.peoples.filter((p) => p >= 0))];
    if (ids.length === 0) return [];
    return parts(ids.length === 1 ? " among " : " between ", this.peopleList());
  }
  /** The place of the event: its own province. */
  place(): SentencePart[] {
    return this.link("province", this.e.province, "the lands around");
  }
  /** The `i`th of the event's provinces. */
  province(i: number): SentencePart[] {
    return this.link("province", this.e.provinces[i], "a province");
  }
  /** The event's provinces, its place first and then the first few others by name. */
  provinces(cap = 3): SentencePart[] {
    const ids = [...new Set(this.e.provinces.filter((p) => p >= 0))];
    if (ids.length === 0) return this.place();
    if (ids.includes(this.e.province)) ids.unshift(...ids.splice(ids.indexOf(this.e.province), 1));
    return this.namedList(ids, cap);
  }
  /** `lead` and the event's provinces other than its place, or nothing when it has none: ", and held A and B". */
  others(lead: string): SentencePart[] {
    const ids = [...new Set(this.e.provinces.filter((p) => p >= 0 && p !== this.e.province))];
    return ids.length === 0 ? [] : parts(lead, this.namedList(ids, 3));
  }
  /** "A, B and C", or "A, B, C and 2 other provinces" past `cap`. */
  private namedList(ids: readonly number[], cap: number): SentencePart[] {
    const shown = ids.slice(0, cap).map((id) => this.link("province", id, "a province"));
    if (ids.length <= cap) return joinList(shown);
    const lead: Piece[] = [];
    shown.forEach((p, i) => lead.push(i > 0 ? [", ", p] : p));
    return parts(lead, ` and ${plural(ids.length - cap, "other province", "other provinces")}`);
  }
  /** Every people of the event, "the A and the B". */
  peopleList(): SentencePart[] {
    const ids = [...new Set(this.e.peoples.filter((p) => p >= 0))];
    if (ids.length === 0) return ["the people"];
    return joinList(ids.map((id) => parts("the ", this.link("people", id, "people"))));
  }
  realmList(): SentencePart[] {
    if (this.e.realms.length === 0) return ["the realms"];
    return joinList(this.e.realms.map((id) => this.link("realm", id, "a realm")));
  }
}

type Pattern = (w: Writer) => Piece[];

/** The government effect of an event: the form its realm took. */
function formTaken(e: HistoryEvent): number | undefined {
  for (const effect of e.effects) if (effect.kind === "government") return effect.form;
  return undefined;
}

/** The role an event set on its settlement. */
function roleOf(e: HistoryEvent): string | undefined {
  for (const effect of e.effects) {
    if (effect.kind === "settlement-role") return ["village", "town", "city"][effect.role];
  }
  return undefined;
}

/** What a `government-changed` event did, after the realm's name: " became a kingdom". */
function becoming(e: HistoryEvent): string {
  const form = formTaken(e);
  return form === undefined ? " changed its government" : ` became ${formPhrase(form)}`;
}

/** The most provinces a war's goal is named by; a wider goal is "the borderlands of" its place. */
const GOAL_NAMES = 3;

/**
 * A war by what it was fought for: "the war for Dweled" (the first province of its goal, a claim,
 * a conquest or a revolt), "the holy war for Dweled", "the war for the throne" (a claim by blood) or
 * "the war of independence". With no goal on record, its full name.
 */
function warGoalName(world: World, war: War, year: number): string {
  if (war.goalKind === "succession") return "the war for the throne";
  if (war.goalKind === "independence") return "the war of independence";
  const first = war.goal[0];
  if (first === undefined) return displayName(world, { kind: "war", id: war.id }, year);
  const place = displayName(world, { kind: "province", id: first }, year);
  return `the ${war.goalKind === "holy-war" ? "holy war" : "war"} for ${place}`;
}

const OUTCOME: Record<string, string> = {
  attacker: "a victory for the attacker",
  defender: "a victory for the defender",
  "white-peace": "a white peace",
};

/**
 * Two or three authored patterns per event type. A pattern writes the sentence without its final
 * full stop, linking only the event's own place and participants (never anything else), and
 * stating only what the record holds.
 */
const PATTERNS: Record<EventType, readonly Pattern[]> = {
  "people-founded": [
    (w) => [w.people(0), " first appeared in ", w.place()],
    (w) => [w.people(0), " lived in ", w.place(), " from the start"],
    (w) => [w.place(), " became the first home of ", w.people(0)],
  ],
  "province-settled": [
    (w) => ["Settlers of ", w.people(0), " left ", w.province(1), " and settled ", w.place()],
    (w) => [w.place(), " was settled by ", w.people(0), ", who came from ", w.province(1)],
    (w) => [
      "Colonists from ",
      w.province(1),
      " made a new home for ",
      w.people(0),
      " in ",
      w.place(),
    ],
  ],
  "settlement-founded": [
    (w) => [w.people(0), " founded ", w.settlement(0), " in ", w.place()],
    (w) => [w.settlement(0), " was founded in ", w.place(), " by ", w.people(0)],
    (w) => ["In ", w.place(), ", ", w.people(0), " built the settlement of ", w.settlement(0)],
  ],
  "settlement-grew": [
    (w) => [
      w.settlement(0),
      " in ",
      w.place(),
      ", a settlement of ",
      w.people(0),
      ", grew into a ",
      roleOf(w.e) ?? "larger place",
    ],
    (w) => [
      "Growing in numbers, ",
      w.settlement(0),
      " in ",
      w.place(),
      " became a ",
      roleOf(w.e) ?? "larger place",
      " of ",
      w.people(0),
    ],
  ],
  "settlement-declined": [
    (w) => [
      w.settlement(0),
      " in ",
      w.place(),
      ", a settlement of ",
      w.people(0),
      ", shrank to a ",
      roleOf(w.e) ?? "smaller place",
    ],
    (w) => [
      "Fewer people lived in ",
      w.settlement(0),
      " in ",
      w.place(),
      ", and it fell back to a ",
      roleOf(w.e) ?? "smaller place",
      " of ",
      w.people(0),
    ],
  ],
  "settlement-abandoned": [
    (w) => [
      w.settlement(0),
      " in ",
      w.place(),
      ", a settlement of ",
      w.people(0),
      ", was abandoned",
    ],
    (w) => [
      "The people left ",
      w.settlement(0),
      " in ",
      w.place(),
      ", a settlement of ",
      w.people(0),
      ", and it stood empty",
    ],
  ],
  famine: [
    (w) => [
      "Famine struck ",
      w.place(),
      w.others(" and "),
      ", and ",
      w.peopleList(),
      " lost people to hunger",
    ],
    (w) => [
      "The harvest failed around ",
      w.place(),
      w.others(" and in "),
      ", where ",
      w.peopleList(),
      " lived",
    ],
  ],
  "people-split": [
    (w) => [
      "In ",
      w.provinces(),
      ", ",
      w.people(1),
      " broke away from ",
      w.people(0),
      " and became a people of their own",
      w.e.effects.some((x) => x.kind === "people-alive" && !x.alive)
        ? ", and nobody was left to call themselves by the old name"
        : "",
    ],
    (w) => [
      w.people(1),
      " of ",
      w.provinces(),
      " parted from ",
      w.people(0),
      " and took a speech of their own",
      w.e.effects.some((x) => x.kind === "people-alive" && !x.alive)
        ? ". The older people was heard of no more"
        : "",
    ],
    (w) => [w.people(0), " divided: ", w.provinces(), " went with ", w.people(1)],
  ],
  "realm-founded": [
    (w) => [
      w.realm(0),
      " was founded by ",
      w.people(0),
      ", with its capital at ",
      w.settlement(0),
      " in ",
      w.place(),
      w.others(", and held "),
    ],
    (w) => [
      w.people(0),
      " formed ",
      w.realm(0),
      " over ",
      w.provinces(),
      ", ruling from ",
      w.settlement(0),
      " in ",
      w.place(),
    ],
    (w) => [
      "At ",
      w.settlement(0),
      " in ",
      w.place(),
      ", ",
      w.people(0),
      " proclaimed ",
      w.realm(0),
      w.others(", which began with "),
    ],
  ],
  "province-joined": [
    (w) => [w.place(), ", home of ", w.people(0), ", joined ", w.realm(0)],
    (w) => [w.realm(0), " took in ", w.place(), ", where ", w.people(0), " lived"],
    (w) => [w.people(0), " of ", w.place(), " came under ", w.realm(0)],
  ],
  "government-changed": [
    (w) => [
      w.realm(0),
      w.ofPeople(0, ", the realm of "),
      becoming(w.e),
      ", ruled from ",
      w.settlement(0),
      " in ",
      w.place(),
    ],
    (w) => [
      "Under ",
      w.realmPeople(0),
      ", ",
      w.realm(0),
      becoming(w.e),
      " and ruled from ",
      w.settlement(0),
      " in ",
      w.place(),
    ],
  ],
  "capital-moved": [
    (w) => [
      w.realm(0),
      w.ofPeople(0, ", the realm of "),
      " moved its capital to ",
      w.settlement(0),
      " in ",
      w.place(),
    ],
    (w) => [
      "The seat of ",
      w.realm(0),
      w.ofPeople(0, ", the realm of "),
      " passed to ",
      w.settlement(0),
      " in ",
      w.place(),
    ],
  ],
  "war-declared": [
    (w) => [
      w.realm(0),
      " went to war with ",
      w.realm(1),
      " over ",
      w.goal(),
      ", and ",
      w.warShort(0),
      " began",
      w.amongPeoples(),
    ],
    (w) => [
      w.realm(0),
      " declared war on ",
      w.realm(1),
      " over ",
      w.goal(),
      ", opening ",
      w.warShort(0),
      w.amongPeoples(),
    ],
    (w) => [
      "Over ",
      w.goal(),
      ", ",
      w.realm(0),
      " moved against ",
      w.realm(1),
      ", and ",
      w.warShort(0),
      " began",
      w.amongPeoples(),
    ],
  ],
  // Realms: the winner, then the loser; peoples: theirs.
  battle: [
    (w) => [
      w.realm(0),
      " defeated ",
      w.realm(1),
      " in battle at ",
      w.place(),
      w.amongPeoples(),
      ", in ",
      w.warFor(0),
    ],
    (w) => [
      "Battle was joined at ",
      w.place(),
      w.amongPeoples(),
      ", and ",
      w.realm(0),
      " held the field against ",
      w.realm(1),
      " in ",
      w.warFor(0),
    ],
    (w) => [
      "The armies of ",
      w.peopleList(),
      " met at ",
      w.place(),
      ", where ",
      w.realm(0),
      " prevailed over ",
      w.realm(1),
      " in ",
      w.warFor(0),
    ],
  ],
  peace: [
    (w) =>
      w.e.realms.length === 1
        ? [
            w.realm(0),
            w.ofPeople(0, ", a realm of "),
            " had no rival left when peace ended ",
            w.warShort(0, true),
            " over ",
            w.place(),
            ", with ",
            outcomeOf(w),
            ": the other side had fallen",
          ]
        : [
            w.realmList(),
            ", realms of ",
            w.peopleList(),
            ", laid down their arms and ended ",
            w.warShort(0, true),
            " over ",
            w.place(),
            ", with ",
            outcomeOf(w),
          ],
    (w) =>
      w.e.realms.length === 1
        ? [
            "With the other side gone, ",
            w.realm(0),
            w.ofPeople(0, ", a realm of "),
            " made peace over ",
            w.place(),
            " after ",
            w.warShort(0, true),
            ", which ended in ",
            outcomeOf(w),
          ]
        : [
            w.realmList(),
            ", realms of ",
            w.peopleList(),
            ", made peace over ",
            w.place(),
            " after ",
            w.warShort(0, true),
            ", which ended in ",
            outcomeOf(w),
          ],
  ],
  "province-conquered": [
    (w) => [
      w.realm(0),
      " took ",
      w.place(),
      " from ",
      w.realm(1),
      " in ",
      w.warFor(0),
      ", and ",
      w.peopleList(),
      " came under its rule",
    ],
    (w) => [
      w.place(),
      ", where ",
      w.peopleList(),
      " lived, passed from ",
      w.realm(1),
      " to ",
      w.realm(0),
      " in ",
      w.warFor(0),
    ],
    (w) => [
      w.realm(0),
      " conquered ",
      w.place(),
      " from ",
      w.realm(1),
      " in ",
      w.warFor(0),
      "; ",
      w.peopleList(),
      " there gained new rulers",
    ],
  ],
  revolt: [
    (w) => [
      w.peopleList(),
      " of ",
      w.provinces(),
      " rose against ",
      w.realm(0),
      ", starting from ",
      w.place(),
    ],
    (w) => [
      "Revolt broke out in ",
      w.place(),
      " against ",
      w.realm(0),
      ", and ",
      w.peopleList(),
      " of ",
      w.provinces(),
      " refused its rule",
    ],
  ],
  // Subjects: the new ruler, the late ruler, then the regent if there is one.
  succession: [
    (w) => {
      if (noHeir(w.e)) {
        return [
          "In ",
          w.place(),
          ", ",
          w.ruler(1),
          " died with no heir by law, and ",
          w.heir(),
          " was chosen to rule ",
          w.realm(0),
          w.regentClause(),
        ];
      }
      if (electedByLaw(w.e)) {
        return [
          "In ",
          w.place(),
          ", ",
          w.ruler(1),
          " died and ",
          w.heir(),
          " was elected to rule ",
          w.realm(0),
          w.regentClause(),
        ];
      }
      return [
        "In ",
        w.place(),
        ", ",
        w.ruler(1),
        " died and ",
        w.heir(),
        " succeeded to ",
        w.realm(0),
        w.regentClause(),
      ];
    },
    (w) => {
      if (noHeir(w.e)) {
        return [
          "When ",
          w.ruler(1),
          " died in ",
          w.place(),
          " with no heir by law, ",
          w.realm(0),
          " passed to ",
          w.heir(),
          w.regentClause(),
        ];
      }
      if (electedByLaw(w.e)) {
        return [
          "On the death of ",
          w.ruler(1),
          " in ",
          w.place(),
          ", the notables of ",
          w.realm(0),
          " elected ",
          w.heir(),
          w.regentClause(),
        ];
      }
      return [
        "On the death of ",
        w.ruler(1),
        " in ",
        w.place(),
        ", ",
        w.heir(),
        " came to rule ",
        w.realm(0),
        w.regentClause(),
      ];
    },
  ],
  // Subjects: the usurper, the deposed ruler, then the regent if there was one other than the usurper.
  usurpation: [
    (w) => [
      "In ",
      w.place(),
      ", ",
      w.ruler(0),
      " seized the throne of ",
      w.realm(0),
      " from ",
      w.ruler(1),
    ],
    (w) => [
      w.ruler(0),
      " overthrew ",
      w.ruler(1),
      " in ",
      w.place(),
      " and took ",
      w.realm(0),
      " for ",
      w.self(0),
    ],
  ],
  // Subjects: the founder, then the dynasty.
  "dynasty-founded": [
    (w) => [
      "In ",
      w.place(),
      ", ",
      w.subject(0),
      " founded ",
      w.subjectHouse(1),
      " as ruler of ",
      w.realm(0),
    ],
    (w) => [
      w.subjectHouse(1),
      " began with ",
      w.subject(0),
      ", ruler of ",
      w.realm(0),
      ", in ",
      w.place(),
    ],
  ],
  // Subjects: the founder, the branch, then the senior dynasty.
  "cadet-branch-founded": [
    (w) => [
      "In ",
      w.place(),
      ", ",
      w.subject(0),
      " founded ",
      w.subjectHouse(1),
      ", a cadet branch of ",
      w.subjectHouse(2),
      ", to rule ",
      w.realm(0),
    ],
    (w) => [
      w.subjectHouse(1),
      " branched from ",
      w.subjectHouse(2),
      " when ",
      w.subject(0),
      " took ",
      w.realm(0),
      " in ",
      w.place(),
    ],
  ],
  // Subjects: the dynasty, then its last member.
  "dynasty-extinct": [
    (w) => [
      "With the death of ",
      w.subject(1),
      " in ",
      w.place(),
      ", ",
      w.subjectHouse(0),
      " died out",
    ],
    (w) => [w.subjectHouse(0), " ended with the death of ", w.subject(1), " in ", w.place()],
  ],
  "law-changed": [
    (w) => ["In ", w.place(), ", ", w.realm(0), " changed its law of succession to ", w.lawWords()],
    (w) => [
      "In ",
      w.place(),
      " the rulers of ",
      w.realm(0),
      " were from then on chosen by ",
      w.lawWords(),
    ],
  ],
  // Subjects: the route; settlements: its two markets; realms: their owners.
  "route-opened": [
    (w) => [
      "A ",
      w.routeWord(),
      " opened from ",
      w.settlement(0),
      " in ",
      w.place(),
      " to ",
      w.settlement(1),
      ", carrying ",
      w.routeGoods(),
      w.realmsTail(),
    ],
    (w) => [
      "Merchants of ",
      w.settlement(0),
      " in ",
      w.place(),
      " and of ",
      w.settlement(1),
      " opened a ",
      w.routeWord(),
      " for ",
      w.routeGoods(),
      w.realmsTail(),
    ],
  ],
  "route-closed": [
    (w) => [
      "The ",
      w.routeWord(),
      " from ",
      w.settlement(0),
      " in ",
      w.place(),
      " to ",
      w.settlement(1),
      " closed",
      w.realmsTail(),
    ],
    (w) => [
      "Trade in ",
      w.routeGoods(),
      " ceased from ",
      w.settlement(0),
      " in ",
      w.place(),
      " to ",
      w.settlement(1),
      w.realmsTail(", in ", ", across the border of "),
    ],
  ],
  // Subjects: the husband, then the wife; realms: the husband's house's, then the wife's.
  "royal-marriage": [
    (w) => [
      "In ",
      w.place(),
      ", ",
      w.subject(0),
      " of ",
      w.realm(0),
      " married ",
      w.subject(1),
      " of ",
      w.realm(1),
    ],
    (w) => [
      w.subject(1),
      " of ",
      w.realm(1),
      " was wed to ",
      w.subject(0),
      " of ",
      w.realm(0),
      " in ",
      w.place(),
    ],
  ],
  // Subjects: the bride, then the husband; realms: the receiver, then the giver.
  // Subjects: the bride and the groom of a dowry, or the treaty of a sale.
  "province-transferred": [
    (w) =>
      sold(w)
        ? [w.realm(1), " sold ", w.place(), " to ", w.realm(0)]
        : [w.realm(1), " gave ", w.place(), " to ", w.realm(0), " as the dowry of ", w.subject(0)],
    (w) =>
      sold(w)
        ? [w.place(), " was sold by ", w.realm(1), " to ", w.realm(0)]
        : [
            w.place(),
            " passed from ",
            w.realm(1),
            " to ",
            w.realm(0),
            " with ",
            w.subject(0),
            ", the bride of ",
            w.subject(1),
          ],
  ],
  // Realms: the two allies.
  "alliance-formed": [
    (w) => [w.realm(0), " and ", w.realm(1), " made an alliance at ", w.place()],
    (w) => ["At ", w.place(), ", ", w.realm(0), " swore an alliance with ", w.realm(1)],
  ],
  "alliance-ended": [
    (w) => [w.realm(0), " and ", w.realm(1), " ended their alliance at ", w.place()],
    (w) => [
      "At ",
      w.place(),
      ", the alliance of ",
      w.realm(0),
      " and ",
      w.realm(1),
      " was dissolved",
    ],
  ],
  // Realms: the vassal, then the overlord.
  "vassal-sworn": [
    (w) => [w.realm(0), " swore fealty to ", w.realm(1), " at ", w.place()],
    (w) => ["At ", w.place(), ", ", w.realm(0), " became a vassal of ", w.realm(1)],
  ],
  "vassal-freed": [
    (w) => [w.realm(0), " was freed of its fealty to ", w.realm(1), " at ", w.place()],
    (w) => ["At ", w.place(), ", ", w.realm(0), " was no longer a vassal of ", w.realm(1)],
  ],
  // Realms: the payer, then the receiver of a tribute.
  "treaty-signed": [
    (w) => [w.realm(0), " agreed at ", w.place(), " to pay tribute to ", w.realm(1)],
    (w) => ["At ", w.place(), ", ", w.realm(0), " bound itself to pay tribute to ", w.realm(1)],
  ],
  "treaty-ended": [
    (w) => [w.realm(0), " paid its last tribute to ", w.realm(1), " at ", w.place()],
    (w) => [
      "At ",
      w.place(),
      ", the tribute of ",
      w.realm(0),
      " to ",
      w.realm(1),
      " came to an end",
    ],
  ],
  // Subjects: the epidemic; settlements: the market where it broke out.
  "epidemic-began": [
    (w) => [w.epidemic(w.e.subjects[0]?.id), " broke out at ", w.settlement(0), " in ", w.place()],
    (w) => [
      "At ",
      w.settlement(0),
      " in ",
      w.place(),
      ", the first fell sick with ",
      w.epidemic(w.e.subjects[0]?.id),
    ],
  ],
  // Subjects: the epidemic; realms: the realm it reached, at the event's province.
  "epidemic-reached": [
    (w) => [w.epidemic(w.e.subjects[0]?.id), " reached ", w.realm(0), " at ", w.place()],
    (w) => ["At ", w.place(), ", ", w.realm(0), " was struck by ", w.epidemic(w.e.subjects[0]?.id)],
  ],
  // Subjects: the epidemic; settlements: the market where it broke out.
  "epidemic-ended": [
    (w) => [
      w.epidemic(w.e.subjects[0]?.id),
      ", which broke out at ",
      w.settlement(0),
      ", died out, having killed ",
      tollOf(w),
    ],
    (w) => [
      "The last of the sick recovered from ",
      w.epidemic(w.e.subjects[0]?.id),
      ", which had killed ",
      tollOf(w),
      " since it broke out at ",
      w.settlement(0),
    ],
  ],
  // Subjects: the religion, then its prophet; peoples: the prophet's; settlements: the city where it began.
  "religion-founded": [
    (w) => [
      w.person(w.e.subjects[1]?.id, "a prophet"),
      " of ",
      w.people(0),
      " began to preach ",
      w.faith(w.e.subjects[0]?.id),
      " at ",
      w.settlement(0),
      " in ",
      w.place(),
    ],
    (w) => [
      "At ",
      w.settlement(0),
      " in ",
      w.place(),
      ", the prophet ",
      w.person(w.e.subjects[1]?.id, "a prophet"),
      " of ",
      w.people(0),
      " founded ",
      w.faith(w.e.subjects[0]?.id),
    ],
  ],
  // Subjects: the new religion, then the one it broke from; realms: the realm that took it up.
  "religion-schism": [
    (w) => [
      "At ",
      w.place(),
      ", ",
      w.faith(w.e.subjects[0]?.id),
      " broke away from ",
      w.faith(w.e.subjects[1]?.id),
      " and spread through ",
      w.realm(0),
    ],
    (w) => [
      w.realm(0),
      " split from ",
      w.faith(w.e.subjects[1]?.id),
      " at ",
      w.place(),
      " to follow ",
      w.faith(w.e.subjects[0]?.id),
    ],
  ],
  // Subjects: the religion taken up.
  "realm-converted": [
    (w) => [w.realm(0), " took up ", w.faith(w.e.subjects[0]?.id), " at ", w.place()],
    (w) => ["At ", w.place(), ", ", w.realm(0), " converted to ", w.faith(w.e.subjects[0]?.id)],
  ],
  // Realms: the realm; the effect: the innovation.
  "innovation-appeared": [
    (w) => [
      innovationWords(w).phrase,
      " was first ",
      innovationWords(w).done,
      " in ",
      w.place(),
      ", in ",
      w.realm(0),
    ],
    (w) => [
      "In ",
      w.place(),
      ", ",
      w.realm(0),
      " was the first to ",
      innovationWords(w).act,
      " ",
      innovationWords(w).phrase,
    ],
  ],
  // Realms: the realm that adopts it (the cause names the realm it came from).
  "innovation-adopted": [
    (w) => ["In ", w.place(), ", ", w.realm(0), " took up ", innovationWords(w).phrase],
    (w) => [w.realm(0), " learned ", innovationWords(w).phrase, ", in ", w.place()],
  ],
  // Landmarks. Subjects: the landmark, then for a tomb the ruler it honours or for a palace the
  // ruler who raised it; realms: the builder (begun, built), the sacker (damaged), the owner (rebuilt).
  "landmark-begun": [
    (w) => [w.realm(0), " began ", landmarkName(w), landmarkSite(w), inMemory(w)],
    (w) => [
      "In ",
      w.place(),
      ", ",
      w.realm(0),
      " set to work on ",
      landmarkName(w),
      atTown(w),
      inMemory(w),
    ],
  ],
  "landmark-built": [
    (w) =>
      w.e.realms.length > 0
        ? [w.realm(0), " finished ", landmarkName(w), landmarkSite(w)]
        : [landmarkName(w), landmarkWas(w, "finished"), landmarkSite(w)],
    (w) =>
      w.e.realms.length > 0
        ? [
            "In ",
            w.place(),
            ", the builders of ",
            w.realm(0),
            " finished ",
            landmarkName(w),
            atTown(w),
          ]
        : ["In ", w.place(), ", the builders finished ", landmarkName(w), atTown(w)],
  ],
  "landmark-damaged": [
    (w) =>
      w.e.realms.length > 0
        ? [
            landmarkName(w),
            landmarkAside(w),
            landmarkWas(w, "damaged"),
            " when ",
            w.realm(0),
            " took the province",
          ]
        : [landmarkName(w), landmarkAside(w), landmarkVerb(w, " fell", " fell"), " into disrepair"],
    (w) =>
      w.e.realms.length > 0
        ? [
            "In ",
            w.place(),
            ", ",
            w.realm(0),
            " damaged ",
            landmarkName(w),
            atTown(w),
            " in the fighting",
          ]
        : [
            "In ",
            w.place(),
            ", ",
            landmarkName(w),
            atTown(w),
            landmarkVerb(w, " fell", " fell"),
            " into disrepair",
          ],
  ],
  "landmark-rebuilt": [
    (w) => [w.realm(0), " rebuilt ", landmarkName(w), landmarkSite(w)],
    (w) => [
      "In ",
      w.place(),
      ", ",
      landmarkName(w),
      atTown(w),
      landmarkWas(w, "rebuilt"),
      " by ",
      w.realm(0),
    ],
  ],
  "landmark-ruined": [
    (w) => [landmarkName(w), landmarkAside(w), landmarkVerb(w, " lay", " lay"), " in ruins"],
    (w) => ["In ", w.place(), ", ", landmarkName(w), atTown(w), landmarkWas(w, "left to ruin")],
  ],
  // Peoples: the people whose trait moved; the effect: the trait and its new value.
  "culture-shifted": [
    (w) => ["From ", w.place(), " to their farthest lands, ", w.people(0), shiftWords(w)],
    (w) => ["Around ", w.place(), ", ", w.people(0), shiftWords(w)],
  ],
  // Peoples: the province's people, then its rulers'; realms: the realm that held it.
  "province-assimilated": [
    (w) => [
      "In ",
      w.place(),
      ", ",
      w.people(0),
      " took up the ways of ",
      w.people(1),
      " under ",
      w.realm(0),
      lastOfWords(w),
    ],
    (w) => [
      w.people(0),
      " of ",
      w.place(),
      " became ",
      w.people(1),
      ", the people of ",
      w.realm(0),
      lastOfWords(w),
    ],
  ],
  // Settlements: the settlement, under its new name; peoples: who named it.
  "settlement-renamed": [
    (w) => [
      formerName(w),
      " in ",
      w.place(),
      " came to be called ",
      w.settlement(0),
      " by ",
      w.people(0),
    ],
    (w) => [
      "In ",
      w.place(),
      ", ",
      w.people(0),
      " renamed ",
      formerName(w),
      " as ",
      w.settlement(0),
      ", the same name in their own tongue",
    ],
  ],
  // Peoples: the people of the province.
  "province-converted": [
    (w) => [w.people(0), " of ", w.place(), " turned to ", w.faith(w.e.subjects[0]?.id)],
    (w) => ["In ", w.place(), ", ", w.people(0), " took up ", w.faith(w.e.subjects[0]?.id)],
  ],
  // Subjects: the heir, the late ruler, then a regent; realms: the crown that lasts, then the one joined to it.
  "realm-inherited": [
    (w) => [
      "On the death of ",
      w.subject(1),
      " in ",
      w.place(),
      ", ",
      w.subject(0),
      " inherited the crown, and ",
      w.realm(1),
      " was joined to ",
      w.realm(0),
      w.regentClause(),
    ],
    (w) => [
      "In ",
      w.place(),
      ", ",
      w.realm(1),
      " and ",
      w.realm(0),
      " came under one crown when ",
      w.subject(0),
      " succeeded ",
      w.subject(1),
      w.regentClause(),
    ],
  ],
  // Subjects: the younger son; realms: the new realm, then the one it was carved from.
  "realm-partitioned": [
    (w) => [
      "In ",
      w.place(),
      ", ",
      w.subject(0),
      ", a younger son, took his share of ",
      w.realm(1),
      " as ",
      w.realm(0),
      ", ruled from ",
      w.settlement(0),
      w.ofPeople(0, ", a realm of ", false),
    ],
    (w) => [
      w.realm(1),
      " was divided among the sons of its ruler, and ",
      w.subject(0),
      " took ",
      w.realm(0),
      " from it, with its seat at ",
      w.settlement(0),
      " in ",
      w.place(),
      w.ofPeople(0, ", a realm of ", false),
    ],
  ],
  // Subjects: the ruler, the regent until now, then the new regent if there is one.
  regency: [
    (w) =>
      nextRegent(w.e) < 0
        ? [
            "In ",
            w.place(),
            ", ",
            w.subject(0),
            " came of age and ruled ",
            w.realm(0),
            " without a regent",
          ]
        : [
            "In ",
            w.place(),
            ", ",
            w.subject(2),
            " became regent of ",
            w.realm(0),
            " for the young ",
            w.subject(0),
            " after ",
            w.subject(1),
            " died",
          ],
    (w) =>
      nextRegent(w.e) < 0
        ? [
            "The regency of ",
            w.subject(1),
            " over ",
            w.realm(0),
            " ended in ",
            w.place(),
            " as ",
            w.subject(0),
            " came of age",
          ]
        : [
            "On the death of the regent ",
            w.subject(1),
            " in ",
            w.place(),
            ", ",
            w.subject(2),
            " took up the regency of ",
            w.realm(0),
          ],
  ],
  "realm-fell": [
    (w) => [
      w.realm(0),
      w.ofPeople(0, ", the realm of "),
      " came to an end; its last capital was ",
      w.settlement(0),
      " in ",
      w.place(),
    ],
    (w) => [
      w.realmPeople(0),
      " lost ",
      w.realm(0),
      ", whose capital had been ",
      w.settlement(0),
      " in ",
      w.place(),
    ],
    (w) => [
      w.realm(0),
      " fell, and ",
      w.realmPeople(0),
      " no longer ruled from ",
      w.settlement(0),
      " in ",
      w.place(),
    ],
  ],
};

/** Whether a succession found no heir and the realm took a new ruler. */
const noHeir = (e: HistoryEvent): boolean =>
  e.causes.some((c) => c.kind === "condition" && c.code === "no-heir");

/** Whether a succession followed an elective law. */
const electedByLaw = (e: HistoryEvent): boolean =>
  e.causes.some(
    (c) => c.kind === "condition" && c.code === "law" && SUCCESSION_LAWS[c.value] === "elective",
  );

/**
 * What `heir` is to `late` when they are close kin, by `heir`'s sex: son, brother, father,
 * grandson, nephew or cousin (and the female words); null otherwise.
 */
function kinTie(chars: readonly Character[], heir: Character, late: Character): string | null {
  const male = heir.sex === "male";
  const word = (m: string, f: string): string => (male ? m : f);
  const parentsOf = (c: Character | undefined): number[] =>
    c === undefined ? [] : [c.father, c.mother].filter((p) => p >= 0);
  const siblings = (a: Character | undefined, b: Character | undefined): boolean =>
    a !== undefined &&
    b !== undefined &&
    a.id !== b.id &&
    parentsOf(a).some((p) => parentsOf(b).includes(p));
  if (parentsOf(heir).includes(late.id)) return word("son", "daughter");
  if (parentsOf(late).includes(heir.id)) return word("father", "mother");
  if (siblings(heir, late)) return word("brother", "sister");
  const heirParents = parentsOf(heir).map((p) => chars[p]);
  if (heirParents.some((p) => parentsOf(p).includes(late.id)))
    return word("grandson", "granddaughter");
  if (heirParents.some((p) => siblings(p, late))) return word("nephew", "niece");
  const lateParents = parentsOf(late).map((p) => chars[p]);
  if (lateParents.some((p) => siblings(p, heir))) return word("uncle", "aunt");
  if (heirParents.some((p) => lateParents.some((q) => siblings(p, q)))) return "cousin";
  return null;
}

/** The regent a `regency` event hands over to, -1 when the regency ends. */
const nextRegent = (e: HistoryEvent): number => {
  for (const effect of e.effects) if (effect.kind === "regent") return effect.character;
  return -1;
};

/** Whether a `province-transferred` event is a sale (its subject is the treaty), not a dowry. */
const sold = (w: Writer): boolean => w.e.subjects[0]?.kind === "treaty";

/** How each innovation is done: "built" and "build" a watermill, "used" and "use" the compass. */
const INNOVATION_VERBS: Record<string, readonly [string, string]> = {
  watermill: ["built", "build"],
  windmill: ["built", "build"],
  "stone-castle": ["built", "build"],
  bastion: ["built", "build"],
  cog: ["built", "build"],
  carrack: ["built", "build"],
  "three-field": ["practised", "practise"],
  "mounted-warfare": ["practised", "practise"],
};

/** The innovation of the event's `innovation` effect: its phrase, and its verb done and to do. */
function innovationWords(w: Writer): { phrase: string; done: string; act: string } {
  const f = w.e.effects.find((x) => x.kind === "innovation");
  const def = f !== undefined && f.kind === "innovation" ? INNOVATIONS[f.innovation] : undefined;
  if (def === undefined) return { phrase: "a new craft", done: "used", act: "use" };
  const [done, act] = INNOVATION_VERBS[def.id] ?? ["used", "use"];
  return { phrase: def.phrase, done, act };
}

/** The landmark that is the event's first subject, by name. */
function landmarkName(w: Writer): string {
  return w.landmark(w.e.subjects[0]?.kind === "landmark" ? w.e.subjects[0].id : undefined);
}

/** The landmark that is the event's first subject. */
function landmarkOf(w: Writer) {
  const s = w.e.subjects[0];
  return s?.kind === "landmark" ? w.world.society.history.landmarks[s.id] : undefined;
}

/** " at <town>, in <province>" for a landmark in a settlement, " in <province>" for one in open country. */
function landmarkSite(w: Writer): Piece[] {
  return w.e.settlements.length > 0
    ? [" at ", w.settlement(0), ", in ", w.place()]
    : [" in ", w.place()];
}

/**
 * The site between a landmark's name and its verb: ", at <town> in <province>," for one in a
 * settlement, " in <province>" for one in open country.
 */
function landmarkAside(w: Writer): Piece[] {
  return w.e.settlements.length > 0
    ? [", at ", w.settlement(0), " in ", w.place(), ","]
    : [" in ", w.place()];
}

/** ", at <town>" for a landmark in a settlement, else nothing (the province is named already). */
function atTown(w: Writer): Piece[] {
  return w.e.settlements.length > 0 ? [" at ", w.settlement(0)] : [];
}

/** The verb for the landmark: `plural` for Standing Stones and Walls, `one` for the rest. */
function landmarkVerb(w: Writer, one: string, plural: string): string {
  const kind = landmarkOf(w)?.kind;
  return kind === "standing-stones" || kind === "walls" ? plural : one;
}

/** " was <done>" or " were <done>", as the landmark's name agrees. */
function landmarkWas(w: Writer, done: string): string {
  return `${landmarkVerb(w, " was", " were")} ${done}`;
}

/** ", in memory of <ruler>" for a tomb, else nothing. */
function inMemory(w: Writer): string {
  const l = w.world.society.history.landmarks[w.e.subjects[0]?.id ?? -1];
  const ruler = w.e.subjects[1];
  return l?.kind === "tomb" && ruler?.kind === "character"
    ? `, in memory of ${w.person(ruler.id)}`
    : "";
}

/** What a people became when a trait moved into its band: little, some or much of it. */
const SHIFT: Record<CultureTrait, readonly [string, string, string]> = {
  // The middle band reads the same whichever way the trait moved into it.
  seafaring: [
    " kept away from the sea",
    " put to sea only now and then",
    " became a seafaring people",
  ],
  martial: [" turned away from war", " fought only when they had to", " became a warlike people"],
  mercantile: [
    " gave up most of their trade",
    " traded only now and then",
    " became a people of traders",
  ],
};

function shiftWords(w: Writer): string {
  const f = w.e.effects.find((x) => x.kind === "culture");
  return f === undefined || f.kind !== "culture"
    ? " changed their ways"
    : SHIFT[f.trait][bandAt(f.value) as 0 | 1 | 2];
}

/** ", and no province of theirs was left" when the event ended the first people. */
function lastOfWords(w: Writer): string {
  const ended = w.e.effects.some((x) => x.kind === "people-alive" && !x.alive);
  return ended ? ", and no province of theirs was left" : "";
}

/** The name a renamed settlement went by before the event, as plain text. */
function formerName(w: Writer): string {
  const s = w.world.society.history.settlements[w.e.settlements[0] ?? -1];
  const f = w.e.effects.find((x) => x.kind === "settlement-name");
  if (s === undefined || f === undefined || f.kind !== "settlement-name") return "the town";
  const i = s.names.findIndex((n) => n.nameId === f.name);
  const before = i > 0 ? s.names[i - 1]!.nameId : s.nameId;
  return w.world.society.names[before]?.text ?? "the town";
}

/** Shares of the known world's people an epidemic killed, in words, the largest first. */
const SHARES: readonly (readonly [number, string])[] = [
  [3 / 4, "three quarters"],
  [2 / 3, "two thirds"],
  [1 / 2, "half"],
  [2 / 5, "two fifths"],
  [1 / 3, "a third"],
  [1 / 4, "a quarter"],
  [1 / 5, "a fifth"],
  [1 / 6, "a sixth"],
  [1 / 8, "an eighth"],
  [1 / 10, "a tenth"],
  [1 / 20, "one in twenty"],
];
/** Below this share of the known world, a toll is told as a count of people. */
const SHARE_FLOOR = 0.045;

/**
 * What an epidemic killed: the nearest share of the known world's people when it took at least
 * `SHARE_FLOOR` of them ("about a third of the people of the known world"), else a rounded count
 * and the realms it reached ("about 3,000 people in 2 realms").
 */
function tollOf(w: Writer): string {
  const e = w.world.society.history.epidemics[w.e.subjects[0]?.id ?? -1];
  if (e === undefined) return "many people";
  const share = e.population > 0 ? e.deaths / e.population : 0;
  if (share >= SHARE_FLOOR) {
    let best = SHARES[0]!;
    let off = Infinity;
    for (const s of SHARES) {
      const ratio = share > s[0] ? share / s[0] : s[0] / share;
      if (ratio < off) [best, off] = [s, ratio];
    }
    return `about ${best[1]} of the people of the known world`;
  }
  const where = e.realms.length > 0 ? ` in ${plural(e.realms.length, "realm", "realms")}` : "";
  return `about ${roughly(e.deaths)} people${where}`;
}

/** The outcome of the war of a peace event, as the war's record gives it. */
function outcomeOf(w: Writer): string {
  const war = w.world.society.history.wars[w.e.wars[0] ?? -1];
  return (war === undefined ? undefined : OUTCOME[war.outcome]) ?? "an agreed peace";
}

/**
 * The sentence for an event, built only from the record. The pattern is one of the event type's
 * two or three, picked by the hash of the event id. Every link refers to the event's own place,
 * participants or causes; any participant a pattern leaves out is added at the end, so the
 * sentence always names them all.
 */
export function describeEvent(world: World, event: HistoryEvent): SentencePart[] {
  const choices = PATTERNS[event.type];
  const w = new Writer(world, event);
  const pattern = choices[hashString128(String(event.id))[0] % choices.length]!;
  let sentence = parts(...pattern(w));
  const first = sentence[0];
  if (typeof first === "string") sentence[0] = capitalise(first);

  const linked = new Set(
    sentence
      .filter((p): p is { ref: EntityRef; text: string } => typeof p !== "string" && "ref" in p)
      .map((p) => `${p.ref.kind}:${p.ref.id}`),
  );
  const missing: SentencePart[][] = [];
  const need = (kind: EntityKind, id: number): void => {
    if (id < 0 || linked.has(`${kind}:${id}`)) return;
    linked.add(`${kind}:${id}`);
    missing.push(w.link(kind, id, ""));
  };
  need("province", event.province);
  event.realms.forEach((id) => need("realm", id));
  event.peoples.forEach((id) => need("people", id));
  event.settlements.forEach((id) => need("settlement", id));
  event.wars.forEach((id) => need("war", id));
  if (missing.length > 0) sentence = parts(sentence, " (also named: ", joinList(missing), ")");
  return parts(sentence, ".");
}

/** The sentence of `describeEvent` as plain text. */
export function describePlain(world: World, event: HistoryEvent): string {
  return describeEvent(world, event)
    .map((p) => (typeof p === "string" ? p : p.text))
    .join("");
}
