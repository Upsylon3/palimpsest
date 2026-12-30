import { ASK_RULES, RITES, asksAt } from "../history/asks";
import { suitedLands } from "../history/goods";
import { ownersOf } from "../history/owners";
import type {
  Ask,
  EventType,
  HistoryEvent,
  Reign,
  SettlementRole,
  SuccessionLaw,
  War,
} from "../history/types";
import { HUNGER } from "../history/hunger";
import { PLACE_EVENTS, placesStruck } from "../history/places";
import { WorkedOut, oneByOne } from "../list/worked-out";
import { chronicleOf, idAt, type Chronicle, type Hold } from "../stories/chronicle";
import type { World } from "../world/types";
import { capitalise } from "./capitalise";
import { faithName, formPhrase } from "./entity";
import { LAW_WORDS, counted, nth, plainText, yearSaid, years, type Piece } from "./parts";
import { wordingOrder } from "./voice";
import { ROUTE_WORDS, TOWN_WORDS, kinTie, pluralLandmark } from "./writer";

/** The span in which events of a kind are counted together, years. */
const CENTURY = 100;

/** Two realms, whichever comes first. */
const pair = (a: number, b: number): string => (a < b ? `${a}-${b}` : `${b}-${a}`);

/** What an event is filed under, for a later one to be counted with it. */
function keysOf(c: Chronicle, e: HistoryEvent): string[] {
  const keys: string[] = [];
  for (const x of e.effects) {
    if (x.kind === "law") keys.push(`law ${x.realm}`);
    if (x.kind === "settlement-role") keys.push(`role ${x.settlement}`);
  }
  if (e.type === "battle") keys.push(`battle at ${e.province}`, `battle of ${e.wars[0]!}`);
  else if (e.type === "province-conquered")
    keys.push(`taken at ${e.province}`, `taken in ${e.wars[0]!}`);
  else if (e.type === "royal-marriage") keys.push(`wed ${pair(e.realms[0]!, e.realms[1]!)}`);
  else if (e.type === "revolt") keys.push(`revolt ${e.realms[0]!}`);
  else if (e.type === "usurpation") keys.push(`seized ${e.realms[0]!}`);
  else if (HUNGER.has(e.type)) for (const p of e.provinces) keys.push(`${e.type} at ${p}`);
  else if (e.type === "landmark-damaged") keys.push(`damaged ${e.subjects[0]!.id}`);
  else if (PLACE_EVENTS.has(e.type)) {
    for (const s of placesStruck(e)) keys.push(`${e.type} at ${s}`);
    if (e.type === "raid") keys.push(`raided ${e.province}`);
    if (e.type === "eruption") keys.push(`eruption of ${e.subjects[0]!.id}`);
  } else if (e.type === "route-opened") {
    const { mode } = c.history.routes[e.subjects[0]!.id]!;
    keys.push(`route ${pair(e.settlements[0]!, e.settlements[1]!)}`, `route by ${mode}`);
  } else if (e.type === "settlement-grew")
    keys.push(`${roleOf(e)} anywhere`, `${roleOf(e)} of ${e.peoples[0]!}`);
  else if (e.type === "realm-founded")
    keys.push("realm", `realm of ${c.history.realms[e.realms[0]!]!.people}`);
  return keys;
}

/** The size a settlement grew or shrank to. */
function roleOf(e: HistoryEvent): SettlementRole {
  for (const x of e.effects) if (x.kind === "settlement-role") return x.role;
  return 0;
}

/** A finished history, with the ids of its events filed by what they are about. */
class Past {
  private readonly files = new Map<string, number[]>();

  constructor(readonly c: Chronicle) {}

  file(e: HistoryEvent): void {
    for (const key of keysOf(this.c, e)) {
      const list = this.files.get(key);
      if (list === undefined) this.files.set(key, [e.id]);
      else list.push(e.id);
    }
  }

  /** The events filed under `key`, in order. */
  filed(key: string): readonly number[] {
    return this.files.get(key) ?? [];
  }

  /** Those filed under `key` before `e`. */
  before(e: HistoryEvent, key: string): readonly number[] {
    const list = this.filed(key);
    const at = list.findIndex((id) => id >= e.id);
    return at < 0 ? list : list.slice(0, at);
  }

