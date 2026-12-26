import { HUNGER } from "../../history/hunger";
import type { Piece } from "../../text/parts";
import { group, roughly, withArticle } from "../../text/parts";
import { endOf, entryAt, idAt, type Chronicle, type Hold } from "../chronicle";
import { counted, inWords, times, years, type Teller } from "../teller";
import { define, refs, type Detector } from "./define";

/** A province's largest settlement, which stands for the place, and the years it stood. */
interface Place {
  p: number;
  id: number;
  from: number;
  to: number;
}

/** The people a settlement needs once in its life for its place to be told of. */
const PLACE = 2000;

function places(c: Chronicle): Place[] {
  const out: Place[] = [];
  for (const id of c.topTown) {
    const s = c.history.settlements[id];
    if (s === undefined || c.heights[id]!.people < PLACE) continue;
    out.push({ p: s.province, id, from: s.founded, to: endOf(c, s.abandoned) });
  }
  return out;
}

/** The events of `ids` that happened while the place stood. */
const during = (c: Chronicle, ids: readonly number[], { from, to }: Place): number[] =>
  ids.filter((id) => {
    const { year } = c.history.events[id]!;
    return year >= from && year <= to;
  });

/** What a place had in turn while it stood, whatever it was founded under first. */
function had(list: readonly Hold[], { from, to }: Place): Hold[] {
  const first = entryAt(list, from);
  const rest = list.filter((h) => h.year > from && h.year <= to);
  return first === undefined ? rest : [first, ...rest];
}

const yearOf = (c: Chronicle, event: number): number => c.history.events[event]!.year;

/** The years in which great plagues reached province `p`, with each plague. */
const plagueYears = (c: Chronicle, p: number): { id: number; year: number }[] =>
  c.plagues[p]!.map((id) => {
    const e = c.history.epidemics[id]!;
    return { id, year: e.infected[e.provinces.indexOf(p)]! };
  });

/** What befell a town after `from` and up to `to`: the plagues, and how many of the rest. */
function troublesOf(
  c: Chronicle,
  settlement: number,
  from: number,
  to: number,
): { plagues: number[]; taken: number; famines: number } {
  const p = c.history.settlements[settlement]!.province;
  const within = (year: number): boolean => year > from && year <= to;
  return {
    plagues: plagueYears(c, p)
      .filter((x) => within(x.year))
      .map((x) => x.id),
    taken: c.captures[p]!.filter((e) => within(yearOf(c, e))).length,
    famines: c.famines[p]!.filter((e) => within(yearOf(c, e))).length,
  };
}

/** The same in words: "the great plague of 1100, two conquests and a famine". */
function troubles(t: Teller, settlement: number, from: number, to: number): Piece[] {
  const { plagues, taken, famines } = troublesOf(t.c, settlement, from, to);
  const some = (n: number, one: string, many: string): Piece[] =>
    n === 0 ? [] : [n === 1 ? one : `${inWords(n)} ${many}`];
  return [
    // A plague is named after the year it began in: one that was under way before goes without.
    ...(plagues.length === 1 && t.c.history.epidemics[plagues[0]!]!.began > from
      ? [t.name("epidemic", plagues[0]!)]
      : some(plagues.length, "a great plague", "great plagues")),
    ...some(taken, "a conquest", "conquests"),
    ...some(famines, "a famine", "famines"),
  ];
}

/** Finds, for each place, the events of one of the chronicle's lists: battles, famines. */
const countOf =
  (list: "captures" | "battles" | "famines") =>
  (
    c: Chronicle,
  ): { id: number; value: number; from: number; to: number; events: number[]; facts: object }[] =>
    places(c).flatMap((place) => {
      const events = during(c, c[list][place.p]!, place);
      if (events.length === 0) return [];
      const [from, to] = [yearOf(c, events[0]!), yearOf(c, events.at(-1)!)];
      return [{ id: place.id, value: events.length, from, to, events, facts: {} }];
    });

/** How often a settlement was taken in war while it stood. */
function fallsOf(c: Chronicle, id: number): number {
  const { province, founded, abandoned } = c.history.settlements[id]!;
  const place = { p: province, id, from: founded, to: endOf(c, abandoned) };
  return during(c, c.captures[province]!, place).length;
}

