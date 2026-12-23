import { INNOVATIONS } from "../../history/innovations";
import { roughly } from "../../text/parts";
import { endOf, type Chronicle } from "../chronicle";
import { counted, crowd, inWords, shareOf, times, years } from "../teller";
import { define, refs, type Detector } from "./define";

/** The people of a settlement in the last snapshot before `year`, and `later` years after that. */
function peopleAround(c: Chronicle, settlement: number, year: number, later: number) {
  const { snapshots } = c.history;
  const step = snapshots[1]!.year - snapshots[0]!.year;
  const i = Math.max(0, Math.ceil(year / step) - 1);
  const [first, last] = [snapshots[i]!, snapshots[i + later / step]];
  if (last === undefined) return undefined;
  const [before, after] = [first, last].map((s) => s.settlementPopulation[settlement]!);
  return { from: first.year, to: last.year, before: before!, after: after! };
}

/** What a new trade route is called, and the town it made. */
const ROUTES = { land: "the road", river: "the river route", sea: "the sea route" } as const;

export const TIMES: readonly Detector[] = [
  define({
    id: "plague.toll",
    family: "plague",
    kind: "epidemic",
    least: 0.1,
    find: (c) =>
      c.history.epidemics.flatMap((e) =>
        e.kind === "great"
          ? [
              {
                id: e.id,
                value: e.deaths / e.population,
                from: e.began,
                to: endOf(c, e.ended),
                others: [...refs("settlement", [e.origin]), ...refs("realm", e.realms)],
                facts: { deaths: e.deaths, realms: e.realms.length },
              },
            ]
          : [],
      ),
    title: (t, f) => t.name("epidemic", f.subject.id),
    tell: (t, f, s) => [
      s.it,
      " broke out in ",
      t.place(f.others[0]!.id, f.from),
      ` and reached ${counted(f.facts.realms, "realm", "realms")}. In ${years(f.to - f.from)} it killed ${shareOf(f.value)} the people of the known world, about ${crowd(f.facts.deaths)}`,
    ],
  }),
  define({
    id: "trade.boom",
    family: "trade",
    topic: "town-size",
    kind: "settlement",
    least: 2.5,
    find: (c) =>
      c.history.routes.flatMap((r) => {
        if (endOf(c, r.closed) - r.opened < 100) return [];
        return [r.from, r.to].flatMap((id) => {
          const people = peopleAround(c, id, r.opened, 150);
          if (people === undefined || people.before < 500 || people.after < 5000) return [];
          const { from, to, before, after } = people;
          return [
            {
              id,
              value: after / before,
              from,
              to,
              others: [
                ...refs("route", [r.id]),
                ...refs("settlement", [id === r.from ? r.to : r.from]),
              ],
              facts: { before, after, year: r.opened },
            },
          ];
        });
      }),
    title: (t, f) =>
      `first ${ROUTES[t.c.history.routes[f.others[0]!.id]!.mode]}, then the ${t.townWord(f.subject.id)}`,
    tell: (t, f, s) => {
      const { mode } = t.c.history.routes[f.others[0]!.id]!;
      const { before, after, year } = f.facts;
      return [
        ...["in ", t.year(f.from), `, about ${roughly(before)} people lived in `, s.them, ". In "],
        ...[
          t.year(year),
          `, ${s.again.it} got a ${mode} route to `,
          t.place(f.others[1]!.id, year),
        ],
        ...[", and by ", t.year(f.to), ` ${s.again.it} had ${roughly(after)}`],
      ];
    },
  }),
  define({
    id: "trade.bust",
    family: "trade",
    topic: "town-size",
    kind: "settlement",
    least: 3,
    find: (c) =>
      c.history.routes.flatMap((r) => {
        if (r.closed < 0) return [];
        return [r.from, r.to].flatMap((id) => {
          const people = peopleAround(c, id, r.closed, 100);
          if (people === undefined || people.before < 6000 || people.after < 1) return [];
          const { from, to, before, after } = people;
          return [
            {
              id,
              value: before / after,
              from,
              to,
              others: [
                ...refs("route", [r.id]),
                ...refs("settlement", [id === r.from ? r.to : r.from]),
              ],
              facts: { before, after, year: r.closed },
            },
          ];
        });
      }),
    title: (t, f) => [t.place(f.subject.id, f.to), " after the traders left"],
    tell: (t, f, s) => {
      const { mode } = t.c.history.routes[f.others[0]!.id]!;
      const { before, after, year } = f.facts;
      return [
        ...["in ", t.year(f.from), `, about ${roughly(before)} people lived in `, s.them, ". In "],
        ...[
          t.year(year),
          `, ${s.again.it} lost its ${mode} route to `,
          t.place(f.others[1]!.id, year),
        ],
        ...[", and by ", t.year(f.to), ` only ${roughly(after)} were left`],
      ];
    },
  }),
  define({
    id: "trade.hub",
    family: "trade",
    kind: "settlement",
    least: 4,
    find: (c) => {
      const byTown = new Map<number, number[]>();
      for (const r of c.history.routes) {
        for (const s of [r.from, r.to]) byTown.set(s, [...(byTown.get(s) ?? []), r.id]);
      }
      return [...byTown].map(([id, list]) => {
        const routes = list.map((r) => c.history.routes[r]!);
        let best = { open: [] as typeof routes, year: 0 };
        for (const { opened: year } of routes) {
          const open = routes.filter((r) => r.opened <= year && endOf(c, r.closed) >= year);
          if (open.length > best.open.length) best = { open, year };
        }
        const { open, year } = best;
        return {
          id,
          value: open.length,
          from: Math.min(...open.map((r) => r.opened)),
          to: year,
          others: [
            ...refs(
              "settlement",
              open.map((r) => (r.from === id ? r.to : r.from)),
            ),
            ...refs(
              "route",
              open.map((r) => r.id),
            ),
          ],
          facts: {},
        };
      });
    },
    title: (_, f) => `where ${inWords(f.value)} routes meet`,
    tell: (t, f, s) => [
      "in ",
      t.year(f.to),
      `, ${inWords(f.value)} trade routes met in `,
      s.them,
      ". They came from ",
      t.list(
        [...new Set(f.others.slice(0, f.value).map((o) => o.id))].map((id) => t.place(id, f.to)),
        "town",
        "towns",
      ),
    ],
  }),
  define({
    id: "work.rebuilt",
    family: "works",
    kind: "landmark",
    perHistory: true,
    least: 2,
    find: (c) => {
      const rebuilt = new Map<number, number[]>();
      for (const e of c.history.events) {
        if (e.type !== "landmark-rebuilt") continue;
        const id = e.subjects.find((s) => s.kind === "landmark")!.id;
        rebuilt.set(id, [...(rebuilt.get(id) ?? []), e.id]);
      }
      return [...rebuilt].map(([id, events]) => ({
        id,
        value: events.length,
        from: c.history.events[events[0]!]!.year,
        to: c.history.events[events.at(-1)!]!.year,
        known: Math.max(c.history.events[events.at(-1)!]!.year, c.history.landmarks[id]!.ruined),
        events,
        facts: { ruined: c.history.landmarks[id]!.ruined },
      }));
    },
    title: (t, f) => [t.name("landmark", f.subject.id), `, rebuilt ${times(f.value)}`],
    tell: (t, f, s) => [
      s.it,
      t.isPlural(f.subject) ? " were" : " was",
      ` damaged and rebuilt ${times(f.value)}: in `,
      t.list(
        f.events.map((e) => t.year(t.c.history.events[e]!.year)),
        "year",
        "years",
        6,
      ),
      f.facts.ruined < 0
        ? `. ${s.again.it} still ${t.isPlural(f.subject) ? "stand" : "stands"}`
        : [`. ${s.again.it} fell into ruin in `, t.year(f.facts.ruined)],
    ],
  }),
  define({
    id: "work.age",
    family: "works",
    kind: "landmark",
    perHistory: true,
    least: 500,
    role: "page",
    find: (c) =>
      c.history.landmarks.flatMap((l) => {
        if (l.built < 0) return [];
        const to = endOf(c, l.ruined);
        return [{ id: l.id, value: to - l.built, from: l.built, to, facts: { ruined: l.ruined } }];
      }),
    title: (t, f) => [t.name("landmark", f.subject.id), `, ${years(f.value)} old`],
    tell: (t, f, s) => [
      s.it,
      f.facts.ruined < 0
        ? [
            t.isPlural(f.subject) ? " have" : " has",
            ` stood for ${years(f.value)}, since `,
            t.year(f.from),
          ]
        : [` stood for ${years(f.value)}, `, t.span(f.from, f.to)],
    ],
  }),
  define({
    id: "idea.slow",
    family: "knowledge",
    kind: "innovation",
    least: 60,
    role: "page",
    find: (c) =>
      c.learned.flatMap((list, id) => {
        const first = list[0];
        if (first === undefined) return [];
        const alive = (realm: number, year: number): boolean =>
          endOf(c, c.history.realms[realm]!.ended) >= year;
        for (let year = first.year; year <= c.years; year++) {
          const knew = list.filter((h) => h.year <= year && alive(h.id, year)).length;
          if (knew * 2 < c.standing[year]!) continue;
          return [
            {
              id,
              value: year - first.year,
              from: first.year,
              to: year,
              events: [first.event],
              others: refs("realm", [first.id]),
              facts: { knew },
            },
          ];
        }
        return [];
      }),
    title: (_, f) => ["the slow road of ", INNOVATIONS[f.subject.id]!.phrase],
    tell: (t, f, s) => [
      t.realm(f.others[0]!.id, f.from),
      " was the first to know ",
      s.them,
      ", in ",
      t.year(f.from),
      `. It took ${years(f.value)} for half the realms of the world to learn ${s.again.them}`,
    ],
  }),
  define({
    id: "realm.ideas",
    family: "knowledge",
    kind: "realm",
    perHistory: true,
    least: 2,
    find: (c) => {
      const byRealm = new Map<number, { id: number; year: number; event: number }[]>();
      c.learned.forEach((list, id) => {
        const first = list[0];
        if (first === undefined) return;
        const entry = { id, year: first.year, event: first.event };
        byRealm.set(first.id, [...(byRealm.get(first.id) ?? []), entry]);
      });
      return [...byRealm].map(([id, list]) => {
        list.sort((a, b) => a.year - b.year);
        return {
          id,
          value: list.length,
          from: list[0]!.year,
          to: list.at(-1)!.year,
          events: list.map((x) => x.event),
          others: refs(
            "innovation",
            list.map((x) => x.id),
          ),
          facts: {},
        };
      });
    },
    title: () => "where the new things began",
    tell: (t, f, s) => [
      `${inWords(f.value)} inventions were first seen in `,
      s.them,
      ": ",
      t.list(
        f.others.map((o, i) => [
          t.name("innovation", o.id),
          " in ",
          t.year(t.c.history.events[f.events[i]!]!.year),
        ]),
        "invention",
        "inventions",
      ),
    ],
  }),
];