  /** The last of those. */
  last(e: HistoryEvent, key: string): HistoryEvent | undefined {
    return this.c.history.events.get(this.before(e, key).at(-1) ?? -1);
  }

  /** How many events filed under `key` a century counts by `e`, itself included. */
  inCentury(e: HistoryEvent, key: string): number {
    const { events } = this.c.history;
    return this.before(e, key).filter((id) => events.year(id) > e.year - CENTURY).length + 1;
  }
}

/** One thing the record knows about an event, as a sentence of its own without the full stop. */
type Fact = (p: Past, e: HistoryEvent) => Piece | null;

/** One of the ways to say a fact about `e`, as the world's voice has it. */
function told(p: Past, e: HistoryEvent, ...ways: Piece[]): Piece {
  const { seed } = p.c.world.settings;
  return ways[wordingOrder(seed, `fact on ${e.type}`, e.id, ways.length)[0]!]!;
}

/** Where in `holds` the change that `e` made stands, and what was before it. */
function changeAt(holds: readonly Hold[], e: HistoryEvent): { at: number; before?: Hold } {
  const at = holds.findIndex((h) => h.event === e.id);
  const before = holds[at - 1];
  return before === undefined ? { at } : { at, before };
}

/** The year until which `holds` had last given `id`, before the change at `at`; -1 for never. */
function until(holds: readonly Hold[], at: number, id: number): number {
  for (let i = at - 1; i >= 0; i--) if (holds[i]!.id === id) return holds[i + 1]!.year;
  return -1;
}

/** How many times something had happened in a century, this time included, from `from` on. */
const inCentury =
  (key: (e: HistoryEvent) => string, from: number, ...ways: ((n: number) => string)[]): Fact =>
  (p, e) => {
    const n = p.inCentury(e, key(e));
    return n < from ? null : told(p, e, ...ways.map((way) => capitalise(way(n))));
  };

/** That the same had struck a place of the event before, within a century: the worst struck counts. */
const again = (what: string): Fact =>
  inCentury(
    (e) => `${e.type} at ${e.settlements[0]!}`,
    2,
    (n) => `it was the ${nth(n)} ${what} in a century`,
    (n) => `it was the ${nth(n)} ${what} in the space of a hundred years`,
  );

/** Whether a war sets `a` and `b` against each other, as its first two realms. */
const between = (w: War, a: number, b: number): boolean =>
  pair(w.attacker, w.defender) === pair(a, b);

/** Whether realms `a` and `b` stand on either side of a war. */
function opposed(w: War, a: number, b: number): boolean {
  const attacks = (r: number): boolean => w.attacker === r || w.attackerAllies.includes(r);
  const defends = (r: number): boolean => w.defender === r || w.defenderAllies.includes(r);
  return (attacks(a) && defends(b)) || (attacks(b) && defends(a));
}

/** The reign of the event's `i`th subject over its realm. */
function reignOf(p: Past, e: HistoryEvent, i: number): Reign | undefined {
  const ruler = e.subjects[i]?.id;
  return p.c.reigns[e.realms[0]!]!.filter((r) => r.ruler === ruler && r.start <= e.year).at(-1);
}

/** How long `who` had reigned, when that was very long or no time at all. */
const reigned =
  (who: string, i: number, long: number): Fact =>
  (p, e) => {
    const reign = reignOf(p, e, i);
    if (reign === undefined) return null;
    const n = e.year - reign.start;
    if (n === 0) return `${who} had reigned for less than a year`;
    if (n < long) return null;
    return told(p, e, `${who} had reigned for ${years(n)}`, [
      `${who} had reigned since `,
      yearSaid(reign.start),
    ]);
  };

/** A faith a province or a realm turned from: how long it had held it, and whether it came back. */
const formerFaith =
  (who: string, holds: (c: Chronicle, e: HistoryEvent) => readonly Hold[], long: number): Fact =>
  (p, e) => {
    const list = holds(p.c, e);
    const { at, before } = changeAt(list, e);
    if (before === undefined || before.id < 0) return null;
    const back = until(list, at - 1, list[at]!.id);
    if (back >= 0)
      return told(
        p,
        e,
        [`${who} had followed it before, until `, yearSaid(back)],
        [`${who} had turned from it in `, yearSaid(back)],
      );
    const n = e.year - before.year;
    if (n < long) return null;
    const followed = `${who} had followed ${faithName(p.c.world, before.id, "another faith")}`;
    return told(p, e, `${followed} for ${years(n)}`, [`${followed} since `, yearSaid(before.year)]);
  };

