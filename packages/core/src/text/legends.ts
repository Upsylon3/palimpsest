import { Biome } from "../biomes/biomes";
import type { HistoryEvent } from "../history/types";
import type { Family } from "../plan/families";
import type { ChangeKind, Legend } from "../plan/legends";
import type { Plan } from "../plan/plan";
import { createStreams } from "../rng/streams";
import type { Prng } from "../rng/prng";
import type { World } from "../world/types";
import { capitalise } from "./capitalise";
import { describeCause } from "./causes";
import { describeEvent } from "./describe";
import { characterName, epidemicName, landmarkName, type SentencePart } from "./entity";
import { counted, inWords, Linker, parts, say, years, yearSaid, type Piece } from "./parts";
import { quarterName } from "./places";

/** A legend in words: who tells it, how it goes, what happened, and what was changed. */
export interface Told {
  by: SentencePart[];
  tale: SentencePart[];
  record: SentencePart[];
  changed: SentencePart[];
  /** Which wordings it was put together from, for the check that no two places tell the same. */
  shapes: string[];
}

interface Trade {
  one: string;
  many: string;
  /** What nobody of the trade does on a day of memory. */
  act: string;
  /** What they still keep. */
  keep: string;
}

const TRADE = {
  miller: { one: "miller", many: "millers", act: "grinds corn", keep: "a cracked millstone" },
  tanner: {
    one: "tanner",
    many: "tanners",
    act: "scrapes a hide",
    keep: "one hide that was never cut",
  },
  fisher: {
    one: "fisher",
    many: "fishers",
    act: "casts a net",
    keep: "a net with one knot left open",
  },
  salter: { one: "salter", many: "salters", act: "lights a pan", keep: "a block of black salt" },
  smith: { one: "smith", many: "smiths", act: "strikes iron", keep: "a key that fits no lock" },
  carpenter: { one: "carpenter", many: "carpenters", act: "cuts a board", keep: "a burnt beam" },
  mason: {
    one: "mason",
    many: "masons",
    act: "lays a stone",
    keep: "a stone with a hand cut into it",
  },
  keeper: {
    one: "gatekeeper",
    many: "gatekeepers",
    act: "opens before sunrise",
    keep: "a bolt that belongs to no door",
  },
  ferryman: {
    one: "ferryman",
    many: "ferrymen",
    act: "takes money for a crossing",
    keep: "an oar nobody rows with",
  },
  baker: { one: "baker", many: "bakers", act: "lights an oven", keep: "a loaf as hard as wood" },
  shepherd: {
    one: "shepherd",
    many: "shepherds",
    act: "counts sheep aloud",
    keep: "a bell without a tongue",
  },
  weaver: {
    one: "weaver",
    many: "weavers",
    act: "threads a loom",
    keep: "a cloth with a hole left in it",
  },
} as const satisfies Record<string, Trade>;

/** The trades of a province's goods, in the order of `GOODS`. */
const OF_GOOD: readonly Trade[] = [
  TRADE.miller,
  TRADE.tanner,
  TRADE.fisher,
  TRADE.salter,
  TRADE.smith,
  TRADE.carpenter,
  TRADE.mason,
];

/** Beasts that cross a path, by the land. */
function beastsOf(biome: number): readonly string[] {
  switch (biome) {
    case Biome.Desert:
    case Biome.Shrubland:
      return ["a hare", "a grey ass", "a hawk with a snake", "a she-goat"];
    case Biome.Savanna:
      return ["a white bull", "a crane", "a lame gazelle", "a hawk with a snake"];
    case Biome.TropicalForest:
      return ["a tapir", "a white heron", "a sow with nine young", "a snake as long as the cart"];
    case Biome.Tundra:
    case Biome.Ice:
    case Biome.Taiga:
      return ["an elk", "a white fox", "a raven that would not fly", "a she-bear"];
    default:
      return [
        "a stag",
        "a sow with nine young",
        "a grey hound that was nobody's",
        "a swan, on foot",
      ];
  }
}

interface Someone {
  /** "a miller's widow", for the first time. */
  who: string;
  he: string;
  him: string;
  his: string;
  trade: Trade | null;
}

/** What a turn leaves behind: words, and the name a corner of the place may have from it. */
interface Turn {
  text: Piece[];
  mark?: string;
  who?: Someone;
}

type Way<T> = () => T | null;

class Tale extends Linker {
  readonly shapes: string[] = [];
  readonly now: Linker;
  readonly rng: Prng;
  readonly town: Piece;
  private readonly trades: Trade[];
  private last: Piece = "";

