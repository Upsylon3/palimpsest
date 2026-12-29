/** What came of rulers: prisons, murders, battles, and crowns laid down. */
import { captivities, type Held } from "../../history/held";
import { ageAt, type Reign, type ReignEnd } from "../../history/types";
import { joinList, type Piece } from "../../text/parts";
import { endOf, type Chronicle } from "../chronicle";
import { counted, inWords, years, type Pronouns, type Teller } from "../teller";
import { define, refs, type Detector } from "./define";

/** The ends of a reign that nobody would wish for, told of one ruler and of several. */
const BAD_ENDS: Partial<Record<ReignEnd, readonly [one: string, many: string]>> = {
  battle: ["fell in battle", "fell in battle"],
  sea: ["drowned on the way to a war", "drowned on the way to a war"],
  captivity: ["died in prison", "died in prison"],
  murder: ["was murdered", "were murdered"],
  deposed: ["was overthrown", "were overthrown"],
  accident: ["died in an accident", "died in accidents"],
};

/** Runs of reigns on one throne, one after another, that all came to a bad end. */
function badRuns(reigns: readonly Reign[]): Reign[][] {
  const out: Reign[][] = [];
  let run: Reign[] = [];
  for (const r of reigns) {
    if (r.out !== "" && BAD_ENDS[r.out] !== undefined) {
      if (run.length === 0) out.push(run);
      run.push(r);
    } else run = [];
  }
  return out;
}

/** The years a ruler still reigned after coming home from a prison, 0 for one who did not. */
function reignAfter(c: Chronicle, x: Held): number {
  if (x.freed < 0 || c.history.events.get(x.freed)!.effects.length === 0) return 0;
  const reign = c.reigns[x.realm]!.find(
    (r) => r.ruler === x.ruler && r.start <= x.to && (r.end < 0 || r.end >= x.to),
  );
  return reign === undefined || reign.end < 0 ? 0 : reign.end - x.to;
}

/** How somebody came out of a prison, after "held her in prison for nine years". */
function wayOut(t: Teller, x: Held, who: Pronouns): Piece {
  if (x.to < 0) return ` and holds ${who.them} still`;
  if (x.freed < 0) return `, until ${who.it} died there`;
  const why = t.c.history.events.get(x.freed)!.causes[0]!;
  if (why.kind === "condition") {
    if (why.code === "ransom") return `, until ${who.its} people paid for ${who.them} in silver`;
    if (why.code === "escape") return `, until ${who.it} got away one night`;
    return `. Nobody could ever pay for ${who.them}, and in the end they let ${who.them} go`;
  }
  const { type, realms } = t.c.history.events.get(why.event)!;
  if (type === "province-transferred") return `, until ${who.its} realm gave land for ${who.them}`;
  if (type === "peace") return `, until a peace set ${who.them} free`;
  if (type !== "realm-fell") return `, until somebody else had taken ${who.its} throne`;
  return realms[0] === x.realm
    ? `, until there was no realm left to pay for ${who.them}`
    : ", until that realm fell";
}

