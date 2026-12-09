import { hashString128 } from "../hash";
import type { Cause, ConditionCode, EventType, HistoryEvent } from "../history/types";
import type { World } from "../world/types";
import { displayName, formPhrase, governmentBefore } from "./entity";
import type { EntityKind, EntityRef, SentencePart } from "./entity";

export type { EntityKind, EntityRef, SentencePart } from "./entity";

type Piece = SentencePart | readonly Piece[];

/** Flattens pieces into parts, joining neighbouring strings. */
function parts(...pieces: Piece[]): SentencePart[] {
  const out: SentencePart[] = [];
  const push = (piece: Piece): void => {
    if (Array.isArray(piece)) {
      for (const p of piece as readonly Piece[]) push(p);
      return;
    }
    const p = piece as SentencePart;
    const last = out[out.length - 1];
    if (typeof p === "string" && typeof last === "string") out[out.length - 1] = last + p;
    else if (p !== "") out.push(p);
  };
  for (const piece of pieces) push(piece);
  return out;
}

const group = (n: number): string => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** "A", "A and B", "A, B and C" over lists of parts. */
function joinList(items: readonly SentencePart[][]): SentencePart[] {
  const out: Piece[] = [];
  items.forEach((item, i) => {
    if (i > 0) out.push(i === items.length - 1 ? " and " : ", ");
    out.push(item);
  });
  return parts(...out);
}

/** Makes links to entities, with the names they have in `year`. */
class Linker {
  constructor(
    readonly world: World,
    readonly year: number,
  ) {}

  /** A link to an entity named by the record, or `fallback` text when there is none (an id below 0). */
  link(kind: EntityKind, id: number | undefined, fallback: string): SentencePart[] {
    if (id === undefined || id < 0) return [fallback];
    const link = { ref: { kind, id }, text: displayName(this.world, { kind, id }, this.year) };
    // In running text a realm always takes the article, outside the link: "the Kingdom of X".
    return kind === "realm" ? ["the ", link] : [link];
  }
}

/** Everything a pattern needs to write about one event: links to its own place and participants. */
class Writer extends Linker {
  constructor(
    world: World,
    readonly e: HistoryEvent,
  ) {
    super(world, e.year);
  }