  constructor(
    world: World,
    readonly plan: Plan,
    readonly families: readonly Family[],
    readonly legend: Legend,
    readonly event: HistoryEvent | null,
    year: number,
  ) {
    super(world, year, event?.id);
    const h = world.society.history;
    this.rng = createStreams(`legend/${legend.pick}`)("words");
    this.now = new Linker(world, h.years);
    this.town = this.now.link("settlement", plan.settlement, "the place");
    const has = (kind: string): boolean =>
      plan.works.some((w) => w.kind === kind && w.from <= year);
    const trades: Trade[] = [TRADE.baker, TRADE.weaver];
    if (has("watermill") || has("windmill")) trades.push(TRADE.miller);
    if (plan.walls.some((w) => w.phases[0]!.year <= year)) trades.push(TRADE.keeper);
    if (plan.ground.rivers.some((r) => r.width > 18)) trades.push(TRADE.ferryman);
    if (plan.ground.shore) trades.push(TRADE.fisher);
    for (const q of plan.quarters)
      if (q.kind === "craft" && q.year <= year) trades.push(OF_GOOD[q.of] ?? TRADE.smith);
    if (Math.max(...plan.people) < 1500) trades.push(TRADE.shepherd);
    else trades.push(TRADE.smith, TRADE.carpenter);
    this.trades = trades;
  }

  /** The first of some ways to say something, in an order of the legend's own, that fits here. */
  one<T>(what: string, ways: readonly Way<T>[]): T | null {
    const order = ways.map((_, i) => i);
    this.rng.shuffle(order);
    for (const i of order) {
      const said = ways[i]!();
      if (said === null) continue;
      this.shapes.push(`${what}.${i}`);
      return said;
    }
    return null;
  }

  pick<T>(list: readonly T[]): T {
    return this.rng.pick(list);
  }

  someone(): Someone {
    const she = this.rng.chance(0.5);
    const he = she ? { he: "she", him: "her", his: "her" } : { he: "he", him: "him", his: "his" };
    const { teller } = this.legend;
    if (teller.kind === "family" && this.rng.chance(0.8)) {
      const { name } = this.families[teller.of]!;
      const who = this.pick(
        she
          ? [`a daughter of the ${name} family`, `the widow ${name}`, `the youngest ${name} girl`]
          : [`a son of the ${name} family`, `old ${name}`, `the eldest ${name} boy`],
      );
      return { who, ...he, trade: null };
    }
    const trade = this.pick(this.trades);
    const who = this.pick(
      she
        ? [`a ${trade.one}'s widow`, `a ${trade.one}'s daughter`, `the ${trade.one}'s wife`]
        : [`a ${trade.one}`, `an old ${trade.one}`, `a ${trade.one}'s boy`],
    );
    return { who, ...he, trade };
  }

  /** A gate of that year by its name; null before there were any. */
  gate(): Piece[] | null {
    const wall = this.plan.walls.filter((w) => w.phases[0]!.year <= this.year).at(-1);
    const gates = (wall?.gates ?? []).filter((g) => g.to >= 0 && g.from <= this.year + 1);
    if (gates.length === 0) return null;
    return say`the ${this.now.link("settlement", this.pick(gates).to, "far")} Gate`;
  }

  /** A gate if there is one, else the road to a neighbour. */
  way(): Piece[] | null {
    const gate = this.gate();
    if (gate !== null) return gate;
    const n = this.neighbour();
    return n === null ? null : say`the ${n} road`;
  }

  neighbour(): Piece[] | null {
    const near = this.plan.roads.filter((r) => r.from <= this.year && r.until > this.year);
    return near.length === 0
      ? null
      : this.now.link("settlement", this.pick(near).to, "the next town");
  }

  temple(): Piece[] | null {
    const t = this.plan.works.find(
      (w) => w.kind === "temple" && w.from <= this.year && w.to > this.year,
    );
    return t === undefined ? null : ["the temple"];
  }

  /** A spot of that year that can still be pointed at; never the same twice in a row. */
  spot(): Piece {
    const { plan, year } = this;
    const spots: Piece[] = ["the well"];
    for (const w of plan.works) {
      if (w.from > year || w.to <= year) continue;
      if (w.kind === "watermill" || w.kind === "windmill") spots.push("the mill");
      else if (w.kind === "temple") spots.push("the temple");
      else if (w.of >= 0 && w.kind !== "graves")
        spots.push(landmarkName(this.world, w.of, "the old stones"));
    }
    if (plan.places.some((p) => p.marketYear <= year)) spots.push("the market");
    if (plan.quays.some((q) => q.from <= year && q.line.length > 0)) spots.push("the quay");
    if (plan.ground.rivers.some((r) => r.width > 9)) spots.push("the bridge");
    const gate = this.gate();
    if (gate !== null) spots.push(gate);
    const others = spots.filter((s) => s !== this.last);
    this.last = this.pick(others.length > 0 ? others : spots);
    return this.last;
  }

