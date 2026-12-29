import { Biome } from "../biomes/biomes";
import { askedOf } from "../history/asks";
import { GOODS, type Good } from "../history/goods";
import type { Ask, HistoryEvent } from "../history/types";
import type { Family } from "../plan/families";
import { middleOf, type Point } from "../plan/geometry";
import { TRADES, tradeOf, type ChangeKind, type Legend } from "../plan/legends";
import type { Plan } from "../plan/plan";
import { streamBy } from "../plan/rivers";
import type { Prng } from "../rng/prng";
import { createStreams } from "../rng/streams";
import type { World } from "../world/types";
import { capitalise } from "./capitalise";
import { describeCause } from "./causes";
import { describeEvent } from "./describe";
import { characterName, epidemicName, landmarkName, type SentencePart } from "./entity";
import {
  counted,
  group,
  inWords,
  Linker,
  parts,
  plainText,
  say,
  years,
  yearSaid,
  type Piece,
  withArticle,
} from "./parts";
import { quarterName } from "./places";
import {
  ACTS,
  BEASTS,
  HOARDS,
  JOINED,
  NAME_WORDS,
  NOUN_SAID,
  NUISANCES,
  OPENINGS,
  TABLES,
  TRACES,
  TURNS,
  type Line,
} from "./tales";

/** A legend in words: who tells it, how it goes, what happened, and what was changed. */
export interface Told {
  /** The year of what it is about. */
  year: number;
  by: SentencePart[];
  tale: SentencePart[];
  record: SentencePart[];
  changed: SentencePart[];
  /** A corner of the plan that has its name from the story. */
  mark: { name: string; at: Point } | null;
  /** The lines each sentence was made of, for the check that no two places tell the same. */
  shapes: string[];
}

/** What happened, as the tables of `tales.ts` name it. */
type Kind =
  | "siege"
  | "sack"
  | "fire"
  | "flood"
  | "earthquake"
  | "raid"
  | "eruption"
  | "conquest"
  | "founding"
  | "market"
  | "walls"
  | "landmark"
  | "faith"
  | "sickness"
  | "newcomers"
  | "crossing"
  | "craft"
  | "court"
  | "harbour";

/** What a place has told already, over all its tales. */
interface Memory {
  lines: Set<string>;
  /** How often each table was used. */
  turns: Map<string, number>;
  spots: Set<string>;
}

interface Spot {
  said: Piece;
  at: Point | null;
}

/** What the words of a tale have shown so far; replaced, never changed, so that a line can be undone. */
interface State {
  /** Whose the thing of the story is, once somebody is in it: "Hanno's", "the miller's". */
  owner: string | null;
  shown: readonly ChangeKind[];
  gate: Piece | null;
  neighbour: Piece | null;
  /** The places named so far. */
  named: readonly number[];
  spots: readonly Spot[];
  /** What a slot drew for the story to be remembered by. */
  thing: string;
  lines: readonly string[];
  mark: Told["mark"];
}

/** Things that can lie in a house for some hundred years. */
const KEPT = new Set(
  (
    "bolt rope lamp hinge bell coat hat broom letter coffin key receipt signpost paper helmet bucket " +
    "torch glove anvil hammer chair door ring axle doorstep shutter cup post bed table seal chest " +
    "bag spoon key pebble ledger rope broom shirt candle"
  ).split(" "),
);

/** What a line can ask the teller for in braces, besides the tables of `tales.ts` and `{who}`. */
export const SLOTS = [
  ...["town", "gate", "way", "neighbour", "spot", "there", "temple", "mill", "water", "stream"],
  ...["foe", "enemy", "realm", "lord", "lord-he", "lord-him", "other", "quarter", "landmark"],
  ...["mountain", "loot"],
  ...["wall", "stuff", "taste", "nuisance", "trade", "trades", "act", "family", "faith"],
  ...["he", "him", "his", "few", "span", "beast", "hoard"],
  ...[
    "noun",
    "word",
    "adjective",
    "noun-tale",
    "adjective-tale",
    "rite",
    "owned",
    "Owned",
    "means",
  ],
] as const;
type Slot = (typeof SLOTS)[number];

/** What a line can make a condition of, as `{?x}`; the last ones are kinds of landmarks. */
export const CONDITIONS = [
  ...["walls", "stone", "market", "river", "sea", "cold", "timber", "dry", "crowded"],
  ...["kept", "short", "any-hour", "house", "lost", "name", "by-land", "wine"],
  ...["after-flood", "after-fire", "after-sack", "after-conquest", "after-end", "after-earthquake"],
  ...["after-peace", "after-raid", "after-eruption"],
  ...["since-fire", "since-flood", "since-siege", "since-sack", "since-earthquake"],
  ...["since-sickness", "since-market", "since-conquest", "since-founding"],
  ...["since-raid", "since-eruption"],
  ...["bridge", "standing-stones", "monastery", "lighthouse", "tomb", "castle"],
  ...["statue", "arena", "observatory"],
] as const;

const AFTER: Partial<Record<HistoryEvent["type"], string>> = {
  flood: "after-flood",
  fire: "after-fire",
  "settlement-sacked": "after-sack",
  "province-conquered": "after-conquest",
  "settlement-abandoned": "after-end",
  earthquake: "after-earthquake",
  raid: "after-raid",
  eruption: "after-eruption",
  peace: "after-peace",
};

