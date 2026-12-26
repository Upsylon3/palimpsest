import {
  heldFrom,
  GOVERNMENT,
  INNOVATIONS,
  LANDMARK_STATE,
  LAW_WORDS,
  SUCCESSION_LAWS,
  craftOpen,
  type Effect,
  type EntityRef,
  type SuccessionLaw,
  type World,
  type YearState,
} from "@palimpsest/core";
import { grouped, ordinal, plural } from "../../text.js";
import { joined, LIST_MAX, provincesOf, sum, type Fact } from "./common.js";
import { goodLinks } from "./good.js";
import { link, linkList, realmBare } from "./names.js";
import { whyOf } from "./why.js";

const FORM_NAMES = [
  "Chiefdom",
  "Kingdom",
  "Empire",
  "City-state",
  "Horde",
  "League",
  "Temple state",
  "Raiders' haven",
] as const;

/** What the ruler is called on the page of a realm whose head is chosen, and who chooses; by form. */
const CHOSEN: Partial<Record<number, { label: string; how: string }>> = {
  [GOVERNMENT.league]: { label: "Warden", how: "its cities choose a new head every nine years" },
  [GOVERNMENT.temple]: {
    label: "High priest",
    how: "its priests choose one of their own for life",
  },
};

/** A law of succession in plain words, after its name. */
const LAW_PLAIN: Record<SuccessionLaw, string> = {
  "agnatic-seniority": "the eldest man of the house inherits",
  "agnatic-primogeniture": "the eldest son inherits",
  "male-preference": "the eldest son inherits, or else the eldest daughter",
  partible: "the realm is shared among the sons",
  elective: "the great families choose the next ruler",
};

