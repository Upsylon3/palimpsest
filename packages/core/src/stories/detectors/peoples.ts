import { isUprising } from "../../history/types";
import { countAt, endOf, idAt, peakOf, widest, type Chronicle } from "../chronicle";
import { inWords, provinces, shareOf, years } from "../teller";
import { define, refs, type Detector } from "./define";

/** The first realm each people founded, by people; peoples without one are missing. */
function firstRealms(c: Chronicle): Map<number, number> {
  const out = new Map<number, number>();
  for (const r of c.history.realms) if (!out.has(r.people)) out.set(r.people, r.id);
  return out;
}

export const PEOPLES: readonly Detector[] = [
  define({
    id: "people.share",
    family: "peoples",
    kind: "people",
    least: 0.15,
    find: (c) =>
      c.peopleSizes.map((list, id) => {
        const { value, share, year, count } = widest(c, list);
        const p = c.world.society.peoples[id]!;
        return {
          id,
          value,
          from: year,
          to: year,
          others: refs("province", [p.originProvince]),
          facts: { count, share },
        };
      }),
    title: (t, f) => ["the spread of ", t.people(f.subject.id)],
    tell: (t, f, s) => [
      "in ",
      t.year(f.to),
      ", ",
      s.it,
      ` lived in ${shareOf(f.facts.share)} the settled world: ${provinces(f.facts.count)}. They came from `,
      t.name("province", f.others[0]!.id),
    ],
  }),
  define({
    id: "people.daughters",
    family: "peoples",
    kind: "people",
    perHistory: true,
    least: 2,
    find: (c) => {
      const byParent = new Map<number, number[]>();
      for (const p of c.world.society.peoples) {
        if (p.parent >= 0) byParent.set(p.parent, [...(byParent.get(p.parent) ?? []), p.id]);
      }
      return [...byParent].map(([id, list]) => {
        const years = list.map((d) => c.world.society.peoples[d]!.founded).sort((a, b) => a - b);
        return {
          id,
          value: list.length,
          from: years[0]!,
          to: years.at(-1)!,
          others: refs("people", list),
          facts: {},
        };
      });
    },
    title: (_, f) => `one people became ${inWords(f.value + 1)}`,
    tell: (t, f, s) => [
      `${inWords(f.value)} peoples descend from `,
      s.them,
      ": ",
      t.list(
        f.others.map((o) => t.people(o.id)),
        "people",
        "peoples",
      ),
    ],
  }),
  define({
    id: "people.moved",
    family: "peoples",
    kind: "people",
    least: 3,
    find: (c) =>
      c.world.society.peoples.flatMap((p) => {
        const home = c.peoples[p.originProvince]!;
        const now = countAt(c.peopleSizes[p.id]!, c.years);
        const today = idAt(home, c.years);
        const left = home.filter((h, i) => h.id !== p.id && home[i - 1]?.id === p.id).at(-1);
        if (now === 0 || today < 0 || today === p.id || left === undefined) return [];
        return [
          {
            id: p.id,
            value: now,
            from: p.founded,
            to: home.at(-1)!.year,
            events: [home.at(-1)!.event],
            others: [...refs("province", [p.originProvince]), ...refs("people", [today])],
            facts: { left: left.year },
          },
        ];
      }),
    title: (t, f) => [t.people(f.subject.id), ", gone from home"],
    tell: (t, f, s) => [
      s.it,
      " come from ",
      t.name("province", f.others[0]!.id),
      ", but none of them have lived there since ",
      t.year(f.facts.left),
      ": it is a land of ",
      t.people(f.others[1]!.id),
      " now",
    ],
  }),
  define({
    id: "people.stateless",
    family: "stateless",
    kind: "people",
    perHistory: true,
    least: 300,
    find: (c) => {
      const realms = firstRealms(c);
      return c.world.society.peoples.flatMap((p) => {
        const { count, year } = peakOf(c.peopleSizes[p.id]!);
        if (realms.has(p.id) || count < 3) return [];
        const to = endOf(c, p.ended);
        return [
          {
            id: p.id,
            value: to - p.founded,
            from: p.founded,
            to,
            facts: { count, year, ended: p.ended },
          },
        ];
      });
    },
    title: () => "a people without a realm",
    tell: (_, f, s) => [
      s.it,
      f.facts.ended < 0
        ? ` have lived here for ${years(f.value)}`
        : ` lived here for ${years(f.value)}`,
      `, in ${provinces(f.facts.count)} at their height, and never had a realm of their own`,
    ],
  }),
  define({
    id: "people.late-state",
    family: "stateless",
    kind: "people",
    perHistory: true,
    least: 300,
    find: (c) =>
      [...firstRealms(c)].map(([id, realm]) => {
        const p = c.world.society.peoples[id]!;
        const { founded, foundingEvent } = c.history.realms[realm]!;
        const from = c.history.events
          .get(foundingEvent)!
          .causes.find((x) => x.kind === "event" && isUprising(c.history.events.get(x.event)));
        const lord = from?.kind === "event" ? c.history.events.get(from.event)!.realms[0]! : -1;
        return {
          id,
          value: founded - p.founded,
          from: p.founded,
          to: founded,
          events: [...(from?.kind === "event" ? [from.event] : []), foundingEvent],
          others: refs("realm", lord < 0 ? [realm] : [realm, lord]),
          facts: {},
        };
      }),
    title: (_, f) => `${years(f.value)} without a realm`,
    tell: (t, f, s) => [
      s.it,
      ` lived for ${years(f.value)} under others or under nobody. In `,
      t.year(f.to),
      " they founded a realm of their own, ",
      t.realm(f.others[0]!.id, f.to),
      f.others[1] === undefined ? "" : [", in a revolt against ", t.realm(f.others[1].id, f.to)],
    ],
  }),
  define({
    id: "people.vanished",
    family: "lost-peoples",
    kind: "people",
    least: 3,
    ends: true,
    find: (c) => {
      const assimilated = c.of("province-assimilated");
      return c.world.society.peoples.flatMap((p) => {
        if (p.ended < 0) return [];
        const { count, year } = peakOf(c.peopleSizes[p.id]!);
        const last = assimilated.find((e) => e.year === p.ended && e.peoples[0] === p.id);
        return [
          {
            id: p.id,
            value: count,
            from: year,
            to: p.ended,
            events: last === undefined ? [] : [last.id],
            others: last === undefined ? [] : refs("people", [last.peoples[1]!]),
            facts: { province: last?.province ?? -1 },
          },
        ];
      });
    },
    title: (t, f) => ["the last of ", t.people(f.subject.id)],
    tell: (t, f, s) => [
      s.it,
      ` once lived in ${provinces(f.value)}`,
      f.others[0] === undefined
        ? [". By ", t.year(f.to), " there were none left"]
        : [
            ". The last of them, in ",
            t.name("province", f.facts.province),
            ", had taken up the ways of ",
            t.people(f.others[0].id),
            " by ",
            t.year(f.to),
          ],
    ],
  }),
];