/** What a place still talks of a generation later. */
const SINCE: Partial<Record<HistoryEvent["type"], string>> = {
  flood: "since-flood",
  fire: "since-fire",
  siege: "since-siege",
  "settlement-sacked": "since-sack",
  earthquake: "since-earthquake",
  raid: "since-raid",
  eruption: "since-eruption",
  "market-granted": "since-market",
  "province-conquered": "since-conquest",
};

/** Kinds that are never told without how they began. */
const BEGUN: readonly Kind[] = [
  ...(["siege", "sack", "fire", "flood", "earthquake", "raid", "eruption"] as const),
  ...(["conquest", "sickness"] as const),
];

/** Who "they" are at the start of a tale of arrivals. */
const THEY: Partial<Record<Kind, string>> = {
  founding: "The first people here",
  newcomers: "The newcomers",
};

/** What raiders are said to have come for, by its place in `GOODS`. */
const CARRIED: Partial<Record<Good, string>> = {
  grain: "the harvest",
  livestock: "the herds",
  salt: "the salt",
  ore: "the ore",
  furs: "the furs",
  honey: "the honey",
  wine: "the wine",
  oil: "the oil",
  horses: "the horses",
  dyes: "the dyes",
  spices: "the spices",
  incense: "the incense",
  ivory: "the ivory",
  amber: "the amber",
  pearls: "the pearls",
  gems: "the gems",
  tea: "the tea",
  silver: "the silver",
  arms: "the arms",
  cloth: "the cloth",
  glass: "the glass",
  silk: "the silk",
  sugar: "the sugar",
  paper: "the paper",
  porcelain: "the porcelain",
};

const FEW = [3, 5, 7, 9, 12] as const;

/** What the water tasted of before it happened. */
const TASTES: Partial<Record<Kind, string>> = {
  fire: "smoke",
  earthquake: "iron",
  eruption: "ash",
};

const RANKS = new WeakMap<World, Int32Array>();

/** A number for each place, in a row for those of one province, so that they are dealt other lines. */
function rankOf(world: World, settlement: number): number {
  let ranks = RANKS.get(world);
  if (ranks === undefined) {
    const { settlements } = world.society.history;
    const order = settlements.map((_, i) => i);
    order.sort((a, b) => settlements[a]!.province - settlements[b]!.province || a - b);
    ranks = new Int32Array(order.length);
    for (const [i, s] of order.entries()) ranks[s] = i;
    RANKS.set(world, ranks);
  }
  return ranks[settlement]!;
}

/** Puts a place's legend together from the lines of `tales.ts` and what stood there at the time. */
class Tale extends Linker {
  private readonly now: Linker;
  private readonly rng: Prng;
  readonly town: Piece;
  s: State = {
    owner: null,
    shown: [],
    gate: null,
    neighbour: null,
    named: [],
    spots: [],
    thing: "",
    lines: [],
    mark: null,
  };
  private turn: Line | null = null;
  /** Whether the thing of the story is the hero's: the line that brings it in must name them. */
  private owns = false;
  /** In how many ways the lines that make up the tale so far could be combined. */
  private ways = 1;
  /** What the place still talked of in that year. */
  private readonly recent: ReadonlySet<string>;

  constructor(
    world: World,
    readonly plan: Plan,
    readonly families: readonly Family[],
    readonly legend: Legend,
    readonly event: HistoryEvent | null,
    readonly kind: Kind,
    year: number,
    private readonly memory: Memory,
  ) {
    super(world, year, event?.id);
    this.rng = createStreams(`legend/${legend.pick}`)("words");
    this.now = new Linker(world, world.society.history.years);
    this.town = this.now.link("settlement", plan.settlement, "the place");
    const { events, settlements } = world.society.history;
    const recent = new Set<string>();
    for (let i = 0; i < events.length; i++) {
      if (events.year(i) < year - 25) continue;
      if (events.year(i) >= year) break;
      const since = SINCE[events.type(i)];
      if (since === undefined) continue;
      const e = events.get(i)!;
      const here =
        e.settlements.includes(plan.settlement) ||
        (e.type === "province-conquered" &&
          e.province === settlements[plan.settlement]!.province &&
          e.year > plan.founded);
      if (here) recent.add(since);
    }
    if (plan.works.some((w) => w.kind === "graves" && w.from < year && w.from > year - 25))
      recent.add("since-sickness");
    if (year > plan.founded && year < plan.founded + 40) recent.add("since-founding");
    this.recent = recent;
  }

