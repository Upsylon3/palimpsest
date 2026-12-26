/** What became of the works of towns and rulers: statues pulled down, dikes broken, canals dug. */
import type { EventType, HistoryEvent, LandmarkKind } from "../../history/types";
import { roughly } from "../../text/parts";
import { endOf, type Chronicle } from "../chronicle";
import { inWords, times } from "../teller";
import { define, refs, type Detector } from "./define";

/** What people pull a statue down for: other lords, or a faith that forbids images. */
const PULLED: ReadonlySet<EventType> = new Set([
  "province-conquered",
  "revolt",
  "usurpation",
  "realm-converted",
  "religion-schism",
  "council-held",
]);

/** Per settlement, the events of `type` that struck a landmark of `kind` there, by `cause`. */
function struck(
  c: Chronicle,
  type: "landmark-damaged" | "landmark-ruined",
  kind: LandmarkKind,
  isCause: (e: HistoryEvent) => boolean,
): [settlement: number, events: HistoryEvent[]][] {
  const out = new Map<number, HistoryEvent[]>();
  const { events, landmarks } = c.history;
  for (const e of events) {
    if (e.type !== type) continue;
    const l = landmarks[e.subjects.find((s) => s.kind === "landmark")!.id]!;
    const [why] = e.causes;
    if (l.kind !== kind || why?.kind !== "event" || !isCause(events[why.event]!)) continue;
    out.set(l.settlement, [...(out.get(l.settlement) ?? []), e]);
  }
  return [...out].sort(([a], [b]) => a - b);
}

const landmarkOf = (e: HistoryEvent): number => e.subjects.find((s) => s.kind === "landmark")!.id;

export const WORKS: readonly Detector[] = [
  define({
    id: "place.statues",
    family: "statues",
    kind: "settlement",
    perHistory: true,
    least: 2,
    find: (c) =>
      struck(c, "landmark-ruined", "statue", (e) => PULLED.has(e.type)).map(([id, events]) => ({
        id,
        value: events.length,
        from: events[0]!.year,
        to: events.at(-1)!.year,
        events: events.map((e) => e.id),
        others: refs(
          "character",
          events.map((e) => c.history.landmarks[landmarkOf(e)]!.builderCharacter),
        ),
        facts: {},
      })),
    title: (_, f) => `${inWords(f.value)} statues pulled down`,
    tell: (t, f, s) => [
      ...[`the statues of ${inWords(f.value)} rulers were pulled down `],
      ...[s.page ? "here" : ["in ", s.them], ": "],
      t.list(
        f.others.map((o, i) => [
          "that of ",
          t.person(o.id),
          " in ",
          t.year(t.c.history.events[f.events[i]!]!.year),
        ]),
        "statue",
        "statues",
      ),
    ],
  }),
  define({
    id: "place.dike",
    family: "water",
    kind: "settlement",
    perHistory: true,
    least: 2,
    find: (c) =>
      struck(c, "landmark-damaged", "dike", (e) => e.type === "flood").map(([id, events]) => ({
        id,
        value: events.length,
        from: c.history.landmarks[landmarkOf(events[0]!)]!.begun,
        to: events.at(-1)!.year,
        events: events.map((e) => e.id),
        facts: {},
      })),
    title: () => "a town against the sea",
    tell: (t, f, s) => [
      ...["in ", t.year(f.from), s.page ? " people here" : [" the people of ", s.them]],
      " began to build a dike",
      ` against the sea. The sea broke through it ${times(f.value)}: in `,
      t.list(
        f.events.map((e) => t.year(t.c.history.events[e]!.year)),
        "year",
        "years",
        6,
      ),
    ],
  }),
  define({
    id: "canal.long",
    family: "water",
    kind: "landmark",
    like: "a canal",
    least: 60,
    find: (c) => {
      const { mesh } = c.world.geography;
      const { provinceOf } = c.world.provinces;
      return c.history.landmarks.flatMap((l) => {
        if (l.kind !== "canal" || l.built < 0) return [];
        const km = l.course.reduce((sum, cell, i) => {
          if (i === 0) return 0;
          const dx = mesh.x[cell]! - mesh.x[l.course[i - 1]!]!;
          const dy = mesh.y[cell]! - mesh.y[l.course[i - 1]!]!;
          return sum + Math.sqrt(dx * dx + dy * dy);
        }, 0);
        return [
          {
            id: l.id,
            value: Math.round(km),
            from: l.begun,
            to: l.built,
            known: endOf(c, l.ruined),
            others: [
              ...refs("province", [l.province, provinceOf[l.course.at(-1)!]!]),
              ...refs("character", l.builderCharacter < 0 ? [] : [l.builderCharacter]),
            ],
            facts: { ruined: l.ruined },
          },
        ];
      });
    },
    title: (_, f) => `${roughly(f.value)} km of canal`,
    tell: (t, f, s) => {
      const [here, there, who] = f.others;
      return [
        who === undefined ? "people" : t.person(who.id),
        ...[" had ", s.them, ` dug, ${roughly(f.value)} km from `, t.name("province", here!.id)],
        ...[" to ", t.name("province", there!.id), ": it was done in ", t.year(f.to)],
        f.facts.ruined < 0
          ? ", and it is there to this day"
          : [", and in ", t.year(f.facts.ruined), " it fell into ruin"],
      ];
    },
  }),
];