  /** The water of the place, as its people call it; null on dry land. */
  water(): Piece[] | null {
    const { cell } = this.world.society.history.settlements[this.plan.settlement]!;
    const rivers = this.world.geography.hydrology.rivers.filter((r) => r.cells.includes(cell));
    const main = rivers.sort((a, b) => b.dischargeAtEnd - a.dischargeAtEnd)[0];
    if (main !== undefined) return this.now.river(main.id);
    if (this.plan.ground.shore) return ["the water"];
    return this.plan.ground.rivers.length > 0 ? ["the brook"] : null;
  }

  /** The enemy as the tale has him: the famous ruler it was given to, or an army. */
  foe(): Piece[] {
    const moved = this.legend.changes.find((c) => c.kind === "moved");
    const h = this.world.society.history;
    if (moved !== undefined) return [characterName(this.world, h.reigns[moved.of]!.ruler)];
    return say`the army of ${this.link("realm", this.event?.realms[0], "a stranger")}`;
  }

  /** "seven winters": a number as told, or as it was. */
  span(): string {
    const told = this.legend.changes.find((c) => c.kind === "swollen");
    if (told !== undefined)
      return `${inWords(told.n)} ${this.pick(["winters", "years", "harvests"])}`;
    const siege = this.event?.effects.find((f) => f.kind === "siege");
    return siege?.kind === "siege" ? counted(siege.months, "month", "months") : "a summer";
  }
}

const ODD = [3, 5, 7, 9, 12] as const;

/** How it began, by what happened. */
function opening(t: Tale, e: HistoryEvent): Piece[] | null {
  const kind = e.type;
  switch (kind) {
    case "siege":
      return t.one("siege", [
        () => say`${t.foe()} lay before the walls for ${t.span()}`,
        () => {
          const way = t.way();
          return way && say`For ${t.span()} nothing came in by ${way}, and nobody went out by it`;
        },
        () => {
          const n = t.neighbour();
          return (
            n &&
            say`${t.foe()} camped on the road to ${n} for so long that children were born there who took ${t.town} for a hill`
          );
        },
        () =>
          say`${t.foe()} had sworn to sleep under no roof but one in ${t.town}, and slept in the rain for ${t.span()}`,
      ]);
    case "settlement-sacked":
      return t.one("sack", [
        () => {
          const way = t.way();
          return (
            way &&
            say`They came on a market day, by ${way}, and were taken for ${t.pick(["pilgrims", "horse dealers", "a wedding"])}`
          );
        },
        () =>
          say`${t.foe()} was given ${t.town} for ${inWords(t.pick(ODD))} days, as others are given pay`,
        () => {
          const n = t.neighbour();
          return (
            n &&
            say`The smoke was seen from ${n}, where they thought that somebody was burning stubble`
          );
        },
        () =>
          say`There had been ${inWords(t.pick(ODD))} warnings, and each messenger had been thanked and given soup`,
      ]);
    case "fire":
      return t.one("fire", [
        () =>
          say`It began with a candle that ${t.someone().who} had left burning for a guest who did not come`,
        () =>
          say`On the night it burned the wind blew from the ${t.pick(["north", "east", "south", "west"])}, which it had never done before`,
        () =>
          say`Nobody rang the bell, because ${t.someone().who} had dreamed of the fire the night before and been laughed at`,
      ]);
    case "flood": {
      const water = t.water() ?? ["the water"];
      return t.one("flood", [
        () => say`${water} came up in the night, without rain`,
        () => say`For ${inWords(t.pick(ODD))} days ${water} ran backwards, and the fish with it`,
        () => say`The water knew the way. It turned at ${t.spot()} and stopped at every door`,
      ]);
    }
    case "earthquake":
      return t.one("earthquake", [
        () => say`The bells rang first, by themselves`,
        () =>
          say`It lasted as long as it takes to say a name, and people still differ about the name`,
      ]);
    case "province-conquered":
      return t.one("conquest", [
        () => say`${t.foe()} came up the road with drums, and a clerk walking in front`,
        () =>
          say`The new lord's men asked for ${t.town} by name, and were told that they had passed it`,
        () => say`They sent a herald to ask whether ${t.town} would open or be opened`,
      ]);
    default:
      return null;
  }
}