  /**
   * The order in which a place tries the lines of a table: those it can use, the ones it has told
   * already last. The lines that make up a tale (`main`) are dealt out in turn, so that two places
   * with the same first line have another second one: as many places in a row as there are ways to
   * combine the lines all tell another tale.
   */
  private order(table: string, lines: readonly string[], main: boolean): number[] {
    const named = this.s.thing !== "name";
    const able = lines.flatMap((x, i) => {
      const asks = [...x.matchAll(/\{(\?|owned|Owned)([^}]*)\}/g)];
      return asks.every((m) => (m[1] === "?" ? this.has(m[2]!) : named)) ? [i] : [];
    });
    const n = able.length;
    if (n === 0) return able;
    const { settlement } = this.plan;
    // Its next legend takes a line well away from those of the places around.
    const turns = this.memory.turns.get(table) ?? 0;
    const at = rankOf(this.world, settlement) + turns * Math.max(1, Math.round(n * 0.38));
    const { seed } = this.world.settings;
    let from = at % n;
    if (main) {
      let step = 1;
      while (step < n && common(1 + step * this.ways, n) > 1) step++;
      from = (Math.floor(at / this.ways) + step * at) % n;
      this.ways *= n;
      createStreams(`${seed}/legends/${table}`)("order").shuffle(able);
    } else createStreams(`${seed}/legends/${table}/${Math.floor(at / n)}`)("order").shuffle(able);
    const mine = [...able.slice(from), ...able.slice(0, from)];
    const told = (i: number): boolean => this.memory.lines.has(`${table}.${i}`);
    return [...mine.filter((i) => !told(i)), ...mine.filter(told)];
  }

  /** The first line of a table that can be filled and shows what is wanted. */
  private choose(
    table: string,
    lines: readonly string[],
    main = false,
    wanted: readonly ChangeKind[] = [],
  ): { said: Piece[]; i: number } | null {
    for (const i of this.order(table, lines, main)) {
      const before = this.s;
      const said = this.fill(lines[i]!);
      if (said !== null && wanted.every((w) => this.s.shown.includes(w))) {
        this.s = { ...this.s, lines: [...this.s.lines, `${table}.${i}`] };
        return { said, i };
      }
      this.s = before;
    }
    return null;
  }

  /** A line with its slots filled, or null when one of them cannot be. */
  private fill(line: string): Piece[] | null {
    const out: Piece[] = [];
    const bits = line.split(/(\{[^}]*\})/);
    for (const [i, bit] of bits.entries()) {
      if (!bit.startsWith("{")) {
        out.push(bit);
        continue;
      }
      const name = bit.slice(1, -1);
      const table = TABLES[name];
      let said: Piece | null;
      if (name.startsWith("?")) said = this.has(name.slice(1)) ? "" : null;
      else if (name.includes("|")) said = this.rng.pick(name.split("|"));
      else if (name === "who") said = this.meet(bits[i + 1]?.startsWith(",") ?? false);
      // A custom that has an "and" already gets no other.
      else if (name === "tail" && /, | and /.test(this.turn?.rite ?? "")) said = "";
      else if (table !== undefined) said = this.choose(name, table)?.said ?? null;
      else said = this.slot(name as Slot);
      if (said === null) return null;
      out.push(said);
    }
    return out;
  }

  /** How it began; null when the turn alone tells it. */
  opening(): Piece[] | null {
    const { changes } = this.legend;
    // What cannot end in something that is left of it begins somewhere at least.
    if (!BEGUN.includes(this.kind) && this.s.thing !== "" && !this.rng.chance(0.65)) return null;
    const about = [`${this.kind}:${changes[0]!.kind}`, this.kind].find((x) => x in OPENINGS);
    const lines = OPENINGS[about ?? "any"]!.map((x) => x.say);
    const wanted = changes.map((c) => c.kind).filter((k) => k === "swollen" || k === "moved");
    const table = `opening:${about ?? "any"}`;
    const { ways } = this;
    const best = this.choose(table, lines, true, wanted);
    if (best !== null) return best.said;
    this.ways = ways;
    return this.choose(table, lines, true)?.said ?? null;
  }

  /** What the story turns on. */
  turnOf(kind: ChangeKind): Piece[] | null {
    const special = `${kind}:${this.kind}`;
    const table = special in TURNS ? special : kind;
    const lines = TURNS[table] ?? [];
    const chosen = this.choose(
      table,
      lines.map((x) => x.say),
      true,
    );
    if (chosen === null) return null;
    this.turn = lines[chosen.i]!;
    this.owns = this.turn.say.includes("{who}");
    const thing = this.turn.thing === "*" ? this.s.thing : this.turn.thing;
    this.s = { ...this.s, thing: plainText(this.fill(thing) ?? thing) };
    return chosen.said;
  }

  /** What became of it, or what is left of it today; many stories that had a beginning just end. */
  ending(kind: ChangeKind, begun: boolean): Piece[] | null {
    if (kind === "betrayal" && this.s.owner !== null && this.rng.chance(0.45))
      return this.choose("fate", TABLES.fate!)?.said ?? null;
    if (this.s.thing === "") return null;
    if (begun && !this.rng.chance(kind === "named" ? 0.3 : 0.4)) return null;
    return this.choose("trace", TRACES, true)?.said ?? null;
  }

  joined(type: string): Piece[] | null {
    const lines = JOINED[type];
    return lines === undefined ? null : (this.choose(`joined:${type}`, lines)?.said ?? null);
  }

  /** What a line may ask for with `{?x}`. */
  private has(what: string): boolean {
    const { plan, event, year } = this;
    const cause = event?.causes[0];
    const code = cause?.kind === "condition" ? cause.code : "";
    switch (what) {
      case "walls":
        return plan.walls.some((w) => w.phases[0]!.year <= year);
      case "stone": {
        const raised = event?.effects.find((f) => f.kind === "walls");
        return raised?.kind === "walls" && raised.wall !== "palisade";
      }
      case "market":
        return plan.places.some((p) => p.marketYear <= year);
      case "river":
        return this.water() !== null && !this.bySea();
      case "sea":
        return this.bySea();
      case "cold":
        return ([Biome.Ice, Biome.Tundra, Biome.Taiga, Biome.Alpine] as number[])
          .concat(Biome.TemperateForest, Biome.TemperateGrassland)
          .includes(plan.ground.biome);
      case "timber":
        return code === "timber-houses";
      case "dry":
        return code === "dry-season";
      case "crowded":
        return code === "crowded-streets";
      case "lost": {
        const siege = event?.effects.find((f) => f.kind === "siege");
        return siege?.kind !== "siege" || !siege.held;
      }
      case "kept":
        return KEPT.has(this.s.thing);
      case "name":
        return this.s.thing === "name";
      case "by-land":
        return !this.s.lines.some((x) => x.startsWith("noun:coast."));
      case "any-hour":
        return !/\b(day|noon|sunrise|morning|dusk|dark|night|nights|midnight|breakfast|dinner|supper|evening)\b/.test(
          this.turn?.rite ?? "",
        );
      case "wine":
        return !this.asked().includes("no-wine");
      case "short":
        return !/,| and /.test(this.turn?.rite ?? "");
      case "house":
        return ["castle", "palace", "temple", "monastery"].includes(this.landmarkKind());
      default:
        if (what.startsWith("since-")) return this.recent.has(what);
        if (what.startsWith("after-"))
          return (
            cause?.kind === "event" &&
            AFTER[this.world.society.history.events.type(cause.event)] === what
          );
        return this.landmarkKind() === what;
    }
  }

  /** What the faith of the land asks in that year. */
  private asked(): readonly Ask[] {
    const h = this.world.society.history;
    const { province } = h.settlements[this.plan.settlement]!;
    return askedOf(h, province, this.year, this.year + 1)[0]?.asks ?? [];
  }

  private landmarkKind(): string {
    const subject = this.event?.subjects[0];
    return subject?.kind === "landmark"
      ? (this.world.society.history.landmarks[subject.id]?.kind ?? "")
      : "";
  }

  /** What a slot stands for; null when the place, the year or the story has no such thing. */
  private slot(name: Slot): Piece | null {
    const { plan, event, legend, families, year } = this;
    const { hero } = legend;
    const h = this.world.society.history;
    switch (name) {
      case "town":
        return this.town;
      case "he":
        return hero.female ? "she" : "he";
      case "him":
        return hero.female ? "her" : "him";
      case "his":
        return hero.female ? "her" : "his";
      case "gate":
        return this.gate();
      case "way": {
        const gate = this.gate();
        if (gate !== null) return gate;
        const n = this.neighbour();
        return n === null ? null : say`the ${n} road`;
      }
      case "neighbour":
        return this.neighbour();
      case "spot":
        return this.spot();
      case "there":
        return this.s.spots.at(-1)?.said ?? this.spot();
      case "temple":
        return this.stands("temple") ? "the temple" : null;
      case "mill":
        return this.stands("watermill", "windmill") ? "the mill" : null;
      case "water":
        return this.water();
      case "stream":
        return this.stream();
      case "foe": {
        const moved = legend.changes.find((c) => c.kind === "moved");
        if (moved === undefined)
          return say`the ${this.kind === "raid" ? "raiders" : "army"} of ${this.link("realm", event?.realms[0], "a stranger")}`;
        this.show("moved");
        return characterName(this.world, h.reigns[moved.of]!.ruler);
      }
      case "span": {
        const told = legend.changes.find((c) => c.kind === "swollen");
        if (told !== undefined) {
          this.show("swollen");
          return `${inWords(told.n)} ${this.rng.pick(["winters", "years", "harvests"])}`;
        }
        const siege = event?.effects.find((f) => f.kind === "siege");
        return siege?.kind === "siege" ? counted(siege.months, "month", "months") : null;
      }
      case "few":
        return inWords(this.rng.pick(FEW));
      case "mountain":
        return this.volcano(event?.subjects.find((x) => x.kind === "volcano")?.id ?? -1);
      case "loot": {
        const loot = event?.effects.find((f) => f.kind === "loot");
        return loot?.kind === "loot" ? (CARRIED[GOODS[loot.good]!] ?? null) : null;
      }
      case "enemy":
        return this.link("realm", legend.changes[0]!.of, "the old enemy");
      case "realm":
        return this.link("realm", event?.realms[0], "the realm");
      case "lord":
        return this.person(event?.actor, "the lord of the land");
      case "lord-he":
        return h.characters.get(event?.actor ?? -1)?.sex === "female" ? "she" : "he";
      case "lord-him":
        return h.characters.get(event?.actor ?? -1)?.sex === "female" ? "her" : "him";
      case "other":
        return event?.settlements[1] === undefined
          ? null
          : this.now.link("settlement", event.settlements[1], "another town");
      case "quarter":
        return this.worstHit();
      case "wall":
        return this.has("stone") ? "the wall" : "the palisade";
      case "stuff":
        return this.has("stone") ? "stone" : "log";
      case "landmark":
        return landmarkName(this.world, event?.subjects[0]?.id ?? -1);
      case "trade":
        return TRADES[this.trade()] ?? null;
      case "trades": {
        const one = TRADES[this.trade()];
        return one === undefined ? null : one === "ferryman" ? "ferrymen" : `${one}s`;
      }
      case "faith":
        return this.faith(event?.subjects[0]?.id);
      case "act":
        return ACTS[this.trade()] ?? null;
      case "nuisance":
        return NUISANCES[TRADES[this.trade()] ?? "smith"] ?? "noise";
      case "taste":
        return TASTES[this.kind] ?? "salt";
      case "beast": {
        const [said, thing] = this.rng.pick(BEASTS[landOf(plan.ground.biome)]);
        this.s = { ...this.s, thing };
        return said;
      }
      case "hoard": {
        const temple = this.stands("temple");
        const [said, thing] = this.rng.pick(
          HOARDS.filter(([x]) => temple || !x.includes("temple")),
        );
        this.s = { ...this.s, thing };
        return said;
      }
      case "noun-tale":
      case "adjective-tale": {
        const word = this.nameWord(name === "noun-tale");
        const about = `${name.slice(0, -5)}:${NAME_WORDS[word ?? ""] ?? ""}`;
        const lines = TABLES[about];
        return lines === undefined ? null : (this.choose(about, lines)?.said ?? null);
      }
      case "noun": {
        const word = this.nameWord(true) ?? "place";
        return NOUN_SAID[word] ?? word;
      }
      case "word":
        return this.nameWord(true);
      case "adjective":
        return this.nameWord(false);
      case "family": {
        const { teller } = legend;
        if (teller.kind === "family") return families[teller.of]!.name;
        const living = families.filter((f) => f.from <= year && f.to > h.years - 1);
        return living.length > 0 ? this.rng.pick(living).name : null;
      }
      case "rite": {
        const rite = this.turn?.rite ?? "";
        return rite === "" ? null : this.fill(rite);
      }
      case "owned":
      case "Owned": {
        // A name is no thing to call a corner by.
        const { thing } = this.s;
        if (thing === "name") return null;
        const owner = (this.owns ? this.s.owner : null) ?? "the";
        if (name === "owned") return `${owner} ${thing}`;
        const [, article, rest] = /^(the )?(.*)$/.exec(
          owner === "the" ? `the ${thing}` : `${owner} ${thing}`,
        )!;
        const label = rest!.replace(/(^|\s)\p{Ll}/gu, (c) => c.toUpperCase());
        const at = this.s.spots.at(-1)?.at ?? null;
        if (at !== null) this.s = { ...this.s, mark: { name: label, at } };
        return `${article ?? ""}${label}`;
      }
      case "means": {
        const about = `means:${legend.changes[0]!.kind}`;
        const special = `${about}:${this.kind}`;
        const from = special in TABLES ? special : about;
        return this.choose(from, TABLES[from] ?? [])?.said ?? null;
      }
    }
  }

  private show(kind: ChangeKind): void {
    this.s = { ...this.s, shown: [...this.s.shown, kind] };
  }

  /**
   * The one the story is about, as they first come into it; null when they are in it already.
   * `more` says that the sentence goes on about them.
   */
  private meet(more: boolean): Piece | null {
    if (this.s.owner !== null) return null;
    const { hero } = this.legend;
    const { name, female } = hero;
    const family = this.families[hero.family]?.name;
    const trade = TRADES[hero.trade] ?? "baker";
    let who: Piece;
    let owner: string;
    if (family !== undefined) {
      who = this.rng.pick(
        name !== ""
          ? [
              `${name} of the ${family} family`,
              `${name} ${family}`,
              `old ${name} ${family}`,
              `young ${name} ${family}`,
            ]
          : female
            ? [
                `a daughter of the ${family} family`,
                `the widow ${family}`,
                `the youngest ${family} girl`,
              ]
            : [`a son of the ${family} family`, `old ${family}`, `the eldest ${family} boy`],
      );
      owner = `${name === "" ? family : name}'s`;
    } else if (name !== "") {
      who = this.rng.pick([
        `${withArticle(trade)} called ${name}`,
        `${name} the ${trade}`,
        `old ${name} the ${trade}`,
        `a young ${trade} called ${name}`,
        `the ${trade} ${name}`,
      ]);
      owner = `${name}'s`;
    } else {
      const near = this.nearby();
      const ways: Piece[] = [
        ...(female
          ? [
              `${withArticle(trade)}'s widow`,
              `${withArticle(trade)}'s daughter`,
              `the ${trade}'s wife`,
              `${withArticle(trade)}'s mother`,
            ]
          : [`an old ${trade}`, `${withArticle(trade)}'s son`, `a left-handed ${trade}`]),
        `the youngest of ${inWords(this.rng.pick(FEW))} ${trade}s`.replace("mans", "men"),
        `${withArticle(trade)} new to the town`,
      ];
      if (!more)
        ways.push(
          `${withArticle(trade)} who could not count`,
          `${withArticle(trade)} who talked too much`,
        );
      if (near !== null) ways.push(say`${withArticle(trade)} from ${near}`);
      who = this.rng.pick(ways);
      owner = `the ${trade}'s`;
    }
    this.s = { ...this.s, owner };
    return who;
  }

  /** The trade of a craft's quarter, else that of whoever the story is about or is told by. */
  private trade(): number {
    const q = this.plan.quarters.find((x) => x.event === this.event?.id);
    if (q?.kind === "craft") return tradeOf(q.of);
    if (this.s.owner !== null) return this.legend.hero.trade;
    return this.legend.teller.kind === "trade" ? this.legend.teller.of : -1;
  }

  private stands(...kinds: string[]): boolean {
    return this.plan.works.some(
      (w) => kinds.includes(w.kind) && w.from <= this.year && w.to > this.year,
    );
  }

  /** A gate of that year by its name, the same through the tale. */
  private gate(): Piece | null {
    if (this.s.gate !== null) return this.s.gate;
    const gates = this.gates();
    if (gates.length === 0) return null;
    const gate = this.rng.pick(gates).said;
    this.s = { ...this.s, gate };
    return gate;
  }

  private gates(): Spot[] {
    const wall = this.plan.walls.filter((w) => w.phases[0]!.year <= this.year).at(-1);
    return (wall?.gates ?? [])
      .filter((g) => g.to >= 0 && g.from <= this.year + 1)
      .map((g) => ({
        said: say`the ${this.now.link("settlement", g.to, "far")} Gate`,
        at: g.at,
      }));
  }

  /** The place a road led to in that year that the story is about. */
  private neighbour(): Piece | null {
    if (this.s.neighbour !== null) return this.s.neighbour;
    const neighbour = this.nearby();
    this.s = { ...this.s, neighbour };
    return neighbour;
  }

  /** A place a road led to in that year, not one that the tale has named. */
  private nearby(): Piece | null {
    const { teller } = this.legend;
    const near = this.plan.roads.filter(
      (r) =>
        r.from <= this.year &&
        r.until > this.year &&
        !this.s.named.includes(r.to) &&
        (teller.kind !== "neighbours" || r.to !== teller.of),
    );
    if (near.length === 0) return null;
    const { to } = this.rng.pick(near);
    this.s = { ...this.s, named: [...this.s.named, to] };
    return this.now.link("settlement", to, "the next town");
  }

  /** Somewhere on the plan of that year, each time somewhere else. */
  private spot(): Piece {
    const { plan, year } = this;
    const spots: Spot[] = this.gates();
    for (const w of plan.works) {
      if (w.from > year || w.to <= year || w.kind === "graves") continue;
      if (w.kind === "watermill" || w.kind === "windmill")
        spots.push({ said: "the mill", at: w.at });
      else if (w.kind === "workshop") spots.push({ said: "the workshops", at: w.at });
      else if (w.kind === "temple") spots.push({ said: "the temple", at: w.at });
      else if (w.kind === "graveyard") spots.push({ said: "the graveyard", at: w.at });
      else if (w.kind === "pyres") spots.push({ said: "the burning ground", at: w.at });
      else if (w.kind === "tower") spots.push({ said: "the tower of the birds", at: w.at });
      else if (w.kind === "mounds") spots.push({ said: "the burial mounds", at: w.at });
      else if (w.of >= 0)
        spots.push({ said: landmarkName(this.world, w.of, "the old stones"), at: w.at });
    }
    const middle = plan.places.find((p) => p.from <= year);
    if (middle !== undefined) {
      const market = plan.places.find((p) => p.marketYear <= year);
      spots.push({
        said: market !== undefined ? "the market" : this.has("walls") ? "the square" : "the green",
        at: middleOf((market ?? middle).polygon),
      });
    }
    const quay = plan.quays.find((q) => q.from <= year && q.line.length > 0);
    if (quay !== undefined) spots.push({ said: "the quay", at: quay.line[0]! });
    if (streamBy(plan.ground.rivers, plan.core) > 9) spots.push({ said: "the bridge", at: null });
    if (spots.length < 4) spots.push({ said: "the well", at: null });
    if (spots.length < 5 && plan.roads.filter((r) => r.from <= year).length > 2)
      spots.push({ said: "the crossroads", at: null });
    const used = new Set(this.s.spots.map((x) => plainText(x.said)));
    const free = spots.filter((x) => !used.has(plainText(x.said)));
    const fresh = free.filter((x) => !this.memory.spots.has(plainText(x.said)));
    const spot = this.rng.pick(fresh.length > 0 ? fresh : free.length > 0 ? free : spots);
    this.s = { ...this.s, spots: [...this.s.spots, spot] };
    return spot.said;
  }

  /** True when the water of the story is the sea. */
  private bySea(): boolean {
    const cause = this.event?.causes[0];
    if (this.kind === "flood") return cause?.kind === "condition" && cause.code === "storm";
    return this.riverHere() === null && this.plan.ground.shore;
  }

  /** The river at the place, by its name. */
  private riverHere(): Piece | null {
    const { cell } = this.world.society.history.settlements[this.plan.settlement]!;
    const rivers = this.world.geography.hydrology.rivers.filter((r) => r.cells.includes(cell));
    const main = rivers.sort((a, b) => b.dischargeAtEnd - a.dischargeAtEnd)[0];
    return main === undefined ? null : this.now.river(main.id);
  }

  /** The water that rose in a flood, else the one the place lies by; null on dry land. */
  private water(): Piece | null {
    const cause = this.event?.causes[0];
    if (this.kind === "flood" && cause?.kind === "condition" && cause.code === "high-water")
      return this.now.river(cause.value);
    if (this.bySea()) return "the sea";
    return this.stream();
  }

  /** The river the place lies at by its name, or else the stream that flows by it; null without one. */
  private stream(): Piece | null {
    const { ground, core } = this.plan;
    const wide = streamBy(ground.rivers, core);
    return wide === 0 ? null : (this.riverHere() ?? (wide > 9 ? "the river" : "the brook"));
  }

  /** The quarter that lost the most houses; null when that was the oldest part. */
  private worstHit(): Piece | null {
    const { plan, event } = this;
    const lost = plan.manners.map(() => 0);
    plan.houseEnd.forEach((x, i) => {
      if (x === event?.id) lost[plan.lotManner[plan.houseLot[i]!]!]!++;
    });
    const most = lost.indexOf(Math.max(...lost));
    const q = plan.quarters.findIndex((x) => x.manner === most && x.year < this.year);
    return q < 0 || lost[most] === 0 ? null : quarterName(this.world, plan, q);
  }

  /** The noun or the adjective of what the place's name means. */
  private nameWord(noun: boolean): string | null {
    const { nameId } = this.world.society.history.settlements[this.plan.settlement]!;
    const words = this.world.society.names[nameId]!.gloss.split(" ");
    return noun ? words.at(-1)! : words.length > 1 ? words[0]! : null;
  }
}