/** What a faith asked in the year of `e` that the one before it did not, and what only that one asked. */
function newAsks(
  p: Past,
  e: HistoryEvent,
  holds: readonly Hold[],
): Record<"taken" | "left", Ask[]> | null {
  const { at, before } = changeAt(holds, e);
  const { religions } = p.c.history;
  const [old, now] = [religions[before?.id ?? -1], religions[holds[at]?.id ?? -1]];
  if (old === undefined || now === undefined) return null;
  const [was, is] = [asksAt(old, e.year), asksAt(now, e.year)];
  return { taken: is.filter((a) => !was.includes(a)), left: was.filter((a) => !is.includes(a)) };
}

/** What people did otherwise now that another faith asked it of them. */
const NOW: Partial<Record<Ask, Piece[]>> = {
  "no-meat": ["They were to eat no meat now", "Meat was forbidden to them now"],
  burned: ["They were to burn their dead now", "Their dead were for the fire now"],
  birds: ["They were to leave their dead to the birds now", "Their dead were for the birds now"],
  mounds: ["They were to raise mounds over their dead now"],
};
/** And what they no longer had to do. */
const NO_MORE: Partial<Record<Ask, Piece[]>> = {
  "no-meat": ["They were free to eat meat now"],
  burned: ["They no longer burned their dead"],
  birds: ["They no longer left their dead to the birds"],
  mounds: ["They raised no more mounds over their dead"],
};

/** What a new faith changed in a land: its vines, its burials, its food. */
const otherWays: Fact = (p, e) => {
  const asks = newAsks(p, e, p.c.faiths[e.province]!);
  if (asks === null) return null;
  const { taken, left } = asks;
  const vines = suitedLands(p.c.world).wine?.[e.province] ?? 0;
  const ways: Piece[] = [];
  if (vines > ASK_RULES.vines) {
    if (taken.includes("no-wine"))
      ways.push("They pulled up their vines", "Their vines were pulled up");
    if (left.includes("no-wine")) ways.push("They were free to grow wine now");
  }
  for (const a of taken) ways.push(...(NOW[a] ?? []));
  const hasRite = taken.some((a) => RITES.includes(a));
  for (const a of left) if (!(hasRite && RITES.includes(a))) ways.push(...(NO_MORE[a] ?? []));
  return ways.length === 0 ? null : told(p, e, ...ways);
};

/** What a new faith changed at a court. */
const otherCourt: Fact = (p, e) => {
  const asks = newAsks(p, e, p.c.beliefs[e.realms[0]!]!);
  if (asks === null) return null;
  const { taken, left } = asks;
  const ways: Piece[] = [];
  if (taken.includes("no-wine"))
    ways.push("Its court poured away its wine", "No more wine was served at its court");
  if (left.includes("no-wine")) ways.push("Its court was free to drink wine now");
  if (taken.includes("incense")) ways.push("Its court needed incense for every prayer now");
  if (taken.includes("no-images")) ways.push("Nobody was to raise statues of its rulers now");
  return ways.length === 0 ? null : told(p, e, ...ways);
};

/**
 * How long something had lasted, or since when: "It had been open for 210 years". Told from `least`
 * years on, and up to `brief` years as short.
 */
const lasted =
  (
    since: (p: Past, e: HistoryEvent) => number | undefined,
    [least, brief]: [least: number, brief: number],
    ...ways: ((span: string, year: Piece) => Piece)[]
  ): Fact =>
  (p, e) => {
    const from = since(p, e);
    if (from === undefined || from < 0) return null;
    const n = e.year - from;
    const short = n > 0 && n <= brief;
    if (n < least && !short) return null;
    const span = short ? `only ${years(n)}` : years(n);
    return told(p, e, ...ways.map((way) => way(span, yearSaid(from))));
  };