/** What the story turns on. */
function turn(t: Tale, kind: ChangeKind, e: HistoryEvent | null): Turn | null {
  const what = e?.type ?? "epidemic";
  const who = t.someone();
  const { he, him, his } = who;
  const Who = who.who;
  switch (kind) {
    case "betrayal": {
      const motive = t.one("motive", [
        () => `whose ${t.pick(["daughter", "son", "brother"])} was held in the camp`,
        () => `who had been refused a seat at ${t.pick(["a wedding", "the high table"])}`,
        () => `who had buried ${t.pick(["two", "three"])} children that winter`,
        () => `for a purse that turned out to be full of gravel`,
      ])!;
      return t.one<Turn>("betrayal", [
        () => {
          const gate = t.gate();
          return (
            gate && { text: say`${Who}, ${motive}, left ${gate} unbarred`, who, mark: "the Bolt" }
          );
        },
        () => ({
          text: say`${Who}, ${motive}, let down a rope behind ${t.spot()}`,
          who,
          mark: "the Rope",
        }),
        () => ({
          text: say`${Who}, ${motive}, showed them where the water goes in under the wall`,
          who,
          mark: "the Drain",
        }),
        () => ({
          text: say`${Who}, ${motive}, put a lamp in the one window that nobody watched`,
          who,
          mark: "the Lamp",
        }),
      ]);
    }
    case "trick":
      return t.one<Turn>("trick", [
        () => ({
          text: say`${Who} baked the last flour in the town into ${inWords(t.pick(ODD))} loaves and threw them from the wall. An army that had eaten its horses looked at the bread and went home`,
          who,
          mark: "the Loaves",
        }),
        () => ({
          text: say`${Who} lit a fire in every empty house, and the camp counted more smoke than it had men`,
          who,
          mark: "the Smoke",
        }),
        () => {
          const way = t.way();
          return (
            way && {
              text: say`${Who} drove the same ${inWords(t.pick([6, 7, 9, 11]))} cows past ${way} until dark, and from the camp they made a herd`,
              who,
              mark: "the Cows",
            }
          );
        },
        () => {
          const way = t.way();
          return (
            way && {
              text: say`${Who} went out by ${way} with a lamp, sat down among the tents and asked what they would do with ${t.town} once they had it. Nobody knew, and by morning they were gone`,
              who,
              mark: "the Question",
            }
          );
        },
        () => {
          const water = t.water();
          return (
            water && {
              text: say`${Who} sold them water from ${water} by the cup, and by spring they had paid more for it than ${t.town} was worth`,
              who,
              mark: "the Cup",
            }
          );
        },
      ]);
    case "denied":
      if (what === "epidemic")
        return t.one<Turn>("denied-sickness", [
          () => {
            const n = t.neighbour();
            return (
              n && {
                text: say`A traveller in grey asked ${Who} for the way to ${t.town}. ${capitalise(he)} said that it had burned down long ago, and pointed along the road to ${n}`,
                who,
                mark: "the Wrong Road",
              }
            );
          },
          () => ({
            text: say`Every door in ${t.town} was painted shut for ${inWords(t.pick([20, 14, 12]))} days. It knocked, and found nobody at home`,
            mark: "the Painted Door",
          }),
        ]);
      return t.one<Turn>(what === "siege" ? "denied-fall" : "denied-lord", [
        () => ({
          text: say`The keys were never handed over. ${Who} dropped them down the well behind ${t.spot()}, and the well was filled with stones`,
          who,
          mark: "the Keys",
        }),
        () => ({
          text: say`Nobody in ${t.town} will tell you that it was taken. The gates stood open that morning, they say, as they do every morning`,
          mark: "the Open Gate",
        }),
        () => ({
          text: say`They were let in as guests. They have been treated as guests ever since, and asked every spring how long they mean to stay`,
          mark: "the Guests",
        }),
        () => ({
          text: say`${Who} counted them in, one by one, and gave them a receipt`,
          who,
          mark: "the Receipt",
        }),
      ]);
    case "guest":
      return t.one<Turn>("guest", [
        () => {
          const way = t.way();
          return (
            way && {
              text: say`It came in by ${way} as an old man and asked for a bed. ${capitalise(Who)} gave him ${his} own, and in that house nobody died`,
              who,
              mark: "the Bed",
            }
          );
        },
        () => ({
          text: say`${Who} met it by ${t.spot()} at dusk and played dice with it until the cocks crew. It lost, and left with only what it already had`,
          who,
          mark: "the Dice",
        }),
      ]);
    case "wonder":
      if (what === "siege")
        return t.one<Turn>("wonder-siege", [
          () => {
            const water = t.water();
            return (
              water && {
                text: say`On the last night a fog came up from ${water} and stood about the tents. When it went, so had they`,
                mark: "the Fog",
              }
            );
          },
          () => ({
            text: say`Every stone they threw was found in the morning at the foot of the wall, laid in a row by size`,
            mark: "the Row",
          }),
          () => ({
            text: say`On the last night all their tents fell down at once, though there was no wind, and they took it for advice`,
            mark: "the Tents",
          }),
        ]);
      if (what === "province-converted")
        return t.one<Turn>("wonder-faith", [
          () => ({
            text: say`A lamp burned in an empty house by ${t.spot()} for ${inWords(t.pick(ODD))} nights, and nobody filled it`,
            mark: "the Lamp",
          }),
          () => ({
            text: say`${Who}, who had not spoken since ${he} was born, asked by ${t.spot()} when the prayers would begin`,
            who,
            mark: "the First Word",
          }),
        ]);
      if (what === "flood")
        return t.one<Turn>("wonder-flood", [
          () => ({
            text: say`${Who} set a lamp on the third step of the temple and would not move it. The water came up to the third step and stopped`,
            who,
            mark: "the Third Step",
          }),
          () => ({
            text: say`It went round the temple without a sound, as people do round somebody asleep`,
            mark: "the Sleeper",
          }),
        ]);
      return t.one<Turn>("wonder-harm", [
        () => ({
          text: say`${what === "fire" ? "The fire" : "All that"} came as far as the temple and lay down there like a dog`,
          mark: "the Dog",
        }),
        () => ({
          text: say`${Who} sat down on the step of the temple and would not get up. What was behind ${him} was still there in the morning`,
          who,
          mark: "the Seat",
        }),
      ]);
    case "culprit": {
      const { of } = t.legend.changes[0]!;
      const foe = t.link("realm", of, "the old enemy");
      return t.one<Turn>("culprit", [
        () => {
          const n = t.neighbour();
          return (
            n && {
              text: say`Riders from ${foe} had been seen that evening on the road to ${n} with torches, though the moon was full`,
              mark: "the Torches",
            }
          );
        },
        () => ({
          text: say`A glove was found by ${t.spot()} that had been sewn in ${foe}. It fitted nobody in ${t.town}, and everyone was made to try`,
          mark: "the Glove",
        }),
      ]);
    }
    case "slight":
      return t.one<Turn>("slight", [
        () => ({
          text: say`An old woman had gone from door to door since noon asking for water, and only ${Who} had given her any. ${capitalise(his)} house was the one left standing`,
          who,
          mark: "the Cup",
        }),
        () => ({
          text: say`${Who} had sworn a false oath at ${t.spot()} that morning, and was warm for the first time in years`,
          who,
          mark: "the Oath",
        }),
        () => ({
          text: say`The bread for the dead had not been put out that year, because of the price of flour`,
          mark: "the Bread",
        }),
      ]);
    case "owed": {
      const water = t.water() ?? ["the water"];
      if (what === "quarter-founded")
        return t.one<Turn>("owed-bridge", [
          () => ({
            text: say`The bridge fell as often as it was built, until ${Who} asked ${water} what it wanted. It wanted to be crossed for nothing on one day of the year`,
            who,
            mark: "the Free Day",
          }),
          () => ({
            text: say`${Who} was the first to live across ${water}. ${capitalise(he)} had only gone over to fetch a hat`,
            who,
            mark: "the Hat",
          }),
        ]);
      if (what === "earthquake")
        return {
          text: say`They had taken stone from under the hill for ${years(t.pick([90, 100, 200]))}, and never asked whose roof it was`,
          mark: "the Roof",
        };
      return t.one<Turn>("owed", [
        () => ({
          text: say`The first people here had promised ${water} something, and their grandchildren had forgotten what`,
          mark: "the Promise",
        }),
        () => ({
          text: say`${Who} had taken water from it every day for ${years(t.pick([30, 40, 60]))} and never once said good morning`,
          who,
          mark: "the Greeting",
        }),
      ]);
    }
    case "warned":
      return t.one<Turn>("warned", [
        () => ({
          text: say`The ${t.pick(["cats", "dogs", "swallows", "rats"])} had left three days before, and only ${Who} had gone after them`,
          who,
          mark: "the Cats",
        }),
        () => ({
          text: say`A child had drawn ${t.town} in the dust by ${t.spot()}, with half of its houses missing, and been scolded for it`,
          mark: "the Drawing",
        }),
        () => ({
          text: say`${Who} had carried ${his} bed up to ${t.spot()} the evening before, and would not say why`,
          who,
          mark: "the Bed",
        }),
      ]);
    case "hidden":
      return t.one<Turn>("hidden", [
        () => ({
          text: say`${Who} buried ${t.pick(["the bell", "the seed corn", "the silver of the temple"])} the night before, somewhere by ${t.spot()}, and did not live to be asked`,
          who,
          mark: "the Diggings",
        }),
        () => {
          const way = t.way();
          return (
            way && {
              text: say`${Who} walked the children out by ${way} along a rope, and told them that whoever spoke first had lost`,
              who,
              mark: "the Quiet Game",
            }
          );
        },
      ]);
    case "sign": {
      if (what === "province-converted")
        return t.one<Turn>("sign-faith", [
          () => ({
            text: say`The first to preach it here asked only for the use of a doorstep. By winter the door stood open, and by spring the house was too small`,
            mark: "the Doorstep",
          }),
          () => ({
            text: say`Two prayers were said by ${t.spot()} on the same morning, one of each kind. It rained on one side of the road`,
            mark: "the Dry Side",
          }),
        ]);
      const beast = t.pick(beastsOf(t.plan.ground.biome));
      return t.one<Turn>("sign", [
        () => ({
          text: say`The first families had been on the road for ${t.pick(["a year and a day", "two summers", "forty days"])} when ${beast} lay down in front of the carts. They waited for it to get up, and built while they waited`,
          mark: "the Waiting",
        }),
        () => ({
          text: say`${Who} threw ${t.pick(["an axe", "a spindle", "a shoe"])} over ${his} shoulder and said that they would live where it fell. They looked for it until dark`,
          who,
          mark: "the Throw",
        }),
        () => ({
          text: say`They had been told to stop where they heard a bell under the ground. Only ${Who} heard it, and ${he} was tired`,
          who,
          mark: "the Bell",
        }),
      ]);
    }
    case "chance":
      return chance(t, who, e);
    case "single": {
      if (what === "quarter-founded") {
        const other = t.now.link("settlement", e!.settlements[1], "far away");
        return t.one<Turn>("single-quarter", [
          () => ({
            text: say`${t.pick(["Two sisters", "Two brothers", "A widow and her mother"])} came out of ${other} with a hen and a bag of seed, and the whole quarter is descended from them`,
            mark: "the Hen",
          }),
          () => ({
            text: say`They came from ${other} with the doors of their houses on their backs, and built houses to fit the doors`,
            mark: "the Doors",
          }),
        ]);
      }
      if (what === "walls-raised")
        return {
          text: say`${Who} built it alone, they say, because ${he} had been told that it could not be done and had not listened to the rest`,
          who,
          mark: "the First Stone",
        };
      return t.one<Turn>("single-founder", [
        () => ({
          text: say`There was one house first, and in it ${Who} who owed money in every other town`,
          who,
          mark: "the First House",
        }),
        () => ({
          text: say`Two sisters came first and quarrelled on the way, and built as far from each other as they could still see the smoke`,
          mark: "the Sisters",
        }),
      ]);
    }
    case "overnight":
      return t.one<Turn>("overnight", [
        () => ({
          text: say`The wall was built in one night. Everyone had been told to bring one stone to ${t.spot()}, and nobody had been told why`,
          mark: "the Night Work",
        }),
        () => ({
          text: say`Every house gave its doorstep to the wall, which is why the oldest houses in ${t.town} have none`,
          mark: "the Doorsteps",
        }),
      ]);
    case "price": {
      const landmark =
        e?.type === "landmark-begun" ? landmarkName(t.world, e.subjects[0]?.id ?? -1) : null;
      if (landmark !== null)
        return t.one<Turn>("price-landmark", [
          () => ({
            text: say`The one who built ${landmark} was asked at the feast whether ${he} could build another as good. ${capitalise(he)} said yes, and was not seen again`,
            who,
            mark: "the Answer",
          }),
          () => ({
            text: say`${landmark} would not stand until ${Who} gave it ${his} name. ${capitalise(he)} was called nothing at all from then on, and answered to it`,
            who,
            mark: "the Name",
          }),
        ]);
      return t.one<Turn>("price-wall", [
        () => ({
          text: say`What went up by day lay on the ground each morning, until a mason built his own shadow into it`,
          who: { ...who, trade: TRADE.mason },
          mark: "the Shadow",
        }),
        () => ({
          text: say`It fell down three times, and stood the fourth time, when ${Who} had laid ${his} wedding ring under it`,
          who,
          mark: "the Ring",
        }),
      ]);
    }
    case "won": {
      const lord = t.person(e?.actor, "the lord of the land");
      const her = t.world.society.history.characters[e?.actor ?? -1]?.sex === "female";
      return t.one<Turn>("won", [
        () => ({
          text: say`${lord} promised ${t.town} a market when somebody there could bring ${her ? "her" : "him"} a thing that had never been bought or sold. ${Who} brought an apology`,
          who,
          mark: "the Apology",
        }),
        () => ({
          text: say`${lord} had lost at dice to ${Who} and had nothing else to hand`,
          who,
          mark: "the Dice",
        }),
        () => ({
          text: say`${lord} was thirsty, and ${Who} had a cup. The market was given before the cup was handed over`,
          who,
          mark: "the Cup",
        }),
      ]);
    }
    default:
      return null;
  }
}

