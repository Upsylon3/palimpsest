/** What cities did together, priests alone and raiders for a living: leagues, temple states, havens. */
import { GOVERNMENT, type GovernmentForm, type HistoryEvent } from "../../history/types";
import { endOf, idAt, type Chronicle } from "../chronicle";
import { counted, inWords, times, years } from "../teller";
import { define, refs, type Detector } from "./define";

/** The years in which a realm was a league or a temple state. */
interface Rule {
  realm: number;
  from: number;
  to: number;
  /** The form it took after, -1 when it fell, -2 while it lasts. */
  after: number;
}

/** Every time a realm was of `form`. */
const rulesOf = (c: Chronicle, form: GovernmentForm): Rule[] =>
  c.forms.flatMap((list, realm) =>
    list.flatMap((x, i) => {
      if (x.form !== form) return [];
      const next = list[i + 1];
      const { ended } = c.history.realms[realm]!;
      const after = next?.form ?? (ended >= 0 ? -1 : -2);
      return [{ realm, from: x.year, to: next?.year ?? endOf(c, ended), after }];
    }),
  );

/** The heads that `rule` had, in order. */
const headsOf = (c: Chronicle, { realm, from, to }: Rule) =>
  c.reigns[realm]!.filter((r) => r.dynasty < 0 && r.start >= from && r.start <= to);

/** The first time a city swore itself to each league: the events, by city. */
function oathsOf(c: Chronicle): Map<number, HistoryEvent[]> {
  const out = new Map<number, HistoryEvent[]>();
  for (const e of c.history.events) {
    if (e.type !== "league-formed" && e.type !== "league-joined") continue;
    for (const s of e.settlements) {
      const list = out.get(s);
      if (list === undefined) out.set(s, [e]);
      else if (!list.some((x) => x.realms[0] === e.realms[0])) list.push(e);
    }
  }
  return out;
}

/** The event in which `realm` changed its government in `year`. */
const changeAt = (c: Chronicle, realm: number, year: number): number =>
  c.history.events.findIndex(
    (e) => e.year === year && e.type === "government-changed" && e.realms[0] === realm,
  );

/** The raiders' haven whose harbour an event burned, -1 for any other. */
function nestOf(e: HistoryEvent): number {
  for (const c of e.causes) if (c.kind === "condition" && c.code === "raiders-nest") return c.realm;
  return -1;
}