/** How long the settlement had been of the size it was before a change. */
const sizeLasted =
  (least: number, brief: number): Fact =>
  (p, e) => {
    const last = p.last(e, `role ${e.settlements[0]!}`);
    const was = `It had been a ${TOWN_WORDS[last === undefined ? 0 : roleOf(last)]!}`;
    return lasted(
      () => last?.year ?? p.c.history.settlements[e.settlements[0]!]!.founded,
      [least, brief],
      (span) => `${was} for ${span}`,
      (_, year) => [`${was} since `, year],
    )(p, e);
  };

const treaty: (p: Past, e: HistoryEvent) => number | undefined = (p, e) =>
  p.c.history.treaties[e.subjects[0]?.id ?? -1]?.year;

/** "It", or "They" for a landmark whose name is a plural. */
function landmarkIt(p: Past, e: HistoryEvent): string {
  return pluralLandmark(p.c.history.landmarks[e.subjects[0]!.id]!.kind) ? "They" : "It";
}

const stoodFor: Fact = (p, e) =>
  lasted(
    () => p.c.history.landmarks[e.subjects[0]!.id]!.built,
    [50, 0],
    (span) => `${landmarkIt(p, e)} had stood for ${span}`,
    (_, year) => [`${landmarkIt(p, e)} dated from `, year],
  )(p, e);

/** How many had a treasure before it changed hands, or how long it had been where it was. */
const hadOwners: Fact = (p, e) => {
  const h = p.c.history;
  const t = h.treasures[e.subjects[0]!.id]!;
  const before = ownersOf(h, t).filter((x) => x.from < e.year);
  if (before.length > 2) return `It had had ${counted(before.length, "owner", "owners")} before`;
  const last = before.at(-1);
  const span = last === undefined ? 0 : e.year - last.from;
  return span < 60 ? null : `It had been there for ${years(span)}`;
};

