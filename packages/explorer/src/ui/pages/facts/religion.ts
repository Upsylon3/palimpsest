import {
  ASK_WORDS,
  asksAt,
  quarrelOf,
  type EntityRef,
  type SentencePart,
  type World,
  type YearState,
} from "@palimpsest/core";
import { grouped } from "../../text.js";
import { andList, provincesOf, sum, type Fact } from "./common.js";
import { link, linkList } from "./names.js";

type Aspect = World["society"]["history"]["religions"][number]["aspects"][number];

/** What a faith holds sacred, as running text. */
const ASPECT_WORDS: Record<Aspect, string> = {
  sky: "the sky",
  sun: "the sun",
  moon: "the moon",
  sea: "the sea",
  river: "rivers",
  earth: "the earth",
  harvest: "the harvest",
  forest: "forests",
  mountain: "mountains",
  storm: "storms",
  ancestors: "the ancestors",
  fire: "fire",
  light: "light",
  law: "law",
  mercy: "mercy",
};

export function religionFacts(world: World, ref: EntityRef, s: YearState): Fact[] {
  const h = world.society.history;
  const r = h.religions[ref.id]!;
  const year = s.year;
  const quarrel = quarrelOf(h.religions, ref.id);
  const over = quarrel === null ? "" : `, over ${ASK_WORDS[quarrel.ask].over}`;
  const origin: SentencePart[] =
    r.origin === "folk"
      ? ["The folk faith of ", link(world, "people", r.people, year)]
      : r.origin === "prophet"
        ? [
            "Founded by the prophet ",
            link(world, "character", r.founder, year),
            ` in Year ${r.founded}`,
          ]
        : ["Split from ", link(world, "religion", r.parent, year), ` in Year ${r.founded}${over}`];
  const asks = asksAt(r, year);
  const out: Fact[] = [
    { label: "Origin", value: origin },
    { label: "Holds sacred", value: [andList(r.aspects.map((a) => ASPECT_WORDS[a]))] },
    ...(asks.length > 0
      ? [{ label: "Asks for", value: [andList(asks.map((a) => ASK_WORDS[a].listed))] }]
      : []),
    {
      label: "Converts",
      value: [r.proselytizing ? "Sought beyond its own realms" : "Not sought"],
    },
  ];
  const sites = r.holySites.filter((x) => (h.settlements[x]?.founded ?? Infinity) <= year);
  if (sites.length > 0) {
    out.push({ label: "Holy sites", value: linkList(world, "settlement", sites, year) });
  }
  // A prophet's faith keeps the faith it arose from as its parent, but it is no schism of it.
  const schisms = h.religions.filter(
    (x) => x.origin === "schism" && x.parent === ref.id && x.founded <= year,
  );
  if (schisms.length > 0) {
    out.push({
      label: "Schisms",
      value: linkList(
        world,
        "religion",
        schisms.map((x) => x.id),
        year,
      ),
    });
  }
  const provinces = provincesOf(s, (p) => s.provinceReligion[p] === ref.id);
  const realms = h.realms
    .map((_, i) => i)
    .filter((i) => s.realmAlive[i] === 1 && s.realmReligion[i] === ref.id);
  out.push(
    {
      label: "Provinces",
      value: [
        `${provinces.length}, ${grouped.format(sum(s.provincePopulation, provinces))} people`,
      ],
    },
    { label: "Realms", value: linkList(world, "realm", realms, year) },
  );
  return out;
}