export function realmFacts(world: World, ref: EntityRef, s: YearState): Fact[] {
  const r = world.society.history.realms[ref.id]!;
  const year = s.year;
  const owned = provincesOf(s, (p) => s.provinceOwner[p] === ref.id);
  const capital = s.realmCapital[ref.id] ?? -1;
  const peoples = [...new Set(owned.map((p) => s.provincePeople[p]!).filter((p) => p >= 0))];
  const ruler = s.realmRuler[ref.id] ?? -1;
  const regent = s.realmRegent[ref.id] ?? -1;
  const law = SUCCESSION_LAWS[s.realmLaw[ref.id] ?? -1];
  const h = world.society.history;
  const held = regent < 0 ? undefined : heldFrom(h, ref.id, year);
  const overlord = s.realmOverlord[ref.id] ?? -1;
  const living = h.realms.map((_, i) => i).filter((i) => s.realmAlive[i] === 1);
  const vassals = living.filter((i) => s.realmOverlord[i] === ref.id);
  const allies = h.treaties
    .filter(
      (t) => t.kind === "alliance" && s.treatyActive[t.id] === 1 && t.parties.includes(ref.id),
    )
    .map((t) => (t.parties[0] === ref.id ? t.parties[1] : t.parties[0]));
  const faith = s.realmReligion[ref.id] ?? -1;
  const wealth = s.realmWealth[ref.id] ?? 0;
  const wealthRank = 1 + living.filter((i) => (s.realmWealth[i] ?? 0) > wealth).length;
  const bits = s.realmInnovations[ref.id] ?? 0;
  const known = INNOVATIONS.map((_, i) => i).filter((i) => ((bits >>> i) & 1) === 1);
  const form = s.realmGovernment[ref.id] ?? 0;
  const chosen = CHOSEN[form];
  // The first city of each province of a league, the largest first.
  const cities =
    form !== GOVERNMENT.league
      ? []
      : owned
          .flatMap((p) => {
            const all = h.settlements.filter(
              (x) => x.province === p && s.settlementAlive[x.id] === 1,
            );
            all.sort((a, b) => s.settlementPopulation[b.id]! - s.settlementPopulation[a.id]!);
            return all.slice(0, 1).map((x) => x.id);
          })
          .sort((a, b) => s.settlementPopulation[b]! - s.settlementPopulation[a]!);
  const why = (what: Effect["kind"]): number | undefined => whyOf(world, what, ref.id, year);
  const mine = new Set(owned);
  const landmarks = h.landmarks
    .filter(
      (l) =>
        mine.has(l.province) &&
        s.landmarkState[l.id] !== LANDMARK_STATE.none &&
        s.landmarkState[l.id] !== LANDMARK_STATE.ruined,
    )
    .map((l) => l.id);
  // What its towns make, the greatest town first: "the glass of Abada, the silk of Zubo".
  const crafts = h.crafts
    .filter((c) => craftOpen(c, year) && mine.has(h.settlements[c.settlement]!.province))
    .sort((a, b) => s.settlementPopulation[b.settlement]! - s.settlementPopulation[a.settlement]!);
  const wares = joined(
    crafts
      .slice(0, LIST_MAX)
      .map((c) => [
        "the ",
        ...goodLinks(world, [c.good], year),
        " of ",
        link(world, "settlement", c.settlement, year),
      ]),
    ", ",
  );
  if (crafts.length > LIST_MAX) wares.push(` and ${crafts.length - LIST_MAX} more`);
  return [
    {
      label: "Form",
      value: [FORM_NAMES[form] ?? "Chiefdom"],
      why: why("government"),
    },
    ...(cities.length > 0
      ? [{ label: "Cities", value: linkList(world, "settlement", cities, year) }]
      : []),
    ...(ruler >= 0
      ? [
          {
            label: chosen?.label ?? "Ruler",
            value: [link(world, "character", ruler, year)],
            why: why("ruler"),
          },
        ]
      : []),
    ...(regent >= 0
      ? [
          {
            label: "Regent",
            value: [
              link(world, "character", regent, year),
              ...(held === undefined
                ? []
                : [", while the ruler is a prisoner of ", realmBare(world, held.captor)]),
            ],
            why: why("regent"),
          },
        ]
      : []),
    ...(law === undefined
      ? []
      : [
          {
            label: "Succession",
            value: [`${LAW_WORDS[law]}: ${chosen?.how ?? LAW_PLAIN[law]}`],
            why: why("law"),
          },
        ]),
    {
      label: "Capital",
      value: capital >= 0 ? [link(world, "settlement", capital, year)] : ["None"],
      why: why("capital"),
    },
    {
      label: "Provinces",
      value: [
        `${owned.length}`,
        ...(owned.length > 0 ? [": "] : []),
        ...linkList(world, "province", owned, year, ""),
      ],
    },
    ...(overlord >= 0
      ? [
          {
            label: "Overlord",
            value: [link(world, "realm", overlord, year)],
            why: why("overlord"),
          },
        ]
      : []),
    ...(vassals.length > 0
      ? [{ label: "Vassals", value: linkList(world, "realm", vassals, year) }]
      : []),
    ...(allies.length > 0
      ? [{ label: "Allies", value: linkList(world, "realm", allies, year) }]
      : []),
    ...(faith >= 0
      ? [
          {
            label: "Faith",
            value: [link(world, "religion", faith, year)],
            why: why("realm-religion"),
          },
        ]
      : []),
    { label: "Population", value: [grouped.format(sum(s.provincePopulation, owned))] },
    {
      label: "Treasury",
      value: [`${ordinal(wealthRank)} of ${plural(living.length, "realm", "realms")}`],
    },
    { label: "Peoples ruled", value: linkList(world, "people", peoples, year) },
    {
      label: "Innovations",
      value: [
        `${known.length}`,
        ...(known.length > 0
          ? [
              ": ",
              known
                .slice(0, LIST_MAX)
                .map((i) => INNOVATIONS[i]!.name.toLowerCase())
                .join(", "),
            ]
          : []),
        known.length > LIST_MAX ? ` and ${known.length - LIST_MAX} more` : "",
      ],
    },
    ...(wares.length > 0 ? [{ label: "Known for", value: wares }] : []),
    ...(landmarks.length > 0
      ? [{ label: "Landmarks", value: linkList(world, "landmark", landmarks, year) }]
      : []),
    { label: "Founded", value: [`Year ${r.founded}`] },
  ];
}