function common(a: number, b: number): number {
  return b === 0 ? a : common(b, a % b);
}

function landOf(biome: number): keyof typeof BEASTS {
  switch (biome) {
    case Biome.Desert:
    case Biome.Shrubland:
      return "dry";
    case Biome.Savanna:
      return "savanna";
    case Biome.TropicalForest:
      return "jungle";
    case Biome.Tundra:
    case Biome.Ice:
    case Biome.Taiga:
    case Biome.Alpine:
      return "cold";
    default:
      return "mild";
  }
}

function kindOf(plan: Plan, e: HistoryEvent | null): Kind {
  switch (e?.type) {
    case undefined:
      return "sickness";
    case "siege":
    case "fire":
    case "flood":
    case "earthquake":
    case "raid":
    case "eruption":
      return e.type;
    case "settlement-sacked":
      return "sack";
    case "province-conquered":
      return "conquest";
    case "province-converted":
      return "faith";
    case "market-granted":
      return "market";
    case "walls-raised":
      return "walls";
    case "landmark-begun":
      return "landmark";
    case "quarter-founded":
      return plan.quarters.find((q) => q.event === e.id)?.kind ?? "newcomers";
    default:
      return "founding";
  }
}

/** Kinds that cost a place houses. */
const STRIKES: readonly Kind[] = [
  ...(["siege", "sack", "fire", "flood", "earthquake", "raid", "eruption"] as const),
];

