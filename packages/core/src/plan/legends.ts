import { givenTuples } from "../history/characters";
import { GOODS, type Good } from "../history/goods";
import type { HistoryEvent } from "../history/types";
import { coinName, createNameBook } from "../language/names";
import type { StreamFactory } from "../rng/streams";
import { epithet } from "../text/rulers";
import type { World } from "../world/types";
import type { CropKind } from "./crops";
import { clamp, span } from "./geometry";
import type { Family } from "./families";
import type { Plan } from "./plan";
import { streamBy } from "./rivers";

/** What tellers do to a story. */
export type ChangeKind =
  /** A number grew: `n` is what it is told as. */
  | "swollen"
  /** The deed went to a better known ruler, the reign `of`. */
  | "moved"
  /** Another event, `of`, became part of this one. */
  | "joined"
  /** A fall by hunger became the work of a traitor. */
  | "betrayal"
  /** Holding out became one person's trick. */
  | "trick"
  /** It is said not to have happened. */
  | "denied"
  /** A sickness became a guest. */
  | "guest"
  /** Luck became a wonder. `n`: metres that lay between the temple and the harm. */
  | "wonder"
  /** An accident got a culprit, the realm `of`. */
  | "culprit"
  /** A disaster became the answer to a wrong. */
  | "slight"
  /** A disaster became a debt to the water or the hill. */
  | "owed"
  /** Someone is said to have known. */
  | "warned"
  /** Something was hidden and is still looked for. */
  | "hidden"
  /** A sign chose the spot. */
  | "sign"
  /** Good reasons became chance. */
  | "chance"
  /** Many became one or two. */
  | "single"
  /** Years of work became a night. */
  | "overnight"
  /** The work had a price. */
  | "price"
  /** A grant became the end of a wager. */
  | "won"
  /** The name of the place got a story. */
  | "named";

export interface Change {
  kind: ChangeKind;
  of: number;
  n: number;
}

/** Who tells it. */
export type TellerKind = "place" | "family" | "quarter" | "trade" | "faithful" | "neighbours";

/** The trades people have in stories. */
export const TRADES = [
  "miller",
  "tanner",
  "fisher",
  "salter",
  "smith",
  "carpenter",
  "mason",
  "gatekeeper",
  "ferryman",
  "shepherd",
  "baker",
  "weaver",
  "potter",
  "cobbler",
  "brewer",
  "furrier",
  "chandler",
  "vintner",
  "oil-maker",
  "saddler",
  "dyer",
  "spicer",
  "perfumer",
  "carver",
  "beadmaker",
  "jeweller",
  "silversmith",
  "armourer",
  "glassblower",
  "silk weaver",
  "confectioner",
  "papermaker",
] as const;

/** The trade that works with each good. */
export const TRADE_OF: Readonly<Record<Good, (typeof TRADES)[number]>> = {
  grain: "miller",
  livestock: "tanner",
  fish: "fisher",
  salt: "salter",
  ore: "smith",
  timber: "carpenter",
  stone: "mason",
  furs: "furrier",
  honey: "chandler",
  wine: "vintner",
  oil: "oil-maker",
  horses: "saddler",
  dyes: "dyer",
  spices: "spicer",
  incense: "perfumer",
  ivory: "carver",
  amber: "beadmaker",
  pearls: "jeweller",
  gems: "jeweller",
  tea: "spicer",
  silver: "silversmith",
  arms: "armourer",
  cloth: "weaver",
  glass: "glassblower",
  silk: "silk weaver",
  sugar: "confectioner",
  paper: "papermaker",
  porcelain: "potter",
};
/** ...as an index into `TRADES`, for a good by its place in `GOODS`. */
export const tradeOf = (good: number): number => TRADES.indexOf(TRADE_OF[GOODS[good] ?? "ore"]);

/** The one a story is about, if it is about somebody. */
export interface Hero {
  /** The given name; "" when it is forgotten. */
  name: string;
  female: boolean;
  /** Index into `TRADES`; -1 for one of a family. */
  trade: number;
  /** Index into the families of the place; -1. */
  family: number;
}

/**
 * A story a place tells about something that happened there. Only what was changed is kept; the
 * text code words it (`text/legends.ts`).
 */
export interface Legend {
  event: number;
  /** For an epidemic, which has no event of its own there: its id; else -1. */
  epidemic: number;
  /** The first is what the story turns on. */
  changes: Change[];
  teller: { kind: TellerKind; of: number };
  hero: Hero;
  /** Chooses among the ways to word it. */
  pick: number;
}