export const POWERS: readonly Detector[] = [
  define({
    id: "league.years",
    family: "leagues",
    kind: "realm",
    perHistory: true,
    ends: true,
    least: 150,
    like: "a league",
    find: (c) =>
      rulesOf(c, GOVERNMENT.league).map((rule) => {
        const { realm, from, to } = rule;
        const { foundingEvent } = c.history.realms[realm]!;
        const parted = c.history.events.some(
          (e) => e.type === "league-parted" && e.year === to && e.realms[0] === realm,
        );
        return {
          id: realm,
          value: to - from,
          from,
          to,
          events: [foundingEvent],
          facts: {
            cities: c.history.events[foundingEvent]!.settlements.length,
            heads: headsOf(c, rule).length,
            after: parted ? -3 : rule.after,
          },
        };
      }),
    title: (_, f) => `${years(f.value)} without a lord`,
    tell: (t, f, s) => {
      const { cities, heads, after } = f.facts;
      return [
        "in ",
        t.year(f.from),
        `, ${inWords(cities)} cities swore to stand together in `,
        s.at(f.from),
        `. They were led by wardens of their own choice, ${inWords(heads)} in all, and knew no lord for ${years(f.value)}`,
        after === -2
          ? ". The league still stands"
          : [
              ". In ",
              t.year(f.to),
              after === -3
                ? " they gave each other back their oaths"
                : after === GOVERNMENT.kingdom
                  ? " the first among them made itself the master of the others"
                  : after === -1
                    ? " their enemies took the last of them"
                    : " only one of them was left",
            ],
      ];
    },
  }),
  define({
    id: "city.oaths",
    family: "leagues",
    kind: "settlement",
    perHistory: true,
    least: 2,
    find: (c) =>
      [...oathsOf(c)]
        .sort(([a], [b]) => a - b)
        .map(([id, list]) => ({
          id,
          value: list.length,
          from: list[0]!.year,
          to: list.at(-1)!.year,
          events: list.map((e) => e.id),
          others: refs(
            "realm",
            list.map((e) => e.realms[0]!),
          ),
          facts: {},
        })),
    title: (_, f) => `a city of ${counted(f.value, "league", "leagues")}`,
    tell: (t, f, s) => [
      s.at(f.to),
      ` swore itself to a league ${times(f.value)}: to `,
      t.list(
        f.events.map((id) => {
          const e = t.c.history.events[id]!;
          return [t.realm(e.realms[0]!, e.year), " in ", t.year(e.year)];
        }),
        "league",
        "leagues",
      ),
    ],
  }),
  define({
    id: "realm.cities-lost",
    family: "leagues",
    kind: "realm",
    least: 5,
    find: (c) => {
      const lost = new Map<number, { cities: number[]; events: Set<HistoryEvent> }>();
      for (const [city, list] of oathsOf(c)) {
        const { province } = c.history.settlements[city]!;
        for (const e of list) {
          const from = idAt(c.owners[province]!, e.year - 1);
          if (!e.realms.slice(1).includes(from)) continue;
          const found = lost.get(from) ?? { cities: [], events: new Set() };
          lost.set(from, found);
          found.cities.push(city);
          found.events.add(e);
        }
      }
      return [...lost]
        .sort(([a], [b]) => a - b)
        .map(([id, { cities, events }]) => {
          const list = [...events].sort((a, b) => a.id - b.id);
          const leagues = new Set(list.map((e) => e.realms[0]!));
          return {
            id,
            value: cities.length,
            from: list[0]!.year,
            to: list.at(-1)!.year,
            events: list.map((e) => e.id),
            others: refs("realm", leagues),
            facts: { leagues: leagues.size },
          };
        });
    },
    title: (_, f) => `${counted(f.value, "city", "cities")} that would not obey`,
    tell: (t, f, s) => [
      s.at(f.from - 1),
      f.from === f.to ? " lost " : " lost, one after the other, ",
      `${inWords(f.value)} of its cities to `,
      t.list(
        f.others.map((o) => t.realm(o.id, Math.min(f.to, t.c.history.realms[o.id]!.founded))),
        "league",
        "leagues",
      ),
      f.from === f.to ? [" in ", t.year(f.from)] : [" ", t.span(f.from, f.to)],
      ", for they would rather rule themselves",
    ],
  }),
  define({
    id: "temple.heads",
    family: "priests",
    kind: "realm",
    perHistory: true,
    least: 80,
    like: "a temple state",
    find: (c) =>
      rulesOf(c, GOVERNMENT.temple).flatMap((rule) => {
        const { realm, from, to } = rule;
        const heads = headsOf(c, rule);
        const served = heads.map((r) => endOf(c, r.end) - r.start);
        const longest = served.indexOf(Math.max(...served));
        const faith = idAt(c.beliefs[realm]!, from);
        if (longest < 0 || faith < 0) return [];
        return [
          {
            id: realm,
            value: to - from,
            from,
            to,
            events: c.history.events
              .filter(
                (e) =>
                  e.year === from &&
                  e.realms[0] === realm &&
                  (e.type === "temple-founded" || e.type === "government-changed"),
              )
              .slice(0, 1)
              .map((e) => e.id),
            others: [...refs("religion", [faith]), ...refs("character", [heads[longest]!.ruler])],
            facts: { heads: heads.length, most: served[longest]!, after: rule.after },
          },
        ];
      }),
    title: (_, f) => `${years(f.value)} under priests`,
    tell: (t, f, s) => {
      const { heads, most, after } = f.facts;
      return [
        "the priests of ",
        t.name("religion", f.others[0]!.id, f.to),
        " ruled ",
        s.at(f.from),
        ` for ${years(f.value)}. ${heads === 1 ? "Only one high priest" : `${inWords(heads)} high priests`} headed them, `,
        heads === 1 ? "" : "the longest ",
        t.person(f.others[1]!.id),
        ` for ${years(most)}`,
        after === -2 ? ", and they rule it still" : "",
      ];
    },
  }),
  define({
    id: "temple.defended",
    family: "priests",
    kind: "realm",
    least: 3,
    find: (c) =>
      rulesOf(c, GOVERNMENT.temple).flatMap(({ realm, from, to }) => {
        const wars = c.wars[realm]!.filter(
          (w) => w.defender === realm && w.started >= from && w.started < to && w.ended >= 0,
        );
        if (wars.length === 0) return [];
        const until = Math.max(...wars.map((w) => w.ended));
        return [
          {
            id: realm,
            value: wars.length,
            from: wars[0]!.started,
            to: until,
            others: refs("realm", new Set(wars.map((w) => w.attacker))),
            facts: {
              helped: wars.filter((w) => w.defenderAllies.length > 0).length,
              lost: wars.filter((w) => w.outcome === "attacker").length,
            },
          },
        ];
      }),
    title: () => "the holy city under siege",
    tell: (_, f, s) => {
      const { helped, lost } = f.facts;
      return [
        `${times(f.value)} an army marched on `,
        s.at(f.from),
        helped === 0
          ? ". Nobody came to its help"
          : `. Realms of its faith came to its help in ${helped === f.value ? "every one" : inWords(helped)} of these wars`,
        lost === 0
          ? ", and it lost none of them"
          : `, and it lost ${lost === f.value ? "all" : inWords(lost)} of them`,
      ];
    },
  }),
  define({
    id: "haven.raids",
    family: "havens",
    kind: "realm",
    perHistory: true,
    ends: true,
    least: 8,
    like: "a raiders' haven",
    find: (c) =>
      rulesOf(c, GOVERNMENT.haven).flatMap(({ realm, from, to, after }) => {
        const events = c.history.events.slice(changeAt(c, realm, from));
        const raids = events.filter(
          (e) => e.type === "raid" && e.realms[0] === realm && e.year <= to,
        );
        if (raids.length === 0) return [];
        const raided = new Map<number, number>();
        for (const { realms } of raids)
          if (realms.length > 1) raided.set(realms[1]!, (raided.get(realms[1]!) ?? 0) + 1);
        const [most] = [...raided].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
        const burned = events.find((e) => nestOf(e) === realm && e.year <= to);
        const by = burned?.realms[0] ?? -1;
        return [
          {
            id: realm,
            value: raids.length,
            from,
            to,
            events: [raids[0]!.id, ...(burned === undefined ? [] : [burned.id])].sort(
              (a, b) => a - b,
            ),
            others: refs("realm", [
              ...(most === undefined ? [] : [most[0]]),
              ...(by >= 0 && by !== most?.[0] ? [by] : []),
            ]),
            facts: {
              most: most?.[0] ?? -1,
              often: most?.[1] ?? 0,
              by,
              after: burned === undefined ? after : -3,
              at: burned?.year ?? to,
            },
          },
        ];
      }),
    title: (_, f) => `${years(f.to - f.from)} of plunder`,
    tell: (t, f, s) => {
      const { most, often, by, after, at } = f.facts;
      return [
        "from ",
        t.year(f.from),
        " on ",
        s.at(f.from),
        ` lived from plunder. Its ships raided the coasts ${times(f.value)}`,
        often < 2
          ? ""
          : [
              often === f.value ? ", every time" : `, ${times(often)}`,
              " those of ",
              t.realm(most, f.from),
            ],
        after === -2
          ? ", and they sail still"
          : after === -3
            ? [", until ", t.realm(by, at), " burned its harbour in ", t.year(at)]
            : [
                after === -1 ? ", until it fell in " : ", until its raids were over in ",
                t.year(f.to),
              ],
      ];
    },
  }),
  define({
    id: "haven.routes",
    family: "havens",
    kind: "realm",
    perHistory: true,
    least: 3,
    find: (c) => {
      const closed = new Map<number, HistoryEvent[]>();
      for (const e of c.history.events) {
        if (e.type !== "route-closed") continue;
        const cause = e.causes.find((x) => x.kind === "condition" && x.code === "piracy");
        if (cause?.kind !== "condition") continue;
        const list = closed.get(cause.realm);
        if (list === undefined) closed.set(cause.realm, [e]);
        else list.push(e);
      }
      return [...closed]
        .sort(([a], [b]) => a - b)
        .map(([id, list]) => ({
          id,
          value: list.length,
          from: list[0]!.year,
          to: list.at(-1)!.year,
          facts: {},
        }));
    },
    title: () => "the waters no merchant sailed",
    tell: (t, f, s) => [
      "the merchants gave up ",
      `${inWords(f.value)} sea lanes that ran past `,
      s.at(f.from),
      f.from === f.to ? [" in ", t.year(f.from)] : [" ", t.span(f.from, f.to)],
      ", for its ships let none of them through",
    ],
  }),
];