/** What each change made of the record, in a few words. */
function changesOf(t: Tale): Piece[][] {
  const out: Piece[][] = [];
  const h = t.world.society.history;
  const { event: e, kind } = t;
  for (const c of t.legend.changes) {
    switch (c.kind) {
      case "swollen": {
        const siege = e?.effects.find((f) => f.kind === "siege");
        if (siege?.kind === "siege")
          out.push(say`${counted(siege.months, "month", "months")} became ${inWords(c.n)} years`);
        break;
      }
      case "moved": {
        const reign = h.reigns[c.of]!;
        const real = h.reigns.find(
          (r) => r.realm === reign.realm && r.start <= t.year && (r.end < 0 || r.end >= t.year),
        );
        const name = characterName(t.world, reign.ruler);
        const gap = reign.start - t.year;
        const when =
          gap > 0
            ? `came to the throne ${years(gap)} later`
            : `had been gone for ${years(t.year - reign.end)}`;
        out.push(
          real === undefined
            ? say`${name} ${when}`
            : say`the ruler then was ${characterName(t.world, real.ruler)}; ${name} ${when}`,
        );
        break;
      }
      case "joined":
        out.push(say`two events, ${years(c.n)} apart, became one night`);
        break;
      case "betrayal":
        out.push([`a ${kind === "raid" ? "raid" : "defeat"} became a betrayal`]);
        break;
      case "trick":
        out.push([kind === "raid" ? "a loss became a trick" : "walls and patience became a trick"]);
        break;
      case "denied":
        out.push([
          kind === "sickness"
            ? "the sickness did come"
            : `a ${kind === "conquest" ? "conquest" : "defeat"} became a misunderstanding`,
        ]);
        break;
      case "guest":
        out.push(["a sickness became a visitor"]);
        break;
      case "wonder":
        out.push(
          c.n > 0
            ? [
                `distance became a wonder: the nearest house that was lost stood ${group(c.n)} metres from the temple`,
              ]
            : [
                kind === "siege"
                  ? "a siege that was given up became a wonder"
                  : "a slow change became a wonder",
              ],
        );
        break;
      case "culprit":
        out.push(["an accident became an attack"], ["the two were not at war that year"]);
        break;
      case "slight":
        out.push(["an accident became a punishment"]);
        break;
      case "owed":
        out.push([
          kind === "crossing"
            ? "a bridge became a bargain"
            : `${kind === "flood" ? "a flood" : `an ${kind}`} became a debt`,
        ]);
        break;
      case "warned":
        out.push(["hindsight became a warning"]);
        break;
      case "hidden":
        out.push(["a loss became a story of what was saved"]);
        break;
      case "sign":
        out.push([
          kind === "faith" ? "a slow change became a single day" : "a choice became a sign",
        ]);
        break;
      case "chance":
        out.push([
          kind === "newcomers" ? "a flight became a visit" : "a choice became an accident",
        ]);
        break;
      case "single":
        out.push([
          kind === "walls"
            ? "the work of many became the work of one"
            : kind === "newcomers"
              ? "many arrivals became one"
              : "many founders became a few",
        ]);
        break;
      case "overnight": {
        const l = h.landmarks[e?.subjects[0]?.id ?? -1];
        const took = kind === "landmark" && l !== undefined ? l.built - l.begun : 0;
        out.push([
          took > 0 ? `${years(took)} of work became one night` : "a long work became a short one",
        ]);
        break;
      }
      case "price":
        out.push(["a cost became a sacrifice"]);
        break;
      case "won":
        out.push(["a grant became a bargain"]);
        break;
      case "named": {
        const { gloss } = t.world.society.names[h.settlements[t.plan.settlement]!.nameId]!;
        out.push([`a name became a story: it means '${gloss}'`]);
        break;
      }
    }
  }
  const cause = e?.causes[0];
  if (cause !== undefined)
    out.push(say`the cause on record: ${describeCause(t.world, cause, t.year, e!.id)}`);
  return out;
}