/** What a sentence can add, by kind of event: the first that holds is told. */
const FACTS: Partial<Record<EventType, readonly Fact[]>> = {
  "province-settled": [
    (p, e) => {
      const { before } = changeAt(p.c.peoples[e.province]!, e);
      return before === undefined || before.id >= 0
        ? null
        : ["Nobody had lived there since ", yearSaid(before.year)];
    },
  ],
  "settlement-grew": [
    (p, e) =>
      p.before(e, `${roleOf(e)} anywhere`).length === 0
        ? `It was the first ${TOWN_WORDS[roleOf(e)]!} of the known world`
        : null,
    (p, e) =>
      p.before(e, `${roleOf(e)} of ${e.peoples[0]!}`).length === 0
        ? `It was their first ${TOWN_WORDS[roleOf(e)]!}`
        : null,
    (p, e) => {
      const lost = p
        .before(e, `role ${e.settlements[0]!}`)
        .map((id) => p.c.history.events.get(id)!)
        .filter((x) => x.type === "settlement-declined" && roleOf(x) === roleOf(e) - 1)
        .at(-1);
      if (lost === undefined) return null;
      const year = yearSaid(lost.year);
      return told(
        p,
        e,
        ["It had been one before, until ", year],
        ["It had last been one in ", year],
        ["It had shrunk from that size in ", year],
      );
    },
    sizeLasted(300, 0),
  ],
  "settlement-declined": [sizeLasted(150, 20)],
  "settlement-abandoned": [
    lasted(
      (p, e) => p.c.history.settlements[e.settlements[0]!]!.founded,
      [50, 0],
      (span) => `People had lived there for ${span}`,
      (_, year) => ["It had been founded in ", year],
    ),
  ],
  "settlement-renamed": [
    lasted(
      (p, e) =>
        p.c.history.settlements[e.settlements[0]!]!.names.filter((n) => n.year < e.year).at(-1)
          ?.year,
      [100, 0],
      (span) => `It had borne the old name for ${span}`,
      (_, year) => ["It had borne the old name since ", year],
    ),
  ],
  famine: [
    (p, e) =>
      e.provinces.length > 1
        ? null
        : inCentury(
            (x) => `famine at ${x.province}`,
            3,
            (n) => `It was the ${nth(n)} famine there in a century`,
            (n) =>
              `${counted(n - 1, "famine", "famines")} had struck there in the hundred years before`,
          )(p, e),
  ],
  "realm-founded": [
    (p, e) =>
      p.before(e, "realm").length === 0 ? "It was the first realm of the known world" : null,
    (p, e) =>
      p.before(e, `realm of ${p.c.history.realms[e.realms[0]!]!.people}`).length === 0
        ? "It was their first realm"
        : null,
  ],
  "province-joined": [
    (p, e) => {
      const { before } = changeAt(p.c.owners[e.province]!, e);
      return before === undefined || before.id >= 0
        ? null
        : ["It had belonged to no realm since ", yearSaid(before.year)];
    },
  ],
  "government-changed": [
    (p, e) => {
      const before = p.c.forms[e.realms[0]!]!.filter((f) => f.year < e.year).at(-1);
      const n = e.year - (before?.year ?? e.year);
      if (before === undefined || n < 50) return null;
      const form = formPhrase(before.form);
      return told(p, e, `The change came after ${years(n)} as ${form}`, [
        `It had been ${form} since `,
        yearSaid(before.year),
      ]);
    },
  ],
  "capital-moved": [
    lasted(
      (p, e) => changeAt(p.c.capitals[e.realms[0]!]!, e).before?.year,
      [50, 0],
      (span) => `The old capital had served for ${span}`,
      (_, year) => ["The old capital had served since ", year],
    ),
  ],
  "war-declared": [
    (p, e) => {
      const war = p.c.history.wars[e.wars[0]!]!;
      const { attacker: a, defender: b } = war;
      const earlier = p.c.wars[a]!.filter((w) => w.id < war.id && between(w, a, b));
      const n = earlier.filter((w) => w.started > e.year - CENTURY).length + 1;
      if (n >= 3)
        return told(
          p,
          e,
          `It was their ${nth(n)} war in a century`,
          `They had fought ${counted(n - 1, "war", "wars")} in the hundred years before`,
        );
      const last = Math.max(-1, ...earlier.map((w) => w.ended));
      if (last < 0) return null;
      if (e.year - last >= CENTURY) return ["They had not been at war since ", yearSaid(last)];
      if (e.year - last > 15) return null;
      const year = yearSaid(last);
      return told(p, e, ["They had made peace in ", year], ["Their last war had ended in ", year]);
    },
    (p, e) => {
      const war = p.c.history.wars[e.wars[0]!]!;
      const busy = (r: number): boolean =>
        p.c.wars[r]!.some((w) => w.started < e.year && (w.ended < 0 || w.ended > e.year));
      if (busy(war.defender)) return "The defender was already at war elsewhere";
      return busy(war.attacker) ? "The attacker was already at war elsewhere" : null;
    },
  ],
  battle: [
    (p, e) => {
      const war = p.before(e, `battle of ${e.wars[0]!}`);
      let n = 0;
      const wonBy = (id: number): number => p.c.history.events.get(id)!.realms[0]!;
      while (n < war.length && wonBy(war[war.length - 1 - n]!) === e.realms[1]) n++;
      return n < 2 ? null : `The other side had won the ${counted(n, "battle", "battles")} before`;
    },
    inCentury(
      (e) => `battle at ${e.province}`,
      3,
      (n) => `It was the ${nth(n)} battle there in a century`,
      (n) =>
        `${counted(n - 1, "battle", "battles")} had been fought there in the hundred years before`,
      (n) => `It was the ${nth(n)} time in a century that armies met there`,
    ),
    (p, e) => {
      const n = p.before(e, `battle of ${e.wars[0]!}`).length + 1;
      return n < 4 ? null : `It was the ${nth(n)} battle of the war`;
    },
  ],
  peace: [
    (p, e) => {
      // A war's conquests stand in the log right after its peace, which settles them.
      const n = p.filed(`taken in ${e.wars[0]!}`).length;
      if (n === 0) return told(p, e, "No province changed hands", "Neither side took a province");
      const provinces = capitalise(counted(n, "province", "provinces"));
      return told(p, e, `${provinces} changed hands`, `${provinces} passed to another realm`);
    },
  ],
  "province-conquered": [
    (p, e) =>
      p.c.sizes[e.realms[1]!]!.some((s) => s.event === e.id && s.count === 0)
        ? "It was the loser's last province"
        : null,
    (p, e) => {
      const holds = p.c.owners[e.province]!;
      const back = until(holds, changeAt(holds, e).at, e.realms[0]!);
      if (back < 0) return null;
      const year = yearSaid(back);
      return told(
        p,
        e,
        ["The victor had held it until ", year],
        ["It had been the victor's until ", year],
      );
    },
    (p, e) => {
      const n = p.inCentury(e, `taken at ${e.province}`);
      return n < 3 ? null : `It was the ${nth(n)} time in a century that it was taken`;
    },
    (p, e) => {
      const { before } = changeAt(p.c.owners[e.province]!, e);
      const n = e.year - (before?.year ?? e.year);
      if (before === undefined || n < 150) return null;
      return told(p, e, `It had not changed hands for ${years(n)}`, [
        "The loser had held it since ",
        yearSaid(before.year),
      ]);
    },
  ],
  revolt: [
    inCentury(
      (e) => `revolt ${e.realms[0]!}`,
      2,
      (n) => `It was the ${nth(n)} revolt against it in a century`,
      (n) =>
        `The realm had faced ${counted(n - 1, "revolt", "revolts")} in the hundred years before`,
    ),
  ],
  succession: [
    (p, e) => {
      const heir = p.c.history.characters.get(e.subjects[0]!.id)!;
      const age = e.year - heir.born;
      if (age < 1) return "The new ruler was not yet a year old";
      return age >= 10 && age < 65
        ? null
        : `The new ruler was ${counted(age, "year", "years")} old`;
    },
    (p, e) =>
      reigned(
        reignOf(p, e, 1)?.out === "abdication" ? "The old ruler" : "The late ruler",
        1,
        40,
      )(p, e),
    (p, e) => {
      const rulers = p.c.reigns[e.realms[0]!]!.filter(
        (r) => r.start > e.year - 10 && r.start <= e.year,
      ).length;
      return rulers < 3 ? null : `It was the ${nth(rulers)} ruler of the realm in ten years`;
    },
  ],
  usurpation: [
    inCentury(
      (e) => `seized ${e.realms[0]!}`,
      2,
      (n) => `It was the ${nth(n)} time in a century that the throne was seized`,
    ),
    reigned("The fallen ruler", 1, 30),
  ],
  "dynasty-founded": [
    (p, e) => {
      const mine = e.subjects[1]!.id;
      const earlier = p.c.reigns[e.realms[0]!]!.filter((r) => r.start <= e.year);
      const n = new Set(earlier.map((r) => r.dynasty).filter((d) => d >= 0 && d !== mine)).size + 1;
      return n < 3 ? null : `It was the ${nth(n)} house to rule the realm`;
    },
  ],
  "dynasty-extinct": [
    (p, e) => {
      const house = p.c.history.dynasties[e.subjects[0]!.id]!;
      const reigns = p.c.history.reigns.filter((r) => r.dynasty === house.id);
      const rulers = counted(new Set(reigns.map((r) => r.ruler)).size, "ruler", "rulers");
      const n = e.year - house.founded;
      if (n < 1) return null;
      return told(
        p,
        e,
        `It had given ${rulers} in ${years(n)}`,
        `${capitalise(rulers)} had come from it in ${years(n)}`,
      );
    },
  ],
  "law-changed": [
    (p, e) => {
      let law: SuccessionLaw | null = null;
      for (const x of p.last(e, `law ${e.realms[0]!}`)?.effects ?? [])
        if (x.kind === "law") law = x.law;
      return law === null ? null : `Until then its rulers had been chosen by ${LAW_WORDS[law]}`;
    },
  ],
  "route-opened": [
    (p, e) => {
      const { mode } = p.c.history.routes[e.subjects[0]!.id]!;
      if (p.before(e, `route by ${mode}`).length > 0) return null;
      return `It was the first ${ROUTE_WORDS[mode]} of the known world`;
    },
    (p, e) => {
      const [a, b] = [e.settlements[0]!, e.settlements[1]!];
      const last = p.last(e, `route ${pair(a, b)}`);
      const closed = last && p.c.history.routes[last.subjects[0]!.id]!.closed;
      // Another way between the two may still be open, and close later.
      if (closed === undefined || closed < 0 || closed > e.year) return null;
      const year = yearSaid(closed);
      return told(
        p,
        e,
        ["An earlier one had closed in ", year],
        ["The last one between the two had closed in ", year],
      );
    },
  ],
  "route-closed": [
    lasted(
      (p, e) => p.c.history.routes[e.subjects[0]!.id]!.opened,
      [1, 10],
      (span) => `The route had been open for ${span}`,
      (span) => `The route had carried goods for ${span}`,
      (_, year) => ["The route had opened in ", year],
    ),
  ],
  "royal-marriage": [
    (p, e) => {
      const chars = p.c.history.characters;
      const tie = kinTie(chars, chars.get(e.subjects[0]!.id)!, chars.get(e.subjects[1]!.id)!);
      if (tie === null) return null;
      return tie === "cousin" ? "They were cousins" : `The groom was the bride's ${tie}`;
    },
    (p, e) => {
      const [a, b] = [e.realms[0]!, e.realms[1]!];
      const last = p.c.wars[a]!.filter((w) => w.started < e.year && opposed(w, a, b)).at(-1);
      if (last === undefined || last.ended === e.year) return null;
      if (last.ended < 0 || last.ended > e.year) return "Their realms were at war";
      if (e.year - last.ended > 25) return null;
      const year = yearSaid(last.ended);
      return told(
        p,
        e,
        ["Their realms had been at war until ", year],
        ["A war between their realms had ended in ", year],
      );
    },
    inCentury(
      (e) => `wed ${pair(e.realms[0]!, e.realms[1]!)}`,
      3,
      (n) => `It was the ${nth(n)} marriage between the two realms in a century`,
      (n) =>
        `The two realms had made ${counted(n - 1, "match", "matches")} in the hundred years before`,
    ),
  ],
  "alliance-formed": [
    (p, e) => {
      const [a, b] = [e.realms[0]!, e.realms[1]!];
      const last = p.c.wars[a]!.filter(
        (w) => opposed(w, a, b) && w.ended >= 0 && w.ended < e.year,
      ).at(-1);
      return last === undefined ? null : ["They had been at war until ", yearSaid(last.ended)];
    },
  ],
  "alliance-ended": [
    lasted(
      treaty,
      [1, 0],
      (span) => `It had held for ${span}`,
      (_, year) => ["It had been made in ", year],
    ),
  ],
  "vassal-sworn": [
    (p, e) => {
      const n = p.c.overlords.filter((o) => idAt(o, e.year) === e.realms[1]!).length;
      return n < 3 ? null : `The overlord had ${counted(n, "vassal", "vassals")} by then`;
    },
  ],
  "vassal-freed": [
    lasted(
      treaty,
      [1, 0],
      (span) => `It had been a vassal for ${span}`,
      (_, year) => ["It had been a vassal since ", year],
    ),
  ],
  "epidemic-reached": [
    (p, e) => {
      const n = p.c.history.epidemics[e.subjects[0]!.id]!.realms.indexOf(e.realms[0]!) + 1;
      if (n < 3) return null;
      const others = capitalise(counted(n - 1, "realm", "realms"));
      return told(
        p,
        e,
        `It was the ${nth(n)} realm to fall sick`,
        `${others} had fallen sick before`,
      );
    },
  ],
  "epidemic-ended": [
    lasted(
      (p, e) => p.c.history.epidemics[e.subjects[0]!.id]!.began,
      [5, 0],
      (span) => `It had raged for ${span}`,
    ),
  ],
  "realm-converted": [otherCourt, formerFaith("It", (c, e) => c.beliefs[e.realms[0]!]!, 1)],
  "province-converted": [
    (p, e) => {
      const { before } = changeAt(p.c.faiths[e.province]!, e);
      if (before === undefined || before.id < 0) return null;
      const last = p.c.faithSizes[before.id]!.some((s) => s.event === e.id && s.count === 0);
      return last
        ? `They had been the last to follow ${faithName(p.c.world, before.id, "another faith")}`
        : null;
    },
    otherWays,
    formerFaith("They", (c, e) => c.faiths[e.province]!, 400),
  ],
  "innovation-adopted": [
    (p, e) => {
      for (const x of e.effects) {
        if (x.kind !== "innovation") continue;
        const learned = p.c.learned[x.innovation]!;
        if (learned[1]?.event === e.id) return "Only one realm had done so before";
        const n = e.year - learned[0]!.year;
        if (n < 200) return null;
        return told(p, e, `It had been known elsewhere for ${years(n)}`, [
          "It had been known elsewhere since ",
          yearSaid(learned[0]!.year),
        ]);
      }
      return null;
    },
  ],
  "landmark-built": [
    lasted(
      (p, e) => p.c.history.landmarks[e.subjects[0]!.id]!.begun,
      [10, 0],
      (span) => `The work had gone on for ${span}`,
      (_, year) => ["The work had begun in ", year],
    ),
  ],
  "landmark-damaged": [stoodFor],
  "treasure-taken": [hadOwners],
  "treasure-given": [hadOwners],
  "treasure-sold": [hadOwners],
  "treasure-stolen": [hadOwners],
  "treasure-lost": [hadOwners],
  siege: [again("siege of the place")],
  "settlement-sacked": [again("sack of the place")],
  raid: [
    inCentury(
      (e) => `raided ${e.province}`,
      3,
      (n) => `it was the ${nth(n)} raid there in a century`,
      (n) => `${counted(n - 1, "raid", "raids")} had struck there in the hundred years before`,
    ),
  ],
  fire: [again("great fire there")],
  flood: [again("flood there")],
  earthquake: [again("earthquake there")],
  eruption: [
    (p, e) => {
      const last = p.last(e, `eruption of ${e.subjects[0]!.id}`);
      return last === undefined
        ? told(
            p,
            e,
            "Nobody had known it to do so before",
            "It had been quiet for as long as anyone could tell",
          )
        : told(
            p,
            e,
            ["It had last done so in ", yearSaid(last.year)],
            `It had been quiet for ${counted(e.year - last.year, "year", "years")}`,
          );
    },
  ],
  drought: [
    inCentury(
      (e) => `drought at ${e.province}`,
      2,
      (n) => `it was the ${nth(n)} drought there in a century`,
      (n) => `it was the ${nth(n)} in the space of a hundred years`,
    ),
  ],
  "great-winter": [
    inCentury(
      (e) => `great-winter at ${e.province}`,
      2,
      (n) => `it was the ${nth(n)} such winter there in a century`,
      (n) => `it was the ${nth(n)} in the space of a hundred years`,
    ),
  ],
  "landmark-ruined": [stoodFor],
  "landmark-rebuilt": [
    (p, e) => {
      const hurt = p.last(e, `damaged ${e.subjects[0]!.id}`);
      return hurt === undefined
        ? null
        : [`${landmarkIt(p, e)} had been damaged in `, yearSaid(hurt.year)];
    },
  ],
  "province-assimilated": [
    lasted(
      (p, e) => p.c.owners[e.province]!.filter((h) => h.year <= e.year).at(-1)?.year,
      [100, 0],
      (span) => `The realm had held the province for ${span}`,
      (_, year) => ["The realm had held the province since ", year],
    ),
  ],
  regency: [
    (p, e) => {
      const reign = reignOf(p, e, 0);
      const over = e.effects.some((x) => x.kind === "regent" && x.character < 0);
      return reign === undefined || !over || e.year === reign.start
        ? null
        : `The realm had been under a regent for ${years(e.year - reign.start)}`;
    },
  ],
  "realm-fell": [
    lasted(
      (p, e) => p.c.history.realms[e.realms[0]!]!.founded,
      [1, 20],
      (span) => `It had stood for ${span}`,
      (_, year) => ["It had been founded in ", year],
    ),
  ],
};

export const pasts = new WorkedOut(function* (world: World): Generator<void, Past> {
  const past = new Past(chronicleOf(world));
  yield* oneByOne(world.society.history.events, (e) => past.file(e));
  return past;
});

/**
 * One thing the finished record of `world` knows about an event beyond the event itself, to follow
 * the sentence `said` of it: "It was the third battle there in a century". Only what was so by then,
 * never what came later, and no length of time that `said` tells already; null when there is nothing
 * worth a word, or `e` is no event of the record.
 */
export function factAbout(world: World, e: HistoryEvent, said: string): Piece | null {
  const facts = FACTS[e.type];
  const known = world.society.history.events.get(e.id);
  if (facts === undefined || known?.type !== e.type || known.year !== e.year) return null;
  const past = pasts.of(world);
  for (const fact of facts) {
    const more = fact(past, e);
    if (more === null) continue;
    const [span] = /\S+ years?\b/.exec(plainText(more)) ?? [];
    if (span === undefined || !said.includes(span)) return more;
  }
  return null;
}
