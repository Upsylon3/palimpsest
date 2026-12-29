import { GOODS, cargoAt, type Good } from "../history/goods";
import type {
  Character,
  HistoryEvent,
  LandmarkKind,
  Reign,
  Route,
  RouteMode,
  War,
} from "../history/types";
import type { List } from "../list/list";
import type { World } from "../world/types";
import { reignsOf, rulerName, warGoalName, yearPart } from "./entity";
import type { SentencePart } from "./entity";
import { LAW_WORDS, Linker, counted, joinList, parts } from "./parts";

/** How a route of each mode is named. */
export const ROUTE_WORDS: Record<RouteMode, string> = {
  land: "trade road",
  river: "river route",
  sea: "sea lane",
};

/** Whether a landmark of a kind is named in the plural: Standing Stones, Walls. */
export const pluralLandmark = (kind: LandmarkKind): boolean =>
  kind === "standing-stones" || kind === "walls";

/** What a settlement of each role is called. */
export const TOWN_WORDS = ["village", "town", "city"] as const;

/** Everything a wording needs to write about one event: links to its own place and participants. */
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
   * the realm's people is not a participant, so a wording carries no comma of its own around it.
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
    const heir = chars.get(this.e.subjects[0]?.id ?? -1);
    const late = chars.get(this.e.subjects[1]?.id ?? -1);
    const name = this.ruler(0);
    if (heir === undefined || late === undefined) return name;
    const tie = kinTie(chars, heir, late);
    return tie === null ? name : `${late.sex === "male" ? "his" : "her"} ${tie} ${name}`;
  }
  /** The late ruler of a succession with the tie to the new one: "his father Shirau III". */
  late(): string {
    const chars = this.world.society.history.characters;
    const heir = chars.get(this.e.subjects[0]?.id ?? -1);
    const late = chars.get(this.e.subjects[1]?.id ?? -1);
    const name = this.ruler(1);
    if (heir === undefined || late === undefined) return name;
    const tie = kinTie(chars, late, heir);
    return tie === null ? name : `${heir.sex === "male" ? "his" : "her"} ${tie} ${name}`;
  }
  /** The event's `i`th subject with the tie to the `j`th when they are close kin: "his brother Nel". */
  tied(i: number, j: number): string {
    const chars = this.world.society.history.characters;
    const who = chars.get(this.e.subjects[i]?.id ?? -1);
    const of = chars.get(this.e.subjects[j]?.id ?? -1);
    if (who === undefined || of === undefined) return this.subject(i);
    const wed = this.world.society.history.marriages.some(
      (m) =>
        m.year <= this.e.year &&
        (m.ended < 0 || m.ended >= this.e.year) &&
        [m.husband, m.wife].includes(who.id) &&
        [m.husband, m.wife].includes(of.id),
    );
    const tie = wed ? (who.sex === "male" ? "husband" : "wife") : kinTie(chars, who, of);
    const name = this.subject(i);
    return tie === null ? name : `${of.sex === "male" ? "his" : "her"} ${tie} ${name}`;
  }
  /** How the reign of the `i`th subject over the event's first realm ended this year. */
  out(i: number): Reign["out"] {
    const { year, realms, subjects } = this.e;
    const reign = reignsOf(this.world.society.history, subjects[i]?.id ?? -1).find(
      (r) => r.realm === realms[0] && r.end === year,
    );
    return reign?.out ?? "";
  }
  /** "died", or "died of the plague" where the reign of the `i`th subject says so. */
  died(i: number): string {
    return this.out(i) === "plague" ? "died of the plague" : "died";
  }
  /** How many years the event's `i`th subject had ruled the event's realm, 0 when they had not. */
  reignYears(i: number): number {
    const { year, realms, subjects } = this.e;
    const reign = reignsOf(this.world.society.history, subjects[i]?.id ?? -1)
      .filter((r) => r.realm === realms[0] && r.start <= year)
      .at(-1);
    return reign === undefined ? 0 : year - reign.start;
  }
  /** Who led the `i`th realm of a battle: its ruler by regnal name, or a commander by name. */
  commander(i: number): string {
    return rulerName(this.world, this.e.subjects[i]?.id ?? -1, this.e.realms[i] ?? -1, this.e.year);
  }
  /** The house of the event's `i`th subject, a character, by name; null when they have none. */
  houseOf(i: number): string | null {
    const c = this.world.society.history.characters.get(this.e.subjects[i]?.id ?? -1);
    return c === undefined || c.dynasty < 0 ? null : this.house(c.dynasty);
  }
  /** The dynasty that is the event's `i`th subject, by name (`Linker.house`). */
  subjectHouse(i: number): string {
    const s = this.e.subjects[i];
    return this.house(s?.kind === "dynasty" ? s.id : -1);
  }
  /** "himself" or "herself" for the event's `i`th subject. */
  self(i: number): string {
    const c = this.world.society.history.characters.get(this.e.subjects[i]?.id ?? -1);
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
    const route = this.route();
    const goods = route === undefined ? [] : cargoAt(route, this.e.year).slice(0, 3);
    if (goods.length === 0) return "goods";
    if (goods.length === 1) return goods[0]!;
    return `${goods.slice(0, -1).join(", ")} and ${goods.at(-1)!}`;
  }
  /** The good a route turned to and the one it had carried most of before. */
  routeTurn(): { now: string; before: string } {
    const cargo = this.route()?.cargo ?? [];
    const i = cargo.findIndex((c) => c.year === this.e.year);
    return { now: cargo[i]?.goods[0] ?? "goods", before: cargo[i - 1]?.goods[0] ?? "other goods" };
  }
  /**
   * `within` and the realm for a route in one realm, `between` and the two realms for one joining
   * two ("X and Y"), then `closing`; else nothing.
   */
  realmsTail(within = " within ", between = " between ", closing = ""): SentencePart[] {
    if (this.e.realms.length === 0) return [];
    if (this.e.realms.length === 1) return parts(within, this.realm(0), closing);
    return parts(between, this.realm(0), " and ", this.realm(1), closing);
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
  /** Every settlement of the event: "A, B and C"; without the first when `rest` is true. */
  towns(rest = false): SentencePart[] {
    return joinList(this.e.settlements.map((_, i) => this.settlement(i)).slice(rest ? 1 : 0));
  }
  /** `lead` and the event's realms from the second on, or nothing when it has none. */
  otherRealms(lead: string): SentencePart[] {
    const rest = this.e.realms.map((_, i) => this.realm(i)).slice(1);
    return rest.length === 0 ? [] : parts(lead, joinList(rest));
  }
  /**
   * The places a disaster struck, the worst first: "A in <province>", "A in <province>, B and
   * five other places"; without the province when `placed` is false. The event names three at most;
   * its effects have them all.
   */
  struckPlaces(placed = true): SentencePart[] {
    const shown = this.e.settlements.map((_, i) =>
      i === 0 && placed ? parts(this.settlement(0), " in ", this.place()) : this.settlement(i),
    );
    const others = this.e.effects.filter((f) => f.kind === "damage").length - shown.length;
    if (others > 0) shown.push([counted(others, "other place", "other places")]);
    return joinList(shown);
  }
  /** The meaning of the `i`th settlement's name, in the language of its founders: "green stream". */
  meaning(i: number): string {
    const s = this.world.society.history.settlements[this.e.settlements[i] ?? -1];
    return this.world.society.names[s?.nameId ?? -1]?.gloss ?? "home";
  }
  /** What the event made of its settlement: "town"; `step` sizes away with -1 for the one before. */
  size(step = 0): string {
    for (const x of this.e.effects)
      if (x.kind === "settlement-role") return TOWN_WORDS[x.role + step] ?? TOWN_WORDS[x.role];
    return "settlement";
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
    const lands =
      ids.size <= GOAL_NAMES ? this.provinces() : parts("the borderlands of ", this.place());
    const prize = this.prize();
    return prize === null ? lands : parts(`the ${prize} of `, lands);
  }
  /** What the event's war is fought for if that is a good of the land, else null. */
  prize(): Good | null {
    const war = this.world.society.history.wars[this.e.wars[0] ?? -1];
    return war === undefined || war.good < 0 ? null : GOODS[war.good]!;
  }
  /** What the event's war is about. */
  private goalKind(): War["goalKind"] | undefined {
    return this.world.society.history.wars[this.e.wars[0] ?? -1]?.goalKind;
  }
  /** Whether the war is over land, and not for a throne or for freedom. */
  overLand(): boolean {
    const kind = this.goalKind();
    return kind !== "succession" && kind !== "independence";
  }
  /** Why a realm went to war: " over X and Y", " to put Z on its throne", " for its independence". */
  aim(): SentencePart[] {
    if (this.overLand()) return parts(" over ", this.goal());
    if (this.goalKind() === "independence") return [" for its independence"];
    const { claimant } = this.world.society.history.wars[this.e.wars[0]!]!;
    return [claimant < 0 ? " over its throne" : ` to put ${this.person(claimant)} on its throne`];
  }
  /** Where a war began: among its peoples, and at its place when the aim does not name it. */
  front(): SentencePart[] {
    return parts(this.amongPeoples(), this.overLand() ? [] : [" in ", this.place()]);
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
  /** The event's provinces, its place first: "A, B and C", "A, B and 20 other provinces". */
  provinces(): SentencePart[] {
    const ids = [...new Set([this.e.province, ...this.e.provinces].filter((p) => p >= 0))];
    return ids.length === 0 ? this.place() : this.namedList(ids, 3);
  }
  /**
   * `lead` and the event's provinces other than its place, or nothing when it has none: ", and held
   * A and B". The place is named beside them, so there are at most two.
   */
  others(lead: string): SentencePart[] {
    const ids = [...new Set(this.e.provinces.filter((p) => p >= 0 && p !== this.e.province))];
    return ids.length === 0 ? [] : parts(lead, this.namedList(ids, 2));
  }
  /** "A, B and C"; past `most` items the last one counts the rest: "A, B and four other provinces". */
  private namedList(ids: readonly number[], most: number): SentencePart[] {
    const named = ids.length > most ? most - 1 : most;
    const shown = ids.slice(0, named).map((id) => this.link("province", id, "a province"));
    if (ids.length > most)
      shown.push([counted(ids.length - named, "other province", "other provinces")]);
    return joinList(shown);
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
 * What `heir` is to `late` when they are close kin, by `heir`'s sex: son, brother, father,
 * grandson, nephew or cousin (and the female words); null otherwise.
 */
export function kinTie(chars: List<Character>, heir: Character, late: Character): string | null {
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
  const heirParents = parentsOf(heir).map((p) => chars.get(p));
  if (heirParents.some((p) => parentsOf(p).includes(late.id)))
    return word("grandson", "granddaughter");
  if (heirParents.some((p) => siblings(p, late))) return word("nephew", "niece");
  const lateParents = parentsOf(late).map((p) => chars.get(p));
  if (lateParents.some((p) => siblings(p, heir))) return word("uncle", "aunt");
  if (heirParents.some((p) => lateParents.some((q) => siblings(p, q)))) return "cousin";
  return null;
}