/** What the record has on it, with the houses it cost. */
function recordOf(t: Tale, second: HistoryEvent | null): Piece[] {
  const { world, plan, event: e } = t;
  if (e === null)
    return say`${yearSaid(t.year)}: ${capitalise(epidemicName(world, t.legend.epidemic))} reached ${t.town}.`;
  const out: Piece[] = say`${yearSaid(e.year)}: ${describeEvent(world, e, true)} `;
  let lost = 0;
  let stood = 0;
  for (let i = 0; i < plan.houseLot.length; i++) {
    if (plan.houseEnd[i] === e.id) lost++;
    if (plan.houseFrom[i]! < e.year && plan.houseTo[i]! >= e.year) stood++;
  }
  const were = `${inWords(lost)} ${lost === 1 ? "was" : "were"}`;
  if (lost > 0 && !STRIKES.includes(t.kind))
    out.push(`Of its ${group(stood)} houses, ${inWords(lost)} made way for it. `);
  else if (lost > 0) out.push(say`Of the ${group(stood)} houses in ${t.town}, ${were} lost. `);
  const sack = t.kind === "siege" ? sackAfter(world, plan, e) : null;
  if (sack !== null) {
    const gone = plan.houseEnd.reduce((n, x) => n + (x === sack.id ? 1 : 0), 0);
    out.push(say`The army sacked ${t.town}`);
    out.push(gone > 0 ? `, and ${inWords(gone)} of its ${group(stood)} houses were lost. ` : ". ");
  }
  if (second !== null) out.push(yearSaid(second.year), ": ", describeEvent(world, second, true));
  return out;
}