/** Which turns a story about an event may take. */
function turnsOf(e: HistoryEvent, plan: Plan, spared: number): ChangeKind[] {
  switch (e.type) {
    case "siege": {
      const f = e.effects.find((x) => x.kind === "siege");
      return f?.kind === "siege" && f.held
        ? ["trick", "trick", "wonder"]
        : ["betrayal", "betrayal", "denied"];
    }
    case "settlement-sacked":
      return ["betrayal", "hidden", "hidden", ...(spared > 0 ? (["wonder"] as const) : [])];
    case "fire":
      return ["slight", "culprit", "warned", ...(spared > 0 ? (["wonder"] as const) : [])];
    case "flood":
      return ["owed", "warned", ...(spared > 0 ? (["wonder", "wonder"] as const) : [])];
    case "earthquake":
      return ["owed", "warned"];
    case "raid":
      return ["trick", "trick", "warned", "betrayal", "hidden"];
    case "eruption":
      return ["owed", "owed", "warned", "slight", ...(spared > 0 ? (["wonder"] as const) : [])];
    case "settlement-founded":
      return ["named", "named", "named", "sign", "chance", "single"];
    case "quarter-founded": {
      const q = plan.quarters.find((x) => x.event === e.id);
      if (q?.kind === "newcomers") return ["single", "single", "chance"];
      return q?.kind === "crossing" ? ["owed"] : ["chance"];
    }
    case "market-granted":
      return ["won"];
    case "walls-raised":
      return ["overnight", "price", "single"];
    case "landmark-begun":
      return ["price", "chance", "overnight"];
    case "province-conquered":
      return ["denied"];
    case "province-converted":
      return ["sign", "wonder"];
    default:
      return [];
  }
}

/** How much a story of its kind is told, before anything else counts. */
const TOLD: Partial<Record<HistoryEvent["type"], number>> = {
  siege: 9,
  "settlement-sacked": 7,
  eruption: 8,
  raid: 5,
  "landmark-begun": 5,
  "settlement-founded": 4,
  "quarter-founded": 4,
  fire: 4,
  flood: 4,
  earthquake: 6,
  "walls-raised": 3,
  "market-granted": 3.5,
  "province-conquered": 2.5,
  "province-converted": 2,
};

/** How many metres lay between the temple and the nearest house an event took; 0 when it was struck too. */
export function sparedBy(plan: Plan, event: number, year: number): number {
  const temple = plan.works.find((w) => w.kind === "temple" && w.from < year && w.to > year);
  if (temple === undefined) return 0;
  let near = Infinity;
  for (let i = 0; i < plan.houseEnd.length; i++) {
    if (plan.houseEnd[i] !== event) continue;
    const o = plan.houseLot[i]! * 6;
    near = Math.min(near, span(plan.lots[o]! - temple.at[0], plan.lots[o + 1]! - temple.at[1]));
  }
  return near > 45 && near < Infinity ? Math.round(near) : 0;
}