function chance(t: Tale, who: Someone, e: HistoryEvent | null): Turn | null {
  const Who = who.who;
  const { he } = who;
  if (e?.type === "landmark-begun") {
    const landmark = landmarkName(t.world, e.subjects[0]?.id ?? -1);
    return t.one<Turn>("chance-landmark", [
      () => {
        const n = t.neighbour();
        return (
          n && {
            text: say`${landmark} was meant for ${n}. The stones were unloaded in ${t.town} by mistake, and nobody would load them again`,
            mark: "the Mistake",
          }
        );
      },
      () => ({
        text: say`${landmark} was begun as a ${t.pick(["barn", "stable", "bath house"])}, and nobody told the builders when to stop`,
        mark: "the Barn",
      }),
    ]);
  }
  if (e?.type === "quarter-founded") {
    const q = t.plan.quarters.find((x) => x.event === e.id);
    const other = t.now.link("settlement", e.settlements[1], "another town");
    if (q?.kind === "newcomers")
      return t.one<Turn>("chance-newcomers", [
        () => ({
          text: say`They came from ${other} and asked for room for one night. In their quarter they will tell you that it is still that night`,
          mark: "the One Night",
        }),
        () => ({
          text: say`They were on their way from ${other} to somewhere better, and ${Who} told them that this was it`,
          who,
          mark: "the Welcome",
        }),
      ]);
    if (q?.kind === "court") {
      const lord = t.link("realm", e.realms[0], "the realm");
      return {
        text: say`The court of ${lord} stopped in ${t.town} for one night because of the rain. It rained for ${inWords(t.pick([6, 7, 9, 11]))} weeks, and by then they had built a hall to wait in`,
        mark: "the Rain",
      };
    }
    if (q?.kind === "harbour")
      return t.one<Turn>("chance-harbour", [
        () => ({
          text: say`The first ship to lie here had lost its way to ${other}. The master said that it was a harbour, so as not to say the other thing, and sent for the rest`,
          mark: "the Lost Ship",
        }),
        () => ({
          text: say`${Who} tied a boat to a post by the shore to see whether anyone would steal it. In the morning there were ${inWords(t.pick(ODD))}`,
          who,
          mark: "the Post",
        }),
      ]);
    const trade = OF_GOOD[q?.of ?? -1] ?? TRADE.smith;
    return {
      text: say`The first ${trade.one} here could not work with anyone watching and built where nobody passed. The others came to see why`,
      who: { ...who, trade },
      mark: "the Shutter",
    };
  }
  return t.one<Turn>("chance", [
    () => ({
      text: say`They meant to stay one night. In the morning an axle was broken, and by the time it was mended the barley was up`,
      mark: "the Axle",
    }),
    () => {
      const n = t.neighbour();
      return (
        n && {
          text: say`They had been looking for ${n} and had been told wrong. ${Who} was the first to notice, and ${he} said nothing until the roofs were on`,
          who,
          mark: "the Wrong Turning",
        }
      );
    },
  ]);
}