/** The sack that ended a siege, if it ended in one. */
function sackAfter(world: World, plan: Plan, siege: HistoryEvent): HistoryEvent | null {
  const { events } = world.society.history;
  for (let i = siege.id + 1; i < events.length && events.year(i) <= siege.year + 1; i++) {
    const e = events.get(i)!;
    if (e.type === "settlement-sacked" && e.settlements[0] === plan.settlement) return e;
  }
  return null;
}

function tellerOf(t: Tale): Piece[] {
  const { teller } = t.legend;
  switch (teller.kind) {
    case "family":
      return say`Told by the ${t.families[teller.of]!.name} family`;
    case "quarter":
      return say`Told in ${quarterName(t.world, t.plan, teller.of)}`;
    case "neighbours":
      return say`Told in ${t.link("settlement", teller.of, "the next town")}, about ${t.town}`;
    case "faithful":
      return ["Told by the keepers of the temple"];
    case "trade": {
      const trade = TRADES[teller.of] ?? "baker";
      return say`Told by the ${trade === "ferryman" ? "ferrymen" : `${trade}s`} of ${t.town}`;
    }
    case "place":
      return say`Told in ${t.town}`;
  }
}

/** Sentences in a row: each begins with a capital and ends with a stop. */
function written(sentences: readonly Piece[][]): SentencePart[] {
  let start = true;
  const out = parts(...sentences.flatMap((s) => [s, ". "])).map((p): SentencePart => {
    const text = typeof p === "string" ? p : p.text;
    const said = (start ? capitalise(text) : text)
      .replace(/,(?=[.,])/g, "")
      .replace(/([.?!] )(\p{Ll})/gu, (_, stop: string, c: string) => stop + c.toUpperCase());
    start = /[.?!] $/.test(text);
    return typeof p === "string" ? said : { ...p, text: said };
  });
  return trimmed(out);
}

