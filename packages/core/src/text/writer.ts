import type { Character, HistoryEvent, Route, RouteMode, War } from "../history/types";
import type { World } from "../world/types";
import { displayName, rulerName, yearPart } from "./entity";
import type { SentencePart } from "./entity";
import { LAW_WORDS, Linker, joinList, parts, plural } from "./parts";
import type { Piece } from "./parts";

/** How a route of each mode is named. */
const ROUTE_WORDS: Record<RouteMode, string> = {
  land: "trade road",
  river: "river route",
  sea: "sea lane",
};

/** Everything a pattern needs to write about one event: links to its own place and participants. */
export class Writer extends Linker {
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