/** The id that `list` names most often and how often it does. */
function commonest(list: readonly number[]): { id: number; n: number } {
  const seen = new Map<number, number>();
  let best = { id: -1, n: 0 };
  for (const id of list) {
    const n = (seen.get(id) ?? 0) + 1;
    seen.set(id, n);
    if (n > best.n) best = { id, n };
  }
  return best;
}

/** "a temple", "two castles", "walls": what stands in a town, by kind. */
function works(t: Teller, ids: readonly number[]): Piece[] {
  const kinds = new Map<string, number>();
  for (const id of ids) {
    const { kind } = t.c.history.landmarks[id]!;
    kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
  }
  return [...kinds].map(([kind, n]) => {
    const word = kind.replace("-", " ");
    if (word.endsWith("s")) return word;
    const many = word.endsWith("y") ? `${word.slice(0, -1)}ies` : `${word}s`;
    return n === 1 ? withArticle(word) : `${inWords(n)} ${many}`;
  });
}

export const PLACES: readonly Detector[] = [
  define({
    id: "place.taken",
    family: "sieges",
    kind: "settlement",
    perHistory: true,
    least: 4,
    find: (c) =>
      countOf("captures")(c).map((x) => {
        const takers = x.events.map((e) => c.history.events[e]!.realms[0]!);
        const { id, n } = commonest(takers);
        const facts = { takers: new Set(takers).size, most: n };
        return { ...x, others: refs("realm", [id]), facts };
      }),
    title: (t, f) => [t.place(f.subject.id, f.to), `, taken ${times(f.value)}`],
    tell: (t, f, s) => [
      s.it,
      ` was taken in war ${times(f.value)} `,
      t.span(f.from, f.to),
      f.facts.most > 2 && f.facts.takers > 1
        ? [`, ${times(f.facts.most)} by `, t.realm(f.others[0]!.id, f.to)]
        : `, by ${counted(f.facts.takers, "realm", "different realms")}`,
    ],
  }),
  define({
    id: "place.realms",
    family: "sieges",
    kind: "settlement",
    perHistory: true,
    least: 4,
    find: (c) =>
      places(c).flatMap((place) => {
        const holds = had(c.owners[place.p]!, place);
        const years = new Map<number, number>();
        holds.forEach((h, i) => {
          if (h.id < 0) return;
          const until = holds[i + 1]?.year ?? place.to;
          years.set(h.id, (years.get(h.id) ?? 0) + until - Math.max(h.year, place.from));
        });
        const [longest] = [...years].sort((a, b) => b[1] - a[1]);
        if (longest === undefined) return [];
        return [
          {
            id: place.id,
            value: years.size,
            from: Math.max(place.from, holds[0]!.year),
            to: holds.at(-1)!.year,
            known: longest[0] === holds.at(-1)!.id ? place.to : holds.at(-1)!.year,
            events: holds.filter((h) => h.year >= place.from).map((h) => h.event),
            others: refs("realm", [longest[0]]),
            facts: { longest: longest[1] },
          },
        ];
      }),
    title: (t, f) => [`${inWords(f.value)} masters for `, t.place(f.subject.id, f.to)],
    tell: (t, f, s) => [
      s.it,
      ` has belonged to ${counted(f.value, "realm", "realms")}. `,
      f.facts.longest < 150
        ? `None of them kept ${s.again.them} for more than ${years(f.facts.longest)}`
        : [
            `The one that kept ${s.again.them} longest, for ${years(f.facts.longest)}, was `,
            t.realm(f.others[0]!.id, f.to),
          ],
    ],
  }),
  define({
    id: "place.battles",
    family: "sieges",
    kind: "settlement",
    perHistory: true,
    least: 5,
    find: (c) =>
      countOf("battles")(c).flatMap((x) => {
        const taken = fallsOf(c, x.id);
        return taken === 0 ? [] : [{ ...x, facts: { taken } }];
      }),
    title: (t, f) => [`${inWords(f.value)} battles for `, t.place(f.subject.id, f.to)],
    tell: (t, f, s) => [
      `armies fought ${inWords(f.value)} battles around `,
      s.them,
      " ",
      t.span(f.from, f.to),
      `, and it was taken ${times(f.facts.taken)}`,
    ],
  }),
  define({
    id: "place.unbroken",
    family: "sieges",
    kind: "settlement",
    perHistory: true,
    least: 3,
    find: (c) =>
      countOf("battles")(c)
        .filter((x) => fallsOf(c, x.id) === 0)
        .map((x) => ({ ...x, facts: {} })),
    title: (t, f) => [t.place(f.subject.id, f.to), " never fell"],
    tell: (t, f, s) => [
      `armies fought ${inWords(f.value)} battles around `,
      s.them,
      " ",
      t.span(f.from, f.to),
      ", and no enemy ever took it",
    ],
  }),
  define({
    id: "place.won-back",
    family: "sieges",
    topic: "regained",
    kind: "settlement",
    perHistory: true,
    least: 80,
    find: (c) =>
      places(c).flatMap((place) => {
        const holds = had(c.owners[place.p]!, place);
        let best = { years: 0, lost: holds[0]!, won: holds[0]! };
        holds.forEach((won, j) => {
          if (c.history.events[won.event]!.type !== "province-conquered") return;
          for (let i = j - 2; i >= 0; i--) {
            if (holds[i]!.id !== won.id) continue;
            const lost = holds[i + 1]!;
            const years = won.year - lost.year;
            if (years > best.years) best = { years, lost, won };
            return;
          }
        });
        const { years, lost, won } = best;
        if (years === 0) return [];
        return [
          {
            id: place.id,
            value: years,
            from: lost.year,
            to: won.year,
            events: [lost.event, won.event],
            others: refs("realm", [won.id, lost.id]),
            facts: {},
          },
        ];
      }),
    title: (t, f) => [t.place(f.subject.id, f.to), `, won back after ${years(f.value)}`],
    tell: (t, f, s) => [
      t.realm(f.others[0]!.id, f.from),
      " lost ",
      s.them,
      f.others[1]!.id < 0 ? "" : [" to ", t.realm(f.others[1]!.id, f.from)],
      " in ",
      t.year(f.from),
      `. It took ${years(f.value)} to win ${s.again.them} back, in `,
      t.year(f.to),
    ],
  }),
  define({
    id: "place.dowry",
    family: "houses",
    kind: "settlement",
    perHistory: true,
    least: 2,
    find: (c) =>
      places(c).flatMap((place) => {
        const holds = had(c.owners[place.p]!, place).filter(
          (h) => c.history.events[h.event]!.type === "province-transferred",
        );
        if (holds.length === 0) return [];
        return [
          {
            id: place.id,
            value: holds.length,
            from: holds[0]!.year,
            to: holds.at(-1)!.year,
            events: holds.map((h) => h.event),
            others: refs(
              "realm",
              holds.map((h) => h.id),
            ),
            facts: {},
          },
        ];
      }),
    title: (t, f) => [t.place(f.subject.id, f.to), `, ${times(f.value)} a dowry`],
    tell: (t, f, s) => [
      s.it,
      ` was given away ${times(f.value)} as a dowry: `,
      t.list(
        f.events.map((e) => {
          const { year, realms } = t.c.history.events[e]!;
          return ["in ", t.year(year), " to ", t.realm(realms[0]!, year)];
        }),
        "time",
        "times",
      ),
    ],
  }),
  define({
    id: "place.peoples",
    family: "peoples",
    kind: "settlement",
    perHistory: true,
    least: 3,
    find: (c) =>
      places(c).flatMap((place) => {
        // A people that splits leaves its daughter where it lived: nobody else moved in.
        const holds = had(c.peoples[place.p]!, place).filter(
          (h, i) => h.id >= 0 && (i === 0 || c.history.events[h.event]!.type !== "people-split"),
        );
        const n = new Set(holds.map((h) => h.id)).size;
        if (n < 2) return [];
        return [
          {
            id: place.id,
            value: n,
            from: Math.max(place.from, holds[0]!.year),
            to: holds.at(-1)!.year,
            events: holds.map((h) => h.event),
            others: refs(
              "people",
              holds.map((h) => h.id),
            ),
            facts: {},
          },
        ];
      }),
    title: (t, f) => [t.place(f.subject.id, f.to), `, home to ${inWords(f.value)} peoples`],
    tell: (t, f, s) => [
      `${inWords(f.value)} peoples have lived in `,
      s.them,
      " in turn: ",
      t.list(
        f.others.map((o, i) => [
          t.people(o.id),
          f.others.findIndex((x) => x.id === o.id) < i ? " again" : "",
          i === 0 ? " at first" : [" from ", t.year(yearOf(t.c, f.events[i]!)), " on"],
        ]),
        "people",
        "peoples",
      ),
    ],
  }),
  define({
    id: "place.names",
    family: "peoples",
    kind: "settlement",
    least: 3,
    find: (c) => {
      const renamed = new Map<number, number[]>();
      for (const e of c.history.events) {
        if (e.type !== "settlement-renamed") continue;
        const id = e.settlements[0]!;
        renamed.set(id, [...(renamed.get(id) ?? []), e.id]);
      }
      return [...renamed].map(([id, events]) => ({
        id,
        value: events.length + 1,
        from: yearOf(c, events[0]!),
        to: yearOf(c, events.at(-1)!),
        events,
        facts: {},
      }));
    },
    title: (_, f) => `One town, ${inWords(f.value)} names`,
    tell: (t, f, s) => {
      const records = t.c.world.society.names;
      const names = t.c.history.settlements[f.subject.id]!.names;
      const gloss = records[names[0]!.nameId]!.gloss;
      const same = names.every((n) => records[n.nameId]!.gloss === gloss);
      return [
        s.it,
        ` has had ${inWords(f.value)} names: `,
        t.list(
          names.map((n, i) => [
            records[n.nameId]!.text,
            i === names.length - 1
              ? [" since ", t.year(n.year)]
              : [" until ", t.year(names[i + 1]!.year)],
          ]),
          "name",
          "names",
        ),
        same ? `. Each of them means "${gloss}" in another language` : "",
      ];
    },
  }),
  define({
    id: "place.faiths",
    family: "faiths",
    kind: "settlement",
    perHistory: true,
    least: 4,
    find: (c) =>
      places(c).flatMap((place) => {
        const holds = had(c.faiths[place.p]!, place).filter((h) => h.id >= 0);
        if (holds.length < 2) return [];
        return [
          {
            id: place.id,
            value: holds.length - 1,
            from: holds[1]!.year,
            to: holds.at(-1)!.year,
            events: holds.slice(1).map((h) => h.event),
            others: refs("religion", [holds.at(-1)!.id]),
            facts: { faiths: new Set(holds.map((h) => h.id)).size },
          },
        ];
      }),
    title: (t, f) => [`${inWords(f.value)} changes of faith in `, t.place(f.subject.id, f.to)],
    tell: (t, f, s) => [
      s.it,
      ` changed its faith ${times(f.value)} `,
      t.span(f.from, f.to),
      `, through ${inWords(f.facts.faiths)} different ones`,
      ". It has kept the last one, ",
      t.faith(f.others[0]!.id),
      ", ever since",
    ],
  }),
  define({
    id: "place.capital-of",
    family: "cities",
    kind: "settlement",
    perHistory: true,
    least: 3,
    find: (c) => {
      const seats = new Map<number, Hold[]>();
      c.capitals.forEach((list, realm) => {
        for (const h of list) {
          if (h.id < 0) continue;
          const seat = seats.get(h.id) ?? [];
          if (!seat.some((x) => x.id === realm))
            seat.push({ year: h.year, id: realm, event: h.event });
          seats.set(h.id, seat);
        }
      });
      return [...seats].map(([id, list]) => {
        list.sort((a, b) => a.year - b.year);
        return {
          id,
          value: list.length,
          from: list[0]!.year,
          to: list.at(-1)!.year,
          events: list.map((h) => h.event),
          others: refs(
            "realm",
            list.map((h) => h.id),
          ),
          facts: {},
        };
      });
    },
    title: (t, f) => [t.place(f.subject.id, f.to), `, capital of ${inWords(f.value)} realms`],
    tell: (t, f, s) => [
      s.it,
      ` has been the capital of ${inWords(f.value)} realms: `,
      t.list(
        f.others.map((o, i) => t.realm(o.id, yearOf(t.c, f.events[i]!))),
        "realm",
        "realms",
      ),
    ],
  }),
  define({
    id: "place.plagues",
    family: "plague",
    kind: "settlement",
    perHistory: true,
    least: 3,
    find: (c) =>
      places(c).flatMap((place) => {
        const sick = plagueYears(c, place.p).filter(
          ({ year }) => year >= place.from && year <= place.to,
        );
        if (sick.length === 0) return [];
        return [
          {
            id: place.id,
            value: sick.length,
            from: sick[0]!.year,
            to: sick.at(-1)!.year,
            others: refs(
              "epidemic",
              sick.map((x) => x.id),
            ),
            facts: {},
          },
        ];
      }),
    title: (t, f) => ["The plague came back to ", t.place(f.subject.id, f.to)],
    tell: (t, f, s) => [
      `${counted(f.value, "great plague", "great plagues")} reached `,
      s.them,
      ", in ",
      t.list(
        plagueYears(t.c, t.c.history.settlements[f.subject.id]!.province)
          .filter(({ id }) => f.others.some((o) => o.id === id))
          .map(({ year }) => t.year(year)),
        "year",
        "years",
        8,
      ),
    ],
  }),
  define({
    id: "place.famines",
    family: "hunger",
    kind: "settlement",
    perHistory: true,
    least: 4,
    find: (c) => countOf("famines")(c).map((x) => ({ ...x, facts: {} })),
    title: (t, f) => [`${inWords(f.value)} famines in `, t.place(f.subject.id, f.to)],
    tell: (t, f, s) => [
      "famine struck ",
      s.them,
      ` ${times(f.value)} `,
      t.span(f.from, f.to),
      `, once every ${years(Math.round((f.to - f.from) / (f.value - 1)))}`,
    ],
  }),
  define({
    id: "city.starved",
    family: "hunger",
    topic: "town-size",
    kind: "settlement",
    least: 1000,
    ends: true,
    find: (c) =>
      c.history.events.flatMap((e) => {
        if (e.type !== "settlement-abandoned") return [];
        const famine = e.causes.find(
          (x) => x.kind === "event" && HUNGER.has(c.history.events[x.event]!.type),
        );
        if (famine?.kind !== "event") return [];
        const id = e.settlements[0]!;
        const { people, year } = c.heights[id]!;
        const from = yearOf(c, famine.event);
        return [
          { id, value: people, from, to: e.year, events: [famine.event, e.id], facts: { year } },
        ];
      }),
    title: (t, f) => ["Hunger empties ", t.place(f.subject.id, f.to)],
    tell: (t, f, s) => [
      "in ",
      t.year(f.facts.year),
      `, about ${roughly(f.value)} people lived in `,
      s.them,
      `. The ${t.c.history.events[f.events[0]!]!.type.replace("-", " ")} of `,
      t.year(f.from),
      " was its end: by ",
      t.year(f.to),
      " nobody was left",
    ],
  }),
  define({
    id: "city.largest",
    family: "cities",
    topic: "town-size",
    kind: "settlement",
    least: 8000,
    find: (c) => {
      const all = c.heights.map((h) => h.people).sort((a, b) => b - a);
      return c.heights.flatMap(({ people, year }, id) =>
        people > 0
          ? [
              {
                id,
                value: people,
                from: year,
                to: year,
                // How many others grew as large is known in the present, but for the largest of all.
                known: people === all[0] ? year : c.years,
                facts: { others: all.lastIndexOf(people) },
              },
            ]
          : [],
      );
    },
    plain: (f) => f.facts.others > 20,
    title: (t, f) => [t.place(f.subject.id, f.to), `, a city of ${roughly(f.value)}`],
    tell: (t, f, s) => [
      "in ",
      t.year(f.to),
      `, about ${roughly(f.value)} people lived in `,
      s.them,
      f.facts.others === 0
        ? ". No other city of this world has ever been as large"
        : `. Only ${counted(f.facts.others, "other city", "other cities")} of this world ever grew as large`,
    ],
  }),
  define({
    id: "city.lost",
    family: "cities",
    topic: "town-size",
    kind: "settlement",
    perHistory: true,
    least: 1500,
    ends: true,
    find: (c) =>
      c.history.events.flatMap((e) => {
        if (e.type !== "settlement-abandoned") return [];
        const id = e.settlements[0]!;
        const { people, year } = c.heights[id]!;
        const cause = e.causes[0];
        // What fire buried has a rule of its own.
        if (cause?.kind === "event" && c.history.events[cause.event]!.type === "eruption")
          return [];
        const taken = e.causes.find(
          (x) => x.kind === "event" && c.history.events[x.event]!.type === "province-conquered",
        );
        const by = taken?.kind === "event" ? c.history.events[taken.event]!.realms[0]! : -1;
        const events = taken?.kind === "event" ? [taken.event, e.id] : [e.id];
        return [
          {
            id,
            value: people,
            from: year,
            to: e.year,
            events,
            others: [
              ...refs("realm", by < 0 ? [] : [by]),
              ...refs("epidemic", troublesOf(c, id, year, e.year).plagues),
            ],
            facts: { by },
          },
        ];
      }),
    title: (t, f) => [`the lost ${t.townWord(f.subject.id)} of `, t.place(f.subject.id, f.to)],
    tell: (t, f, s) => {
      const { by } = f.facts;
      const lived = ["in ", t.year(f.from), `, about ${roughly(f.value)} people lived in `, s.them];
      if (by >= 0) {
        const taken = yearOf(t.c, f.events[0]!);
        const it = s.again.it;
        return [
          ...[lived, ". ", t.realm(by, taken), ` took ${it} in `, t.year(taken)],
          ...[`, and by `, t.year(f.to), ` ${it} was abandoned`],
        ];
      }
      const list = troubles(t, f.subject.id, f.from, f.to);
      return [
        lived,
        list.length === 0
          ? ". It dwindled, and in "
          : [`. The next ${years(f.to - f.from)} brought `, t.list(list, "", ""), ". In "],
        t.year(f.to),
        " it was abandoned",
      ];
    },
  }),
  define({
    id: "city.shrunk",
    family: "cities",
    topic: "town-size",
    kind: "settlement",
    least: 3,
    ends: true,
    find: (c) => {
      const now = c.history.snapshots.at(-1)!.settlementPopulation;
      return places(c).flatMap(({ id, to }) => {
        const { people, year } = c.heights[id]!;
        if (to < c.years || people < 10000 || now[id]! < 50) return [];
        return [
          {
            id,
            value: people / now[id]!,
            from: year,
            to: c.years,
            others: refs("epidemic", troublesOf(c, id, year, c.years).plagues),
            facts: { people, now: now[id]! },
          },
        ];
      });
    },
    title: (t, f) => ["what is left of ", t.place(f.subject.id, f.to)],
    tell: (t, f, s) => {
      const list = troubles(t, f.subject.id, f.from, f.to);
      return [
        "in ",
        t.year(f.from),
        `, about ${roughly(f.facts.people)} people lived in `,
        s.them,
        list.length === 0
          ? ""
          : [`. The ${years(f.to - f.from)} since have brought `, t.list(list, "", "")],
        `. Today ${roughly(f.facts.now)} people live there`,
      ];
    },
  }),
  define({
    id: "place.works",
    family: "works",
    kind: "settlement",
    perHistory: true,
    least: 4,
    find: (c) => {
      const byTown = new Map<number, number[]>();
      for (const l of c.history.landmarks) {
        if (l.settlement < 0 || l.built < 0) continue;
        byTown.set(l.settlement, [...(byTown.get(l.settlement) ?? []), l.id]);
      }
      return [...byTown].map(([id, list]) => {
        const built = list.map((l) => c.history.landmarks[l]!.built).sort((a, b) => a - b);
        const ruined = list.map((l) => c.history.landmarks[l]!.ruined);
        return {
          id,
          value: list.length,
          from: built[0]!,
          to: built.at(-1)!,
          known: Math.max(built.at(-1)!, ...ruined),
          others: refs("landmark", list),
          facts: { standing: ruined.filter((year) => year < 0).length },
        };
      });
    },
    title: (t, f) => [`${inWords(f.value)} great works in `, t.place(f.subject.id, f.to)],
    tell: (t, f, s) => [
      s.it,
      " has seen ",
      t.list(
        works(
          t,
          f.others.map((o) => o.id),
        ),
        "work",
        "works",
        8,
      ),
      " go up ",
      t.span(f.from, f.to),
      f.facts.standing === f.value
        ? ". All of them still stand"
        : f.facts.standing === 0
          ? ". None of them stands today"
          : `. ${counted(f.facts.standing, "of them still stands", "of them still stand")}`,
    ],
  }),
  define({
    id: "holy.apart",
    family: "holy-places",
    kind: "settlement",
    perHistory: true,
    least: 200,
    find: (c) =>
      c.history.religions.flatMap((r) => {
        const s = c.history.settlements[r.holySites[0] ?? -1];
        // A faith's first holy place is where it began; a folk faith's is its people's cradle.
        if (s === undefined || r.origin === "folk") return [];
        const end = Math.min(endOf(c, r.ended), endOf(c, s.abandoned));
        const owners = c.owners[s.province]!;
        let years = 0;
        for (let y = r.founded; y < end; y++) {
          const owner = idAt(owners, y);
          if (owner >= 0 && idAt(c.beliefs[owner]!, y) !== r.id) years++;
        }
        return [
          {
            id: s.id,
            value: years,
            from: r.founded,
            to: end,
            events: [],
            others: refs("religion", [r.id]),
            facts: { life: end - r.founded },
          },
        ];
      }),
    title: () => "the holy town that others ruled",
    tell: (t, f, s) => [
      t.faith(f.others[0]!.id),
      " began in ",
      s.them,
      " in ",
      t.year(f.from),
      f.facts.life === f.value
        ? `. In the ${years(f.value)} since, no realm of that faith has ever ruled there`
        : `. For ${group(f.value)} of the ${years(f.facts.life)} since, the town's rulers have followed another faith`,
    ],
  }),
  define({
    id: "holy.regained",
    family: "holy-places",
    topic: "regained",
    kind: "settlement",
    least: 25,
    find: (c) => {
      const out = [];
      for (const r of c.history.religions) {
        for (const site of r.holySites) {
          const s = c.history.settlements[site]!;
          let lost: Hold | undefined;
          for (const h of c.owners[s.province]!) {
            if (h.year < Math.max(r.founded, s.founded)) continue;
            const war = c.history.events[h.event]!.type === "province-conquered";
            const ours = h.id >= 0 && idAt(c.beliefs[h.id]!, h.year) === r.id;
            const from = c.history.events[h.event]!.realms[1] ?? -1;
            if (war && !ours && from >= 0 && idAt(c.beliefs[from]!, h.year) === r.id) lost ??= h;
            else if (ours && lost !== undefined) {
              if (war) {
                out.push({
                  id: site,
                  value: h.year - lost.year,
                  from: lost.year,
                  to: h.year,
                  events: [lost.event, h.event],
                  others: [...refs("religion", [r.id]), ...refs("realm", [lost.id, h.id])],
                  facts: {},
                });
              }
              lost = undefined;
            }
          }
        }
      }
      return out;
    },
    title: (t, f) => ["the holy town of ", t.place(f.subject.id, f.to), " regained"],
    tell: (t, f, s) => [
      s.it,
      " is holy to ",
      t.faith(f.others[0]!.id),
      ". In ",
      t.year(f.from),
      " it fell to ",
      t.realm(f.others[1]!.id, f.from),
      `, which held another faith. It took ${years(f.value)} until `,
      t.realm(f.others[2]!.id, f.to),
      " won it back, in ",
      t.year(f.to),
    ],
  }),
];