/** Parts without the blank at their end. */
function trimmed(out: SentencePart[]): SentencePart[] {
  const last = out.at(-1);
  if (typeof last === "string") out[out.length - 1] = last.trimEnd();
  return out;
}

/** The legends of a place in words. */
export function tellLegends(
  world: World,
  plan: Plan,
  families: readonly Family[],
  legends: readonly Legend[],
): Told[] {
  const { events } = world.society.history;
  const memory: Memory = { lines: new Set(), turns: new Map(), spots: new Set() };
  return legends.map((legend) => {
    const e = legend.event >= 0 ? events.get(legend.event)! : null;
    const grave = plan.works.find((w) => w.kind === "graves" && w.of === legend.epidemic);
    const year = e?.year ?? grave?.from ?? plan.founded;
    const t = new Tale(world, plan, families, legend, e, kindOf(plan, e), year, memory);
    const second = events.get(legend.changes.find((c) => c.kind === "joined")?.of ?? -1) ?? null;
    // The turn first: who and what it needs is then no longer free for the opening.
    const turn = t.turnOf(legend.changes[0]!.kind);
    const after = t.s.lines.length;
    const opening = t.opening();
    const opened = t.s.lines.slice(after);
    const joined = second === null ? null : t.joined(second.type);
    const before = t.s.lines.length;
    const ending = t.ending(legend.changes[0]!.kind, opening !== null);
    const sentences = [opening, turn, joined, ending].filter((x): x is Piece[] => x !== null);
    // A tale that begins with "they" says who they were.
    const they = THEY[t.kind];
    const first = sentences.find((x) => plainText(parts(...x)).startsWith("They "));
    if (they !== undefined && first !== undefined) {
      const i = first.findIndex((x) => typeof x === "string" && x.startsWith("They "));
      if (i >= 0) first[i] = (first[i] as string).replace("They", they);
    }
    for (const line of t.s.lines) {
      memory.lines.add(line);
      const table = line.slice(0, line.lastIndexOf("."));
      memory.turns.set(table, (memory.turns.get(table) ?? 0) + 1);
    }
    for (const spot of t.s.spots) memory.spots.add(plainText(spot.said));
    const shape = (lines: readonly string[]): string[] =>
      lines.length > 0 ? [lines.join("+")] : [];
    return {
      year,
      by: parts(...tellerOf(t)),
      tale: written(sentences),
      record: trimmed(parts(...recordOf(t, second))),
      changed: written(changesOf(t)),
      mark: t.s.mark,
      shapes: [
        ...shape(opened),
        ...shape(t.s.lines.slice(0, after)),
        ...shape(t.s.lines.slice(before)),
      ],
    };
  });
}