/** What is left of it today. */
function trace(t: Tale, by: Turn): Piece[] | null {
  const { who, mark } = by;
  const trade = who?.trade ?? null;
  const { teller } = t.legend;
  const family = teller.kind === "family" ? t.families[teller.of] : undefined;
  return t.one("trace", [
    () => trade && say`No ${trade.one} in ${t.town} ${trade.act} on that day`,
    () => trade && say`The ${trade.many} still keep ${trade.keep}, and will not say what it is for`,
    () => (mark === undefined ? null : say`The corner by ${t.spot()} is still called ${mark}`),
    () =>
      mark === undefined
        ? null
        : say`There is a lane in ${t.town} called ${mark}, and strangers ask why`,
    () => {
      const gate = t.gate();
      return (
        gate &&
        say`${gate} is left ${t.pick(["open", "shut"])} on the longest night of the year, and has been ever since`
      );
    },
    () =>
      family === undefined
        ? null
        : say`The ${family.name} family ${t.pick(["still speak last at a wedding", "are still served first at the market", "have never been asked to pay for bread since"])}`,
    () => say`A light is still left by ${t.spot()} on the eve of it`,
    () => say`Nothing has been built by ${t.spot()} since, and nobody will say that this is why`,
    () => say`Children hold their breath when they pass ${t.spot()}`,
    () => say`One stone by ${t.spot()} is still turned with its face to the wall`,
    () =>
      say`Whoever moves to ${t.town} is told this by ${t.spot()}, once, and is not told it again`,
  ]);
}