export const FATES: readonly Detector[] = [
  define({
    id: "ruler.held",
    family: "captives",
    kind: "character",
    like: "a captive ruler",
    least: 5,
    find: (c) =>
      captivities(c.history).map((x, i) => {
        const to = endOf(c, x.to);
        const after = reignAfter(c, x);
        return {
          id: x.ruler,
          value: to - x.from,
          from: x.from,
          to,
          known: to + after,
          events: x.freed < 0 ? [x.taken] : [x.taken, x.freed],
          others: refs("realm", [x.realm, x.captor]),
          facts: { which: i, after },
        };
      }),
    title: (_, f) => `${years(f.value)} in a foreign prison`,
    tell: (t, f, s) => {
      const [realm, captor] = f.others;
      const isNamed = typeof s.it !== "string";
      return [
        ...["in ", t.year(f.from), ", ", t.realm(captor!.id, f.from), " took ", s.them],
        ...(isNamed ? [", the ruler of ", t.realm(realm!.id, f.from), ","] : []),
        ` in battle and held ${s.again.them} in prison for ${years(f.value)}`,
        wayOut(t, captivities(t.c.history)[f.facts.which]!, s.again),
        f.facts.after < 2 ? "" : `. ${s.again.it} ruled for another ${years(f.facts.after)}`,
      ];
    },
  }),
  define({
    id: "realm.prisons",
    family: "captives",
    kind: "realm",
    perHistory: true,
    like: "a prison",
    least: 3,
    find: (c) => {
      const by = new Map<number, Held[]>();
      for (const x of captivities(c.history)) by.set(x.captor, [...(by.get(x.captor) ?? []), x]);
      return [...by]
        .sort(([a], [b]) => a - b)
        .map(([id, list]) => ({
          id,
          value: list.length,
          from: list[0]!.from,
          to: list.at(-1)!.from,
          events: list.map((x) => x.taken),
          others: refs(
            "character",
            list.map((x) => x.ruler),
          ),
          facts: {},
        }));
    },
    title: (_, f) => `${inWords(f.value)} rulers in one prison`,
    tell: (t, f, s) => {
      const { events } = t.c.history;
      return [
        ...[`${inWords(f.value)} foreign rulers were led off to `, s.of("prisons"), ": "],
        t.list(
          f.events.map((id, i) => {
            const { year, realms } = events.get(id)!;
            const who = t.person(f.others[i]!.id);
            return [who, " of ", t.realm(realms[0]!, year), " in ", t.year(year)];
          }),
          "ruler",
          "rulers",
          4,
        ),
      ];
    },
  }),
  define({
    id: "throne.bad-ends",
    family: "ends",
    kind: "realm",
    perHistory: true,
    like: "a throne",
    least: 4,
    find: (c) =>
      c.reigns.flatMap((reigns, id) =>
        badRuns(reigns).map((run) => ({
          id,
          value: run.length,
          from: run[0]!.start,
          to: run.at(-1)!.end,
          others: refs(
            "character",
            run.map((r) => r.ruler),
          ),
          facts: { first: reigns.indexOf(run[0]!) },
        })),
      ),
    title: (_, f) => `${inWords(f.value)} bad ends in a row`,
    tell: (t, f, s) => {
      const first = f.facts.first;
      const run = t.c.reigns[f.subject.id]!.slice(first, first + f.value);
      const ways = Object.entries(BAD_ENDS).flatMap(([out, [one, many]]) => {
        const n = run.filter((r) => r.out === out).length;
        return n === 0 ? [] : [`${inWords(n)} ${n === 1 ? one : many}`];
      });
      return [
        ...[t.span(f.from, f.to), `, ${inWords(f.value)} who sat on `, s.of("throne")],
        " came to a bad end one after another: ",
        ...[joinList(ways.map((x) => [x])), ". The first was ", t.person(run[0]!.ruler)],
        ...[", the last ", t.person(run.at(-1)!.ruler)],
      ];
    },
  }),
  define({
    id: "house.fallen",
    family: "ends",
    kind: "dynasty",
    perHistory: true,
    least: 3,
    find: (c) => {
      const by = new Map<number, Reign[]>();
      for (const r of c.history.reigns)
        if (r.out === "battle" && r.dynasty >= 0)
          by.set(r.dynasty, [...(by.get(r.dynasty) ?? []), r]);
      return [...by].map(([id, list]) => {
        list.sort((a, b) => a.end - b.end || a.id - b.id);
        return {
          id,
          value: list.length,
          from: list[0]!.end,
          to: list.at(-1)!.end,
          others: [
            ...refs(
              "character",
              list.map((r) => r.ruler),
            ),
            ...refs("realm", new Set(list.map((r) => r.realm))),
          ],
          facts: {},
        };
      });
    },
    title: (_, f) => `${inWords(f.value)} rulers of one house, fallen in battle`,
    tell: (t, f, s) => [
      s.page
        ? `${inWords(f.value)} of its rulers fell in battle: `
        : [`${inWords(f.value)} rulers of `, s.them, " fell in battle: "],
      t.list(
        f.others
          .slice(0, f.value)
          .map((o) => [t.person(o.id), " in ", t.year(t.c.history.characters.get(o.id)!.died)]),
        "ruler",
        "rulers",
      ),
    ],
  }),
  define({
    id: "ruler.crownless",
    family: "ends",
    kind: "character",
    least: 15,
    ends: true,
    find: (c) =>
      c.of("abdication").flatMap((e) => {
        const [who, house] = e.subjects;
        const { died } = c.history.characters.get(who!.id)!;
        const to = endOf(c, died);
        return [
          {
            id: who!.id,
            value: to - e.year,
            from: e.year,
            to,
            events: [e.id],
            others: [
              ...refs("realm", [e.realms[0]!]),
              ...refs("landmark", house === undefined ? [] : [house.id]),
            ],
            facts: {
              age: ageAt(c.history.characters.get(who!.id)!, e.year),
              alive: died < 0 ? 1 : 0,
            },
          },
        ];
      }),
    title: (_, f) => `${years(f.value)} without a crown`,
    tell: (t, f, s) => {
      const [realm, house] = f.others;
      const { age, alive } = f.facts;
      const there = house === undefined ? "" : " there";
      return [
        ...["in ", t.year(f.from), " ", s.it, " laid down the crown of "],
        ...[t.realm(realm!.id, f.from), ` at ${counted(age, "year", "years")} of age`],
        house === undefined ? "" : [" and went to live at ", t.name("landmark", house.id, f.from)],
        alive
          ? `. ${s.again.it} has lived${there} for ${years(f.value)} since`
          : `. ${s.again.it} lived${there} for another ${years(f.value)}`,
      ];
    },
  }),
];