  realm(i: number): SentencePart[] {
    return this.link("realm", this.e.realms[i], "a realm");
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
    const shown = ids.slice(0, cap).map((id) => this.link("province", id, "a province"));
    if (ids.length <= cap) return joinList(shown);
    const lead: Piece[] = [];
    shown.forEach((p, i) => lead.push(i > 0 ? [", ", p] : p));
    return parts(lead, ` and ${plural(ids.length - cap, "other province", "other provinces")}`);
  }
  /** `lead` and the event's provinces, when it has others than its place: ", and held A and B". */
  others(lead: string): SentencePart[] {
    const ids = new Set(this.e.provinces.filter((p) => p >= 0 && p !== this.e.province));
    return ids.size === 0 ? [] : parts(lead, this.provinces());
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
    (w) => ["In ", w.place(), ", ", w.people(0), " began to keep their own history"],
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
    (w) => ["Famine struck ", w.provinces(), ", and ", w.peopleList(), " lost people to hunger"],
    (w) => ["The harvest failed in ", w.provinces(), ", where ", w.peopleList(), " lived"],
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
    (w) => {
      const form = formTaken(w.e);
      const before = governmentBefore(w.world.society.history, w.e.realms[0] ?? -1, w.e.id);
      return [
        w.realm(0),
        ", the realm of ",
        w.people(0),
        ", ",
        form === undefined ? "changed its government" : `took the form of ${formPhrase(form)}`,
        form === undefined || before === form ? "" : `, having been ${formPhrase(before)}`,
        ", ruled from ",
        w.settlement(0),
        " in ",
        w.place(),
      ];
    },
    (w) => {
      const form = formTaken(w.e);
      const before = governmentBefore(w.world.society.history, w.e.realms[0] ?? -1, w.e.id);
      return [
        "The government of ",
        w.realm(0),
        " changed",
        form === undefined || before === form
          ? ""
          : ` from ${formPhrase(before)} to ${formPhrase(form)}`,
        "; ",
        w.people(0),
        " ruled it from ",
        w.settlement(0),
        " in ",
        w.place(),
      ];
    },
  ],
  "capital-moved": [
    (w) => [
      w.realm(0),
      ", the realm of ",
      w.people(0),
      ", moved its capital to ",
      w.settlement(0),
      " in ",
      w.place(),
    ],
    (w) => [
      "The seat of ",
      w.realm(0),
      ", the realm of ",
      w.people(0),
      ", passed to ",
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
      w.provinces(),
      ", a quarrel of ",
      w.peopleList(),
      " that became ",
      w.war(0),
    ],
    (w) => [
      w.realm(0),
      " declared war on ",
      w.realm(1),
      " over ",
      w.provinces(),
      ", and so began ",
      w.war(0),
      ", a quarrel of ",
      w.peopleList(),
    ],
    (w) => [
      "Over ",
      w.provinces(),
      ", ",
      w.realm(0),
      " and ",
      w.realm(1),
      " went to war in ",
      w.war(0),
      ", a quarrel of ",
      w.peopleList(),
    ],
  ],
  battle: [
    (w) => [
      w.realm(0),
      ", a realm of ",
      w.people(0),
      ", defeated ",
      w.realm(1),
      ", a realm of ",
      w.people(1),
      ", in battle at ",
      w.place(),
      ", in ",
      w.war(0),
    ],
    (w) => [
      "Battle was joined at ",
      w.place(),
      " in ",
      w.war(0),
      ", and ",
      w.realm(0),
      " of ",
      w.people(0),
      " held the field against ",
      w.realm(1),
      " of ",
      w.people(1),
    ],
    (w) => [
      w.people(0),
      " under ",
      w.realm(0),
      " won at ",
      w.place(),
      " against ",
      w.people(1),
      " under ",
      w.realm(1),
      ", in ",
      w.war(0),
    ],
  ],
  peace: [
    (w) => [
      "Peace ended ",
      w.war(0),
      " over ",
      w.place(),
      ", with ",
      outcomeOf(w),
      "; ",
      w.realmList(),
      ", realms of ",
      w.peopleList(),
      ", laid down their arms",
    ],
    (w) => [
      w.realmList(),
      ", realms of ",
      w.peopleList(),
      ", made peace over ",
      w.place(),
      " after ",
      w.war(0),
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
      w.war(0),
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
      w.war(0),
    ],
    (w) => [
      "In ",
      w.war(0),
      ", ",
      w.realm(0),
      " conquered ",
      w.place(),
      " from ",
      w.realm(1),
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
  "realm-fell": [
    (w) => [
      w.realm(0),
      ", the realm of ",
      w.people(0),
      ", came to an end; its last capital was ",
      w.settlement(0),
      " in ",
      w.place(),
    ],
    (w) => [
      w.people(0),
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
      w.people(0),
      " no longer ruled from ",
      w.settlement(0),
      " in ",
      w.place(),
    ],
  ],
};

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
  if (typeof first === "string") sentence[0] = first.charAt(0).toUpperCase() + first.slice(1);

  const linked = new Set(
    sentence
      .filter((p): p is { ref: EntityRef; text: string } => typeof p !== "string")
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

type Condition = Extract<Cause, { kind: "condition" }>;

const CONDITIONS: Record<ConditionCode, (w: Linker, c: Condition) => Piece[]> = {
  "fertile-land": (w, c) => [
    "the land of ",
    w.link("province", c.province, "the homeland"),
    " was fertile, feeding about ",
    c.value.toFixed(1),
    " people for each km²",
  ],
  "population-pressure": (w, c) => [
    "the people of ",
    w.link("province", c.province, "the homeland"),
    " had filled ",
    `${Math.round(c.value * 100)} % of what the land could feed`,
  ],
  "sea-crossing": (w, c) => [
    w.link("province", c.province, "the shore"),
    " lay ",
    `${Math.round(c.value)} km`,
    " across the sea from the new land",
  ],
  growth: (w, c) =>
    c.realm >= 0
      ? [w.link("realm", c.realm, "the realm"), " had grown"]
      : ["the population of ", w.link("province", c.province, "the land"), " had grown"],
  decline: (w, c) =>
    c.realm >= 0
      ? [w.link("realm", c.realm, "the realm"), " had lost its strength"]
      : ["the population of ", w.link("province", c.province, "the land"), " had fallen"],
  "bad-harvest": (w, c) => [
    "the harvest failed around ",
    w.link("province", c.province, "the settled lands"),
    `, and about ${group(c.value)} people were lost`,
  ],
  "distance-from-kin": (w, c) => [
    w.link("province", c.province, "the new lands"),
    ` lay about ${group(c.value)} km from the homeland of the `,
    w.link("people", c.people, "people"),
  ],
  "separated-by-sea": (w, c) => [
    w.link("province", c.province, "the new lands"),
    ` had been cut off by the sea from the rest of the `,
    w.link("people", c.people, "people"),
    ` for ${plural(Math.round(c.value), "year", "years")}`,
  ],
  kinship: (w, c) => [
    "the ",
    w.link("people", c.people, "people"),
    " of ",
    w.link("province", c.province, "the province"),
    " were also found in ",
    w.link("realm", c.realm, "the realm"),
  ],
  "claim-on-kin": (w, c) => [
    w.link("realm", c.realm, "the rival"),
    ` held ${plural(Math.round(c.value), "province", "provinces")} of the `,
    w.link("people", c.people, "people"),
    ", among them ",
    w.link("province", c.province, "one"),
  ],
  "border-dispute": (w, c) => [
    w.link("province", c.province, "the border lands"),
    ` shared ${Math.round(c.value)} km of border with `,
    w.link("realm", c.realm, "the neighbour"),
  ],
  "strength-advantage": (w, c) => [
    "the forces of the ",
    w.link("people", c.people, "attacker"),
    ` were about ${c.value.toFixed(1)} times those of `,
    w.link("realm", c.realm, "the defender"),
  ],
  grievance: (w, c) =>
    c.province >= 0
      ? [
          w.link("province", c.province, "the province"),
          " chafed under the rule of ",
          w.link("realm", c.realm, "the realm"),
        ]
      : [
          "the ",
          w.link("people", c.people, "people"),
          " remembered a defeat by ",
          w.link("realm", c.realm, "the realm"),
          ` ${plural(Math.round(c.value), "year", "years")} before`,
        ],
  "foreign-rule": (w, c) => [
    w.link("province", c.province, "the province"),
    ", home of the ",
    w.link("people", c.people, "people"),
    ", was ruled by ",
    w.link("realm", c.realm, "a realm"),
    " of another people",
  ],
  overextension: (w, c) => [
    w.link("province", c.province, "the province"),
    ` lay ${plural(Math.round(c.value), "step", "steps")} from the capital of `,
    w.link("realm", c.realm, "the realm"),
  ],
  "lost-capital": (w, c) => [
    w.link("realm", c.realm, "the realm"),
    " had lost its capital",
    c.province >= 0 ? [" in ", w.link("province", c.province, "its province")] : "",
  ],
};

/**
 * Why an event happened, as a phrase that follows "because": an earlier event is a link to it
 * ("the battle in Year 201"), a condition a sentence about its province, realm and people.
 * Only the entities the cause itself names are linked. The names are those of `year`.
 */
export function describeCause(world: World, cause: Cause, year: number): SentencePart[] {
  const w = new Linker(world, year);
  if (cause.kind === "event") return w.link("event", cause.event, "an earlier event");
  return parts(...CONDITIONS[cause.code](w, cause));
}