/** What was changed in it, against what is on record. */
function changesOf(t: Tale, e: HistoryEvent | null): Piece[][] {
  const out: Piece[][] = [];
  const h = t.world.society.history;
  const cause = e?.causes[0];
  const why = cause === undefined ? null : describeCause(t.world, cause, t.year, e!.id);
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
            : say`The ruler then was ${characterName(t.world, real.ruler)}; ${name} ${when}`,
        );
        break;
      }
      case "joined":
        out.push(say`Two events, ${years(c.n)} apart, became one`);
        break;
      case "betrayal":
        out.push(say`The record knows of no traitor`);
        break;
      case "trick":
        out.push(say`The record says only that they held out`);
        break;
      case "denied":
        out.push(
          e === null
            ? say`The sickness did reach ${t.town}, in ${yearSaid(t.year)}`
            : say`The place did change hands`,
        );
        break;
      case "guest":
        out.push(say`A sickness became a visitor`);
        break;
      case "wonder":
        if (c.n > 0)
          out.push(
            say`The nearest house that was lost stood ${String(c.n)} metres from the temple`,
          );
        else if (e?.type === "siege") out.push(say`Why they left is not recorded`);
        else if (why !== null) out.push(say`On record is another reason: ${why}`);
        break;
      case "culprit":
        out.push(
          say`They were not at war that year, though they often were. The cause on record: ${why ?? "none"}`,
        );
        break;
      case "overnight":
      case "price":
      case "single":
      case "won":
      case "hidden":
      case "slight":
      case "owed":
      case "warned":
      case "sign":
      case "chance":
        if (why !== null) out.push(say`On record is a plainer reason: ${why}`);
        else out.push(say`None of it is on record`);
        break;
    }
  }
  return out;
}