/** The stories a place tells: more the larger and the older it is, each about something else. */
export function legendsOf(
  world: World,
  plan: Plan,
  families: readonly Family[],
  streams: StreamFactory,
): Legend[] {
  const h = world.society.history;
  const now = Math.min(h.years, plan.end - 1);
  const { province } = h.settlements[plan.settlement]!;
  const rng = streams("legends");
  const age = now - plan.founded;
  const people = plan.people[now - plan.founded] ?? 0;
  if (age < 60 || people < 40) return [];

  interface Source {
    e: HistoryEvent;
    epidemic: number;
    weight: number;
  }
  const sources: Source[] = [];
  const mine = new Set(plan.quarters.map((q) => q.event));
  for (const e of h.events) {
    // It takes two generations before a story is a legend.
    if (e.year < plan.founded || e.year > now - 50) continue;
    const told = TOLD[e.type];
    if (told === undefined) continue;
    const here =
      e.settlements.includes(plan.settlement) ||
      e.effects.some((f) => f.kind === "damage" && f.settlement === plan.settlement);
    if (e.type === "quarter-founded") {
      if (!mine.has(e.id)) continue;
    } else if (e.type === "landmark-begun") {
      const l = h.landmarks[e.subjects[0]?.id ?? -1];
      if (l?.settlement !== plan.settlement || l.built < 0) continue;
    } else if (e.type === "province-conquered" || e.type === "province-converted") {
      if (e.province !== province) continue;
    } else if (!here) continue;
    let weight = told;
    for (const f of e.effects)
      if (f.kind === "damage" && f.settlement === plan.settlement) weight *= 0.4 + 3 * f.share;
    sources.push({ e, epidemic: -1, weight: weight * rng.range(0.35, 1.6) });
  }
  sources.sort((a, b) => b.weight - a.weight || a.e.id - b.e.id);
  const count = clamp(
    Math.round(1 + age / 700 + (people > 2000 ? 1 : 0) + (people > 12000 ? 1 : 0)),
    1,
    5,
  );
  const told = new Map<string, number>();
  const out: Legend[] = [];
  /** The events that a legend tells of already. */
  const within = new Set<number>();
  const language =
    world.society.languages[world.society.peoples[plan.manners[0]!.people]!.languageId]!;
  const book = createNameBook();
  const given = new Set<string>();
  for (const s of sources) {
    if (out.length >= count) break;
    // One of a kind; a second only when little else happened.
    const kind = s.e.type === "settlement-sacked" ? "siege" : s.e.type;
    if ((told.get(kind) ?? 0) >= (sources.length > 2 * count ? 1 : 2) || within.has(s.e.id))
      continue;
    const legend = bend(s.e);
    if (legend === null) continue;
    told.set(kind, (told.get(kind) ?? 0) + 1);
    for (const e of [legend.event, ...legend.changes.map((c) => (c.kind === "joined" ? c.of : -1))])
      within.add(e);
    out.push(legend);
  }
  for (const w of plan.works) {
    if (w.kind !== "graves" || w.from > now - 50 || out.length >= count + 1 || !rng.chance(0.3))
      continue;
    const kind = rng.chance(0.6) ? "guest" : "denied";
    const teller = { kind: "place", of: -1 } as const;
    out.push({
      event: -1,
      epidemic: w.of,
      changes: [{ kind, of: -1, n: 0 }],
      teller,
      hero: heroOf(teller, w.from),
      pick: rng.nextU32(),
    });
    break;
  }
  return out;

  function bend(e: HistoryEvent): Legend | null {
    const spared = sparedBy(plan, e.id, e.year);
    let turns = turnsOf(e, plan, spared);
    // An enemy to blame: whoever fought the realm of the place most often, but not in that year.
    let foe = -1;
    if (turns.includes("culprit")) {
      const owner = ownerIn(e.year);
      const fights = new Map<number, number>();
      for (const w of h.wars) {
        const attackers = [w.attacker, ...w.attackerAllies];
        const defenders = [w.defender, ...w.defenderAllies];
        if (!attackers.includes(owner) && !defenders.includes(owner)) continue;
        const against = attackers.includes(owner) ? defenders : attackers;
        for (const r of against) {
          if (Math.abs(w.started - e.year) > 150) continue;
          const during = w.started <= e.year && (w.ended < 0 || w.ended >= e.year);
          fights.set(r, (fights.get(r) ?? 0) + (during ? -99 : 1));
        }
      }
      for (const [r, n] of fights) if (n > 0 && (foe < 0 || n > fights.get(foe)!)) foe = r;
      if (foe < 0) turns = turns.filter((t) => t !== "culprit");
    }
    if (turns.length === 0) return null;
    const kind = rng.pick(turns);
    const changes: Change[] = [
      { kind, of: kind === "culprit" ? foe : -1, n: kind === "wonder" ? spared : 0 },
    ];
    // The longer ago, the more was changed.
    const old = clamp((now - e.year) / 900, 0.15, 0.95);
    const siege = e.effects.find((x) => x.kind === "siege");
    if (siege?.kind === "siege" && rng.chance(0.4 + old / 2))
      changes.push({
        kind: "swollen",
        of: -1,
        n: clamp(rng.pick([3, 5, 7, 9]), Math.ceil(siege.months / 12) + 2, 12),
      });
    const ruler = e.type === "siege" || e.type === "settlement-sacked" ? e.realms[0] : undefined;
    if (ruler !== undefined && rng.chance(old)) {
      const famous = famousOf(ruler, e.year);
      if (famous >= 0) changes.push({ kind: "moved", of: famous, n: 0 });
    }
    if (rng.chance(old * 0.7)) {
      const other = h.events.find(
        (x) =>
          x.id !== e.id &&
          !within.has(x.id) &&
          x.type !== e.type &&
          (x.type === "fire" || x.type === "flood" || x.type === "siege") &&
          x.settlements.includes(plan.settlement) &&
          Math.abs(x.year - e.year) > 5 &&
          Math.abs(x.year - e.year) < 140,
      );
      if (other !== undefined && ["fire", "flood", "siege", "settlement-sacked"].includes(e.type))
        changes.push({ kind: "joined", of: other.id, n: Math.abs(other.year - e.year) });
    }
    const teller = tellerOf(e);
    const hero = heroOf(teller, e.year);
    return { event: e.id, epidemic: -1, changes, teller, hero, pick: rng.nextU32() };
  }

  /** The trades a place had in a year, by what stood there. */
  function tradesIn(year: number): number[] {
    const has = (...kinds: string[]): boolean =>
      plan.works.some((w) => kinds.includes(w.kind) && w.from <= year && w.to > year);
    const trades: (typeof TRADES)[number][] = ["baker", "weaver", "cobbler"];
    if (has("watermill", "windmill")) trades.push("miller", "miller");
    if (plan.walls.some((w) => w.phases[0]!.year <= year)) trades.push("gatekeeper");
    if (streamBy(plan.ground.rivers, plan.core) > 18) trades.push("ferryman");
    if (plan.ground.shore) trades.push("fisher", "fisher");
    if (people < 1500) trades.push("shepherd", "shepherd");
    else trades.push("smith", "carpenter", "potter", "brewer");
    for (const q of plan.quarters)
      if (q.kind === "craft" && q.year <= year) trades.push(TRADES[tradeOf(q.of)]!);
    for (const w of plan.works)
      if (w.kind === "workshop" && w.from <= year && w.to > year)
        trades.push(TRADES[tradeOf(w.of)]!);
    const grows = (kind: CropKind): boolean =>
      plan.crops.some((c) => c.kind === kind && c.from <= year && c.until > year);
    if (grows("vines")) trades.push("vintner");
    if (grows("olives")) trades.push("oil-maker");
    return trades.map((t) => TRADES.indexOf(t));
  }

  /** Somebody for a story: of the family that tells it, or of a trade. More have a name than not. */
  function heroOf(teller: Legend["teller"], year: number): Hero {
    const female = rng.chance(0.5);
    const family = teller.kind === "family" && rng.chance(0.75) ? teller.of : -1;
    const trade = family >= 0 ? -1 : teller.kind === "trade" ? teller.of : rng.pick(tradesIn(year));
    if (!rng.chance(0.6)) return { name: "", female, trade, family };
    const { people: by } = plan.manners[0]!;
    const tuples = givenTuples(rng, given);
    const name = coinName(book, language, "given", tuples, year, by, rng);
    given.add(name.concepts.join(" "));
    return { name: name.text, female, trade, family };
  }

  function tellerOf(e: HistoryEvent): Legend["teller"] {
    const quarter = plan.quarters.findIndex((q) => q.event === e.id);
    if (quarter >= 0) return { kind: "quarter", of: quarter };
    const family = families.findIndex((f) => f.to > now && f.deeds.some((d) => d.event === e.id));
    if (family >= 0 && rng.chance(0.6)) return { kind: "family", of: family };
    if (e.type === "province-converted") return { kind: "faithful", of: e.subjects[0]?.id ?? -1 };
    const near = plan.roads.find((r) => r.until > now);
    if (near !== undefined && rng.chance(0.12)) return { kind: "neighbours", of: near.to };
    const living = families
      .map((f, i) => ({ f, i }))
      .filter(({ f }) => f.to > now && f.from < e.year);
    if (living.length > 0 && rng.chance(0.25)) return { kind: "family", of: rng.pick(living).i };
    if (rng.chance(0.25)) return { kind: "trade", of: rng.pick(tradesIn(now)) };
    return { kind: "place", of: -1 };
  }

  function ownerIn(year: number): number {
    let owner = -1;
    for (const e of h.events) {
      if (e.year > year) break;
      for (const f of e.effects) if (f.kind === "owner" && f.province === province) owner = f.realm;
    }
    return owner;
  }

  /** The ruler of a realm people remember best among those near a year, by reign; -1 when it is the one who reigned. */
  function famousOf(realm: number, year: number): number {
    let best = -1;
    let score = Infinity;
    for (const r of h.reigns) {
      if (r.realm !== realm || r.start > now - 40 || epithet(h, r.ruler) === null) continue;
      const far = Math.max(0, r.start - year, year - (r.end < 0 ? now : r.end));
      if (far < score) {
        score = far;
        best = r.id;
      }
    }
    return score > 0 && score < 320 ? best : -1;
  }
}