const stop = (pieces: Piece[]): Piece[] => {
  const [first, ...rest] = parts(...pieces);
  const start =
    typeof first === "string"
      ? capitalise(first)
      : first !== undefined && "ref" in first
        ? { ...first, text: capitalise(first.text) }
        : first;
  const end = rest.length > 0 ? rest.at(-1) : start;
  const closed = typeof end === "string" && /[.?!”]$/.test(end);
  return [start ?? "", ...rest, closed ? " " : ". "];
};

/** Puts a legend into words. */
export function tellLegend(
  world: World,
  plan: Plan,
  families: readonly Family[],
  legend: Legend,
): Told {
  const h = world.society.history;
  const e = legend.event >= 0 ? h.events[legend.event]! : null;
  const grave = plan.works.find((w) => w.kind === "graves" && w.of === legend.epidemic);
  const year = e?.year ?? grave?.from ?? plan.founded;
  const t = new Tale(world, plan, families, legend, e, year);
  const begun = e === null ? null : opening(t, e);
  const by = turn(t, legend.changes[0]!.kind, e);
  const joined = legend.changes.find((c) => c.kind === "joined");
  const second = joined === undefined ? null : h.events[joined.of]!;
  const same: Piece[] | null =
    second === null
      ? null
      : t.one("joined", [
          () =>
            second.type === "fire"
              ? say`The same night it burned`
              : second.type === "flood"
                ? say`The same night the water rose`
                : say`The same night there was an army at the gates`,
          () =>
            second.type === "fire"
              ? say`What was left burned before morning`
              : second.type === "flood"
                ? say`Then the water came, and finished it`
                : say`And in the morning there were tents all round`,
        ]);
  const left = by === null ? null : trace(t, by);
  const told = [begun, by?.text ?? null, same, left].filter((x): x is Piece[] => x !== null);

  const record: Piece[] = [];
  if (e !== null) {
    record.push(yearSaid(e.year), ": ", describeEvent(world, e, true), " ");
    if (second !== null)
      record.push(yearSaid(second.year), ": ", describeEvent(world, second, true), " ");
    const lost = plan.houseEnd.reduce((n, x) => n + (x === e.id ? 1 : 0), 0);
    if (lost > 0) {
      let stood = 0;
      for (let i = 0; i < plan.houseLot.length; i++)
        if (plan.houseFrom[i]! < e.year && plan.houseTo[i]! >= e.year) stood++;
      record.push(`On the plan ${lost} of ${stood} houses went.`);
    }
  } else {
    record.push(
      yearSaid(year),
      `: ${capitalise(epidemicName(world, legend.epidemic))} reached `,
      t.town,
      ".",
    );
  }
  const teller = legend.teller;
  const from: Piece[] =
    teller.kind === "family"
      ? say`Told by the ${families[teller.of]!.name} family`
      : teller.kind === "quarter"
        ? say`Told in ${quarterName(world, plan, teller.of)}`
        : teller.kind === "neighbours"
          ? say`Told in ${t.now.link("settlement", teller.of, "the next town")}, about ${t.town}`
          : teller.kind === "faithful"
            ? say`Told by the keepers of the temple`
            : say`Told in ${t.town}`;
  return {
    by: parts(...from),
    tale: trimmed(told.flatMap(stop)),
    record: trimmed(record),
    changed: trimmed(changesOf(t, e).flatMap(stop)),
    shapes: t.shapes,
  };
}

function trimmed(pieces: Piece[]): SentencePart[] {
  const out = parts(...pieces);
  const last = out.at(-1);
  if (typeof last === "string") out[out.length - 1] = last.trimEnd();
  return out;
}
